import { sql } from 'drizzle-orm'
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, uuidv7PrimaryKey } from '../_shared/columns'
import { employee } from '../employees/employee.schema'
import { gpsDevice } from '../gps/gps.schema'
import { gpsJobVisit } from '../gps/gps-geofence.schema'
import { gpsOfficeCrossing } from '../gps/gps-office-presence.schema'
import { job } from '../jobs/job.schema'
import { attendanceSession } from './attendance.schema'

/** `office_exit`: the job vehicle left the office zone. `job_arrival`: it reached the job zone without an office exit. */
export type AttendanceGpsDepartureTrigger = 'office_exit' | 'job_arrival'
/** `closed`: the session was ended at `departedAt`. `flagged`: left open and marked for HR review. */
export type AttendanceGpsDepartureOutcome = 'closed' | 'flagged'

/**
 * GPS evidence that a crew member left for a job during an open after-hours session (task E of the
 * overtime task list). One row per session, written by the GPS presence task; only `crewCorrectedAt` is set later, when a crew correction removes the employee.
 * `closed` means the server ended the session when the job's vehicle left: at the office exit, or
 * at the start of the trip to the job zone. The end is provisional and the session stays pending
 * review, with no clock-in block and no night lock. `flagged` means the positions could not show
 * when the person left, so the session stays open and HR decides.
 */
export const attendanceGpsDeparture = pgTable(
  'attendance_gps_departure',
  {
    /** PostgreSQL 18 UUIDv7 identity. */
    id: uuidv7PrimaryKey(),
    /** The after-hours session this evidence is about; each session is handled once. */
    sessionId: uuid('session_id')
      .notNull()
      .references(() => attendanceSession.id, { onDelete: 'restrict' }),
    /** The crew member whose session it is. */
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employee.id, { onDelete: 'restrict' }),
    /** Job whose crew the employee belonged to. */
    jobId: uuid('job_id')
      .notNull()
      .references(() => job.id, { onDelete: 'restrict' }),
    /** The job's tracker whose movement is the evidence. */
    deviceId: uuid('device_id')
      .notNull()
      .references(() => gpsDevice.id, { onDelete: 'restrict' }),
    /** 'office_exit' or 'job_arrival'; see AttendanceGpsDepartureTrigger. */
    trigger: text('trigger').$type<AttendanceGpsDepartureTrigger>().notNull(),
    /** 'closed' or 'flagged'; see AttendanceGpsDepartureOutcome. */
    outcome: text('outcome').$type<AttendanceGpsDepartureOutcome>().notNull(),
    /** UTC instant the session was ended at: the office exit or the trip start. Null when flagged. */
    departedAt: timestamp('departed_at', { withTimezone: true }),
    /** Why a flagged session was not closed: 'trip_before_session' or 'no_clear_trip'. Null when closed. */
    flagReason: text('flag_reason'),
    /** Office exit that triggered an 'office_exit' close; null for the job zone fallback. */
    officeCrossingId: uuid('office_crossing_id').references(
      () => gpsOfficeCrossing.id,
      { onDelete: 'restrict' },
    ),
    /** Job zone visit that triggered the 'job_arrival' fallback; null for an office exit. */
    visitId: uuid('visit_id').references(() => gpsJobVisit.id, {
      onDelete: 'restrict',
    }),
    /** Stops of 10 to 60 minutes the fallback walked over, as [{ startAt, endAt }] UTC ISO strings, so HR can give one back as work. Empty for an office exit. */
    stops: jsonb('stops')
      .$type<Array<{ startAt: string; endAt: string }>>()
      .notNull()
      .default([]),
    /** UTC instant HR took this employee off the job visit behind a 'job_arrival' close, or off the visit that followed an 'office_exit' close, so the session went back to review; null otherwise. Set at most once. */
    crewCorrectedAt: timestamp('crew_corrected_at', { withTimezone: true }),
    /** Database-generated UTC creation instant: when the GPS task handled the session. */
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('attendance_gps_departure_session_once').on(table.sessionId),
    // The attendance pages read the evidence of an employee's sessions.
    index('attendance_gps_departure_employee').on(
      table.employeeId,
      table.createdAt,
    ),
    check(
      'attendance_gps_departure_valid',
      sql`${table.trigger} in ('office_exit', 'job_arrival') and ((${table.outcome} = 'closed' and ${table.departedAt} is not null and ${table.flagReason} is null) or (${table.outcome} = 'flagged' and ${table.departedAt} is null and ${table.flagReason} in ('trip_before_session', 'no_clear_trip'))) and ((${table.trigger} = 'office_exit' and ${table.officeCrossingId} is not null) or (${table.trigger} = 'job_arrival' and ${table.visitId} is not null))`,
    ),
  ],
)
