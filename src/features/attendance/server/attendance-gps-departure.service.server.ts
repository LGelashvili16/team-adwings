import '@tanstack/react-start/server-only'
import { and, asc, eq, gte, isNull, lt, lte, or, sql } from 'drizzle-orm'
import { db } from '#/db'
import {
  attendanceGpsDeparture,
  attendanceSession,
  gpsOfficePresence,
  gpsPosition,
} from '#/db/schema'
import { deliverNotifications } from '#/features/notifications/server/notifications.service.server'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import { formatAttendanceTime } from '../attendance.rules'
import type { AttendanceTransaction } from './attendance.repository.server'
import { recordAttendanceAudit } from './attendance-review.repository.server'
import {
  DEPARTURE_LOOKBACK_MS,
  findJobTripStart,
} from '../attendance-gps-departure.rules'
import type { DepartureStop } from '../attendance-gps-departure.rules'

export type ProcessGpsDeparturesResult = {
  closedAtOfficeExit: number
  closedAtTripStart: number
  flagged: number
}

/** Jobs whose crew a departure can end a session for: not completed or rejected yet. */
const activeJobStatuses = sql`('pending', 'en_route', 'on_site')`

/** An open after-hours session that GPS has not handled yet. */
const openAfterHours = sql`s.ended_at is null and s.cutoff_kind = 'after_hours' and not exists (select 1 from attendance_gps_departure d where d.session_id = s.id)`

type Candidate = {
  sessionId: string
  employeeId: string
  userId: string
  startedAt: Date
  timezone: string
  workDate: string
  jobId: string
  deviceId: string
}

/**
 * Ends crew members' open after-hours sessions when their job's vehicle leaves (task E of the
 * overtime task list). Runs in the GPS presence task after job zones and the office zone, so the
 * crossings and visits it reads are already recorded, and handles each session once.
 *
 * Main trigger: the tracker of an active job the employee is assigned to leaves the office zone
 * after the session started; the session ends at that exit. Fallback, when the vehicle never left
 * through the office zone: the tracker reaches the job zone (a recorded visit with this employee
 * in its crew) and the session ends where that trip began, or is only flagged when the positions
 * cannot show it. A closed session stays pending review, with no clock-in block and no night lock,
 * because the system ended it. GPS time pays the job; travel stays unpaid apart from the GPS
 * allowance (decision 7).
 */
export async function processGpsJobDepartures(options?: {
  now?: Date
}): Promise<ProcessGpsDeparturesResult> {
  const now = options?.now ?? new Date()
  const result: ProcessGpsDeparturesResult = {
    closedAtOfficeExit: 0,
    closedAtTripStart: 0,
    flagged: 0,
  }

  // The first office exit after the session started, per session, across the employee's jobs.
  const exits = await db.execute<
    Candidate & { crossingId: string; crossedAt: Date }
  >(sql`
    select distinct on (s.id)
      s.id as "sessionId", s.employee_id as "employeeId", e.user_id as "userId",
      s.started_at as "startedAt", s.timezone, s.work_date::text as "workDate",
      j.id as "jobId", j.gps_device_id as "deviceId",
      c.id as "crossingId", c.crossed_at as "crossedAt"
    from attendance_session s
    join employee e on e.id = s.employee_id
    join job_employee je on je.user_id = e.user_id
    join job j on j.id = je.job_id and j.status in ${activeJobStatuses} and j.gps_device_id is not null
    join gps_office_crossing c on c.device_id = j.gps_device_id and c.kind = 'exit'
      and c.crossed_at > s.started_at and c.crossed_at <= ${now.toISOString()}::timestamptz
    where ${openAfterHours}
    order by s.id, c.crossed_at, j.id
  `)
  for (const { crossingId, crossedAt, ...row } of exits.rows) {
    const closed = await closeSession(
      { ...row, startedAt: new Date(row.startedAt) },
      {
        trigger: 'office_exit',
        departedAt: new Date(crossedAt),
        officeCrossingId: crossingId,
        stops: [],
      },
    )
    if (closed) result.closedAtOfficeExit++
  }

  // Fallback: the first recorded job zone visit with this employee in its crew after the session started.
  const arrivals = await db.execute<
    Candidate & { visitId: string; arrivedAt: Date }
  >(sql`
    select distinct on (s.id)
      s.id as "sessionId", s.employee_id as "employeeId", e.user_id as "userId",
      s.started_at as "startedAt", s.timezone, s.work_date::text as "workDate",
      v.job_id as "jobId", v.device_id as "deviceId",
      v.id as "visitId", v.confirmed_entry_at as "arrivedAt"
    from attendance_session s
    join employee e on e.id = s.employee_id
    join gps_job_visit_crew vc on vc.employee_id = s.employee_id and vc.outcome = 'recorded'
    join gps_job_visit v on v.id = vc.visit_id
      and v.confirmed_entry_at > s.started_at and v.confirmed_entry_at <= ${now.toISOString()}::timestamptz
    where ${openAfterHours}
    order by s.id, v.confirmed_entry_at, v.id
  `)
  for (const row of arrivals.rows) {
    const candidate = {
      ...row,
      startedAt: new Date(row.startedAt),
      arrivedAt: new Date(row.arrivedAt),
    }
    // An office exit still being confirmed wins: the main trigger ends the session next run.
    if (await officeExitPending(candidate.deviceId)) continue
    const fixes = await db
      .select({
        fixAt: gpsPosition.fixAt,
        valid: gpsPosition.valid,
        latitude: gpsPosition.latitude,
        longitude: gpsPosition.longitude,
        speedKmh: gpsPosition.speedKmh,
      })
      .from(gpsPosition)
      .where(
        and(
          eq(gpsPosition.deviceId, candidate.deviceId),
          eq(gpsPosition.valid, true),
          gte(
            gpsPosition.fixAt,
            new Date(candidate.startedAt.getTime() - DEPARTURE_LOOKBACK_MS),
          ),
          lte(gpsPosition.fixAt, candidate.arrivedAt),
        ),
      )
      .orderBy(asc(gpsPosition.fixAt), asc(gpsPosition.receivedAt))
      .limit(5000)
    const trip = findJobTripStart({
      fixes,
      sessionStartedAt: candidate.startedAt,
      arrivedAt: candidate.arrivedAt,
    })
    if (trip.kind === 'flagged') {
      if (
        await flagSession(candidate, {
          visitId: candidate.visitId,
          reason: trip.reason,
        })
      )
        result.flagged++
      continue
    }
    const closed = await closeSession(candidate, {
      trigger: 'job_arrival',
      departedAt: trip.departedAt,
      visitId: candidate.visitId,
      stops: trip.stops,
    })
    if (closed) result.closedAtTripStart++
  }
  return result
}

async function officeExitPending(deviceId: string) {
  const row = (
    await db
      .select({ state: gpsOfficePresence.state })
      .from(gpsOfficePresence)
      .where(eq(gpsOfficePresence.deviceId, deviceId))
  ).at(0)
  return row?.state === 'pending_exit'
}

/**
 * Ends the session at the departure, records the evidence and tells the employee, in one
 * transaction. The conditional update only touches a session that is still open and started before
 * the departure, so a clock-out or automatic close that won the race simply leaves it alone.
 */
async function closeSession(
  candidate: Candidate,
  departure: {
    trigger: 'office_exit' | 'job_arrival'
    departedAt: Date
    officeCrossingId?: string
    visitId?: string
    stops: DepartureStop[]
  },
) {
  return db.transaction(async (tx) => {
    // Lock the session and recheck it: a clock-out or automatic close may have won the race.
    const open = (
      await tx
        .select({ id: attendanceSession.id })
        .from(attendanceSession)
        .where(
          and(
            eq(attendanceSession.id, candidate.sessionId),
            isNull(attendanceSession.endedAt),
            lt(attendanceSession.startedAt, departure.departedAt),
          ),
        )
        .for('update')
    ).at(0)
    if (!open) return false
    const inserted = await tx
      .insert(attendanceGpsDeparture)
      .values({
        sessionId: candidate.sessionId,
        employeeId: candidate.employeeId,
        jobId: candidate.jobId,
        deviceId: candidate.deviceId,
        trigger: departure.trigger,
        outcome: 'closed',
        departedAt: departure.departedAt,
        officeCrossingId: departure.officeCrossingId ?? null,
        visitId: departure.visitId ?? null,
        stops: departure.stops,
      })
      .onConflictDoNothing()
      .returning({ id: attendanceGpsDeparture.id })
    // Another run already handled this session.
    if (inserted.length !== 1) return false
    await tx
      .update(attendanceSession)
      .set({
        endedAt: departure.departedAt,
        // The GPS end is the session's original end, so only a later HR change reads as corrected.
        originalEndedAt: departure.departedAt,
        revision: sql`${attendanceSession.revision} + 1`,
      })
      .where(eq(attendanceSession.id, candidate.sessionId))
    const time = formatAttendanceTime(
      departure.departedAt.toISOString(),
      candidate.timezone,
    )
    await deliverNotifications(tx, {
      eventKey: `gps-departure:${candidate.sessionId}`,
      recipientIds: [candidate.userId],
      title: 'სამუშაო სესია დასრულდა',
      body:
        departure.trigger === 'office_exit'
          ? `სამუშაო საათების შემდეგ დაწყებული სესია ${time}-ზე დასრულდა, როცა სამუშაოს მანქანა ოფისიდან გავიდა. ობიექტზე გატარებულ დროს GPS ითვლის.`
          : `სამუშაო საათების შემდეგ დაწყებული სესია ${time}-ზე დასრულდა, როცა სამუშაოს მანქანა ობიექტისკენ დაიძრა. ობიექტზე გატარებულ დროს GPS ითვლის.`,
      destination: { kind: 'attendance_clock', workDate: candidate.workDate },
    })
    await signalRealtime(tx, {
      topic: 'attendance',
      subjectId: candidate.employeeId,
    })
    return true
  })
}

/** Records that the positions cannot show when the employee left; the session stays open for HR. */
async function flagSession(
  candidate: Candidate,
  flag: { visitId: string; reason: 'trip_before_session' | 'no_clear_trip' },
) {
  const inserted = await db
    .insert(attendanceGpsDeparture)
    .values({
      sessionId: candidate.sessionId,
      employeeId: candidate.employeeId,
      jobId: candidate.jobId,
      deviceId: candidate.deviceId,
      trigger: 'job_arrival',
      outcome: 'flagged',
      flagReason: flag.reason,
      visitId: flag.visitId,
    })
    .onConflictDoNothing()
    .returning({ id: attendanceGpsDeparture.id })
  return inserted.length === 1
}

/** Earliest office exit that can still belong to a later job visit's trip. */
const OFFICE_EXIT_BEFORE_VISIT_MS = 12 * 3_600_000

/**
 * GPS crew correction interface (task I of the overtime task list). When HR takes a person off a
 * GPS job visit, an after-hours session that GPS closed for them because of that visit loses its
 * evidence: the fallback close at this visit's trip, or the office exit of the same job and
 * tracker in the 12 hours before the visit. Each such session goes back to review once: the
 * evidence row is marked, an approved or rejected session returns to pending, and the change is
 * audited. The session end stays where GPS put it until HR corrects it, and the person who was
 * added is never closed after the fact. The caller owns the transaction and authorization.
 */
export async function reopenGpsDeparturesAfterCrewRemoval(
  tx: AttendanceTransaction,
  input: {
    employeeId: string
    visit: {
      id: string
      jobId: string
      deviceId: string
      confirmedEntryAt: Date
    }
    actorId: string
    reason: string
  },
) {
  const { visit } = input
  const departures = await tx
    .select({
      id: attendanceGpsDeparture.id,
      sessionId: attendanceGpsDeparture.sessionId,
    })
    .from(attendanceGpsDeparture)
    .where(
      and(
        eq(attendanceGpsDeparture.employeeId, input.employeeId),
        eq(attendanceGpsDeparture.outcome, 'closed'),
        isNull(attendanceGpsDeparture.crewCorrectedAt),
        or(
          and(
            eq(attendanceGpsDeparture.trigger, 'job_arrival'),
            eq(attendanceGpsDeparture.visitId, visit.id),
          ),
          and(
            eq(attendanceGpsDeparture.trigger, 'office_exit'),
            eq(attendanceGpsDeparture.jobId, visit.jobId),
            eq(attendanceGpsDeparture.deviceId, visit.deviceId),
            lte(attendanceGpsDeparture.departedAt, visit.confirmedEntryAt),
            gte(
              attendanceGpsDeparture.departedAt,
              new Date(
                visit.confirmedEntryAt.getTime() - OFFICE_EXIT_BEFORE_VISIT_MS,
              ),
            ),
          ),
        ),
      ),
    )
    .for('update')
  const now = new Date()
  for (const departure of departures) {
    await tx
      .update(attendanceGpsDeparture)
      .set({ crewCorrectedAt: now })
      .where(eq(attendanceGpsDeparture.id, departure.id))
    const session = (
      await tx
        .select({
          id: attendanceSession.id,
          reviewState: attendanceSession.reviewState,
          approvedOutsideSeconds: attendanceSession.approvedOutsideSeconds,
          revision: attendanceSession.revision,
        })
        .from(attendanceSession)
        .where(eq(attendanceSession.id, departure.sessionId))
        .for('update')
    ).at(0)
    if (!session) continue
    if (session.reviewState !== 'pending')
      await tx
        .update(attendanceSession)
        .set({
          reviewState: 'pending',
          approvedOutsideSeconds: 0,
          revision: session.revision + 1,
        })
        .where(eq(attendanceSession.id, session.id))
    await recordAttendanceAudit(
      tx,
      input.actorId,
      session.id,
      'attendance.gps_crew_corrected',
      input.reason,
      {
        reviewState: session.reviewState,
        approvedOutsideSeconds: session.approvedOutsideSeconds,
      },
      { reviewState: 'pending', approvedOutsideSeconds: 0 },
    )
  }
  if (departures.length > 0)
    await signalRealtime(tx, {
      topic: 'attendance',
      subjectId: input.employeeId,
    })
  return departures.length
}
