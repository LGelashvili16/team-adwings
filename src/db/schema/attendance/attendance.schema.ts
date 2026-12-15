import { sql } from 'drizzle-orm'
import {
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, uuidv7PrimaryKey } from '#/db/schema/_shared/columns'
import { employee } from '#/db/schema/employees/employee.schema'
import { companySchedule } from '#/db/schema/scheduling/company-schedule.schema'

/** One employee's actual working interval. Multiple intervals may belong to one workday; open intervals must be resolved before another starts. History is retained. */
export const attendanceSession = pgTable(
  'attendance_session',
  {
    /** PostgreSQL 18 UUIDv7 identity; never used as proof of access. */
    id: uuidv7PrimaryKey(),
    /** Employee derived from the authenticated account; deletion cannot erase attendance. */
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employee.id, { onDelete: 'restrict' }),
    /** Client-generated operation identifier for duplicate-request detection, not a session credential or domain identity. */
    requestId: uuid('request_id').notNull(),
    /** Local calendar date of the scheduled day, preserved even if check-out happens after midnight. */
    workDate: date('work_date', { mode: 'string' }).notNull(),
    /** Named company timezone retained to format this interval after future configuration changes. */
    timezone: text('timezone').notNull(),
    /** Schedule version that supplied the expected hours; retained with a restrictive foreign key. */
    scheduleEffectiveFrom: date('schedule_effective_from', { mode: 'string' })
      .notNull()
      .references(() => companySchedule.effectiveFrom, {
        onDelete: 'restrict',
      }),
    /** Expected start UTC instant; equal endpoints represent confirmed work on a nonworking day. */
    expectedStartAt: timestamp('expected_start_at', {
      withTimezone: true,
    }).notNull(),
    /** Expected end UTC instant captured alongside the expected start; actual work may continue beyond it. */
    expectedEndAt: timestamp('expected_end_at', {
      withTimezone: true,
    }).notNull(),
    /** Actual check-in UTC instant supplied by the application server, never by the browser. */
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    /** Effective checkout; an automatic cutoff is provisional until reviewed. */
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** Instant when the server closed a forgotten session that needs review: an after-hours session at the morning clock-out (which also blocks clock-in), or older sessions at the former 14-hour limit. Such a checkout is provisional until reviewed; null otherwise. */
    autoClosedAt: timestamp('auto_closed_at', { withTimezone: true }),
    /** Automatic clock-out instant captured at clock-in: the evening cutoff (the scheduled end plus the allowance, or the evening clock-out time on a day without scheduled hours) or, for an after-hours session (started at or after the scheduled end), the next morning clock-out. Null for manual entries, which always have an end, and for sessions recorded before automatic clock-out existed. */
    scheduleCutoffAt: timestamp('schedule_cutoff_at', { withTimezone: true }),
    /** Which automatic clock-out scheduleCutoffAt is: 'evening' is an expected close with no review; 'after_hours' marks a session started outside working hours, which always needs review and, if the employee forgets to clock out, blocks clock-in until HR unblocks. Null exactly when scheduleCutoffAt is null. */
    cutoffKind: text('cutoff_kind'),
    /** Instant when the server closed the session at its evening cutoff. An expected checkout, so unlike autoClosedAt it does not ask for review; null when the employee or a manager ended it. */
    scheduleClosedAt: timestamp('schedule_closed_at', { withTimezone: true }),
    /** Original server punch retained when a manager corrects the effective interval. */
    originalStartedAt: timestamp('original_started_at', { withTimezone: true }),
    /** Original checkout remains null when a manager resolves a forgotten checkout. */
    originalEndedAt: timestamp('original_ended_at', { withTimezone: true }),
    /** Optimistic version incremented by checkout, correction and review. */
    revision: integer('revision').notNull().default(0),
    /** Review of the current effective interval; correction always returns it to pending. */
    reviewState: text('review_state').notNull().default('pending'),
    /** Explicit approved outside-schedule attendance seconds; no automatic overtime grant. */
    approvedOutsideSeconds: integer('approved_outside_seconds')
      .notNull()
      .default(0),
    /** Long-session notice threshold in hours captured at check-in; reviewers are notified when an open session passes it. It never closes a session by itself. */
    maxOpenHours: integer('max_open_hours').notNull().default(14),
    /** Late-start grace in whole minutes, copied from the attendance setting at check-in. Arrivals within it are not labelled late. Rows created before the setting existed use the 15 minute default. */
    lateStartGraceMinutes: integer('late_start_grace_minutes')
      .notNull()
      .default(15),
    /** Early-start grace in whole minutes, copied from the attendance setting at check-in. Arrivals within it are neither early starts nor outside-schedule time. Rows created before the setting existed use the 5 minute default. */
    earlyStartGraceMinutes: integer('early_start_grace_minutes')
      .notNull()
      .default(5),
    /** Database-generated UTC insert time, distinct from actual worked times. */
    createdAt: createdAt(),
  },
  (table) => [
    check(
      'attendance_review_state_valid',
      sql`${table.reviewState} in ('pending', 'approved', 'rejected')`,
    ),
    check(
      'attendance_review_values_valid',
      sql`${table.revision} >= 0 and ${table.approvedOutsideSeconds} >= 0 and (${table.reviewState} = 'approved' or ${table.approvedOutsideSeconds} = 0) and ${table.maxOpenHours} between 8 and 72 and ${table.lateStartGraceMinutes} between 0 and 60 and ${table.earlyStartGraceMinutes} between 0 and 60`,
    ),
    // Also protects concurrent requests independently of application-level employee row locks.
    uniqueIndex('attendance_one_open_session')
      .on(table.employeeId)
      .where(sql`${table.endedAt} is null`),
    uniqueIndex('attendance_request_once').on(
      table.employeeId,
      table.requestId,
    ),
    index('attendance_employee_recent').on(
      table.employeeId,
      table.workDate,
      table.startedAt,
    ),
    check(
      'attendance_actual_interval_valid',
      sql`${table.endedAt} is null or ${table.endedAt} >= ${table.startedAt}`,
    ),
    check(
      'attendance_expected_interval_valid',
      sql`${table.expectedEndAt} >= ${table.expectedStartAt}`,
    ),
    check(
      'attendance_schedule_close_valid',
      sql`${table.scheduleClosedAt} is null or ${table.scheduleCutoffAt} is not null`,
    ),
    // A cutoff instant always states which rule produced it, and a kind never exists without its instant.
    check(
      'attendance_cutoff_kind_valid',
      sql`(${table.cutoffKind} is null or ${table.cutoffKind} in ('evening', 'after_hours')) and (${table.cutoffKind} is null) = (${table.scheduleCutoffAt} is null)`,
    ),
    // The background task looks up open sessions whose automatic cutoff has passed.
    index('attendance_open_schedule_cutoff')
      .on(table.scheduleCutoffAt)
      .where(
        sql`${table.endedAt} is null and ${table.scheduleCutoffAt} is not null`,
      ),
  ],
)
