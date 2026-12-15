import { sql } from 'drizzle-orm'
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, uuidv7PrimaryKey } from '#/db/schema/_shared/columns'
import { user } from '#/db/schema/auth/auth.schema'
import { employee } from '#/db/schema/employees/employee.schema'
import { attendanceSession } from './attendance.schema'

/**
 * A timed clock-in lock after a night clock-out (decided on 2026-12-15). One row is created when
 * an employee ends their own after-hours session between local midnight and the morning
 * clock-out time. For three hours after that clock-out the employee cannot start work, not even
 * through an HR-assisted clock-in. Unlike the 10:00 clock-in block it ends by itself at `endsAt`;
 * HR may lift it earlier. Rows are never deleted, so they keep the history of every lock.
 */
export const attendanceNightLock = pgTable(
  'attendance_night_lock',
  {
    /** PostgreSQL 18 UUIDv7 identity; never used as proof of access. */
    id: uuidv7PrimaryKey(),
    /** Locked employee; deleting the employee cannot erase the lock history. */
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employee.id, { onDelete: 'restrict' }),
    /** After-hours session whose clock-out started the lock. One lock per session. */
    sessionId: uuid('session_id')
      .notNull()
      .references(() => attendanceSession.id, { onDelete: 'restrict' }),
    /** UTC instant of the employee's clock-out that started the lock. */
    clockedOutAt: timestamp('clocked_out_at', { withTimezone: true }).notNull(),
    /** UTC instant the lock ends by itself: three hours after the clock-out. */
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    /** UTC instant when HR lifted the lock early; null unless lifted before `endsAt`. */
    liftedAt: timestamp('lifted_at', { withTimezone: true }),
    /** HR or administrator account that lifted the lock early; null unless lifted. */
    liftedById: text('lifted_by_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    /** Reason HR gave when lifting the lock early (5 to 500 characters); null unless lifted. */
    liftReason: text('lift_reason'),
    /** Database-generated UTC insert time. */
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('attendance_night_lock_session_once').on(table.sessionId),
    // Clock-in and the attendance pages read the employee's latest unlifted lock.
    index('attendance_night_lock_employee').on(
      table.employeeId,
      table.endsAt.desc(),
    ),
    check(
      'attendance_night_lock_window',
      sql`${table.endsAt} > ${table.clockedOutAt}`,
    ),
    // Lifting always records the instant, the account and the reason together.
    check(
      'attendance_night_lock_lift_complete',
      sql`(${table.liftedAt} is null and ${table.liftedById} is null and ${table.liftReason} is null) or (${table.liftedAt} is not null and ${table.liftedById} is not null and length(trim(${table.liftReason})) between 5 and 500)`,
    ),
  ],
)
