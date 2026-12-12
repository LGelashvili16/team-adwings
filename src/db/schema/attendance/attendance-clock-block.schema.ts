import { sql } from 'drizzle-orm'
import {
  check,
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
 * A clock-in block. One row is created when an employee forgets to clock out of an after-hours
 * session and the server closes it at the morning clock-out time. While the row is active
 * (liftedAt is null) the employee cannot start work, not even through an HR-assisted clock-in,
 * until HR checks the real hours and unblocks. Rows are never deleted, so they keep the history of
 * who was blocked, who unblocked them and why.
 */
export const attendanceClockBlock = pgTable(
  'attendance_clock_block',
  {
    /** PostgreSQL 18 UUIDv7 identity; never used as proof of access. */
    id: uuidv7PrimaryKey(),
    /** Blocked employee; deleting the employee cannot erase the block history. */
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employee.id, { onDelete: 'restrict' }),
    /** After-hours session the server closed at the morning clock-out; it caused this block. One block per session. */
    sessionId: uuid('session_id')
      .notNull()
      .references(() => attendanceSession.id, { onDelete: 'restrict' }),
    /** UTC instant of the automatic morning clock-out that started the block. */
    blockedAt: timestamp('blocked_at', { withTimezone: true }).notNull(),
    /** UTC instant when HR unblocked clock-in; null while the block is active. */
    liftedAt: timestamp('lifted_at', { withTimezone: true }),
    /** HR or administrator account that unblocked clock-in; null while the block is active. */
    liftedById: text('lifted_by_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    /** Reason HR gave when unblocking (5 to 500 characters); null while the block is active. */
    liftReason: text('lift_reason'),
    /** Database-generated UTC insert time. */
    createdAt: createdAt(),
  },
  (table) => [
    // At most one active block per employee. The clock-in check and the directory filter read
    // active blocks through this index, and it makes the background task's insert idempotent.
    uniqueIndex('attendance_clock_block_one_active')
      .on(table.employeeId)
      .where(sql`${table.liftedAt} is null`),
    uniqueIndex('attendance_clock_block_session_once').on(table.sessionId),
    // Unblocking always records the instant, the account and the reason together.
    check(
      'attendance_clock_block_lift_complete',
      sql`(${table.liftedAt} is null and ${table.liftedById} is null and ${table.liftReason} is null) or (${table.liftedAt} is not null and ${table.liftedById} is not null and length(trim(${table.liftReason})) between 5 and 500)`,
    ),
  ],
)
