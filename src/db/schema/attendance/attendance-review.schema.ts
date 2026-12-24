import { sql } from 'drizzle-orm'
import {
  check,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  time,
  uuid,
  index,
} from 'drizzle-orm/pg-core'
import { createdAt, uuidv7PrimaryKey } from '../_shared/columns'
import { user } from '../auth/auth.schema'
import { employee } from '../employees/employee.schema'

/** Direct employee-to-reviewer assignments: the review scope of an account without company-wide attendance access. No screen creates or revokes them since 2026-12-01, and attendance alerts ignore them. */
export const attendanceReviewer = pgTable(
  'attendance_reviewer',
  {
    /** Trusted reviewer account, independently checked for current permissions. */
    reviewerId: text('reviewer_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Employee whose attendance may be reviewed. */
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employee.id, { onDelete: 'restrict' }),
    /** Creation instant for the explicit assignment. */
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.reviewerId, table.employeeId] })],
)

/** Single-company attendance rules: the automatic clock-out times and start grace periods. One row (id 1); missing means defaults. New sessions copy these values at check-in so later changes never rewrite past sessions. Separate from effective-dated schedules. */
export const attendanceSetting = pgTable(
  'attendance_setting',
  {
    /** Fixed singleton identifier. */
    id: integer('id').primaryKey().default(1),
    /** Open-session hours after which reviewers get a long-session notice. Not an automatic cutoff and no longer edited in the UI; the clock-out times below end sessions. */
    maxOpenHours: integer('max_open_hours').notNull().default(14),
    /** Company-local wall time (HH:MM) of the evening automatic clock-out on a day without scheduled hours, default 19:00. Scheduled days close at the scheduled end plus checkoutAllowanceMinutes instead. Applies to sessions started after it is saved. */
    eveningCheckoutTime: time('evening_checkout_time')
      .notNull()
      .default('19:00'),
    /** Company-local wall time (HH:MM) of the morning automatic clock-out, default 10:00. An after-hours session (started at or after the scheduled end, at or after the evening time on a day without scheduled hours, or between 00:00 and 05:00) closes at this time, needs review and blocks further clock-ins until HR unblocks. */
    morningCheckoutTime: time('morning_checkout_time')
      .notNull()
      .default('10:00'),
    /** Whole minutes after the scheduled end at which a forgotten clock-out closes on a scheduled day, default 15, 0 to 240. Gives time to clock out without paying a forgotten hour. Only covers a session already running at the scheduled end; a clock-in after the end is after hours. Applies to sessions started after it is saved. */
    checkoutAllowanceMinutes: integer('checkout_allowance_minutes')
      .notNull()
      .default(15),
    /** Company-local wall time (HH:MM) at which the evening rest period ends, default 20:00. From the evening automatic clock-out (scheduled end plus checkoutAllowanceMinutes, or eveningCheckoutTime on a day without scheduled hours) until this time nobody can start work. Not copied to sessions: clock-in reads the current value, so a change applies immediately. */
    restPeriodEndTime: time('rest_period_end_time').notNull().default('20:00'),
    /** Whole minutes after the scheduled start during which a first arrival is not labelled late; 0 disables the grace. Applies to sessions started after it is saved. */
    lateStartGraceMinutes: integer('late_start_grace_minutes')
      .notNull()
      .default(15),
    /** Whole minutes before the scheduled start during which an arrival is neither an early start nor outside-schedule time; 0 disables the grace. Applies to sessions started after it is saved. */
    earlyStartGraceMinutes: integer('early_start_grace_minutes')
      .notNull()
      .default(5),
    /** Version used to reject stale settings writes. */
    revision: integer('revision').notNull().default(0),
  },
  (table) => [
    check(
      'attendance_setting_valid',
      sql`${table.id} = 1 and ${table.maxOpenHours} between 8 and 72 and ${table.lateStartGraceMinutes} between 0 and 60 and ${table.earlyStartGraceMinutes} between 0 and 60 and ${table.revision} >= 0`,
    ),
    // Mirrors attendanceAutoCheckoutSchema: the evening time is in the afternoon or evening and the morning time stays after the 05:00 after-hours window.
    check(
      'attendance_setting_checkout_times_valid',
      sql`${table.eveningCheckoutTime} between time '12:00' and time '23:59' and ${table.morningCheckoutTime} between time '06:00' and time '14:00' and ${table.checkoutAllowanceMinutes} between 0 and 240`,
    ),
    // Mirrors attendanceAutoCheckoutSchema: the rest period ends in the afternoon or evening of the same workday.
    check(
      'attendance_setting_rest_period_valid',
      sql`${table.restPeriodEndTime} between time '12:00' and time '23:59'`,
    ),
  ],
)

/** Append-only workflow audit. Before/after values contain attendance facts, never authentication records. */
export const attendanceAudit = pgTable(
  'attendance_audit',
  {
    /** Database-generated immutable audit identity. */
    id: uuidv7PrimaryKey(),
    /** Authenticated account authorizing the change. */
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Session, employee assignment, or singleton setting identifier. */
    targetId: text('target_id').notNull(),
    /** Stable attendance operation identifier. */
    action: text('action').notNull(),
    /** Optional (empty string) for manual entries, corrections and approve/reject review notes; at least 5 characters for configuration actions. */
    reason: text('reason').notNull(),
    /** Minimal state immediately before the write. */
    before: jsonb('before').notNull(),
    /** Minimal state immediately after the write. */
    after: jsonb('after').notNull(),
    /** Authoritative database audit timestamp. */
    createdAt: createdAt(),
  },
  (table) => [
    index('attendance_audit_target').on(table.targetId, table.createdAt),
    check(
      'attendance_audit_reason_valid',
      sql`length(trim(${table.reason})) <= 500 and (${table.action} in ('attendance.corrected', 'attendance.created', 'attendance.approved', 'attendance.rejected') or length(trim(${table.reason})) >= 5)`,
    ),
  ],
)
