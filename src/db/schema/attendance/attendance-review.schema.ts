import { sql } from 'drizzle-orm'
import {
  check,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
  index,
} from 'drizzle-orm/pg-core'
import { createdAt, uuidv7PrimaryKey } from '../_shared/columns'
import { user } from '../auth/auth.schema'
import { employee } from '../employees/employee.schema'

/** Direct employee-to-reviewer assignments define attendance review scope. Role grants alone do not authorize reviews. */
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

/** Single-company attendance rules: the auto-close limits and start grace periods. One row (id 1); missing means defaults. New sessions copy these values at check-in so later changes never rewrite past sessions. Separate from effective-dated schedules. */
export const attendanceSetting = pgTable(
  'attendance_setting',
  {
    /** Fixed singleton identifier. */
    id: integer('id').primaryKey().default(1),
    /** Maximum open-session hours before review is requested, not an automatic cutoff. */
    maxOpenHours: integer('max_open_hours').notNull().default(14),
    /** Whole minutes after the scheduled start during which a first arrival is not labelled late; 0 disables the grace. Applies to sessions started after it is saved. */
    lateStartGraceMinutes: integer('late_start_grace_minutes')
      .notNull()
      .default(15),
    /** Whole minutes before the scheduled start during which an arrival is neither an early start nor outside-schedule time; 0 disables the grace. Applies to sessions started after it is saved. */
    earlyStartGraceMinutes: integer('early_start_grace_minutes')
      .notNull()
      .default(5),
    /** Whole minutes after the scheduled end at which a fixed monthly salary employee's open session closes automatically; 0 closes it exactly at the scheduled end. Copied into each new clock-in session as its schedule cutoff. */
    fixedSalaryCheckoutGraceMinutes: integer(
      'fixed_salary_checkout_grace_minutes',
    )
      .notNull()
      .default(30),
    /** Version used to reject stale settings writes. */
    revision: integer('revision').notNull().default(0),
  },
  (table) => [
    check(
      'attendance_setting_valid',
      sql`${table.id} = 1 and ${table.maxOpenHours} between 8 and 72 and ${table.lateStartGraceMinutes} between 0 and 60 and ${table.earlyStartGraceMinutes} between 0 and 60 and ${table.fixedSalaryCheckoutGraceMinutes} between 0 and 240 and ${table.revision} >= 0`,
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
