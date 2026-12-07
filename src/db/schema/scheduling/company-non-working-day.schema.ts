import { sql } from 'drizzle-orm'
import {
  check,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { createdAt, uuidv7PrimaryKey } from '../_shared/columns'
import { user } from '../auth/auth.schema'

/**
 * Company-wide non-working dates, such as New Year or other public holidays. One row means "this
 * calendar date is a rest day for every employee", overriding the company and individual weekly
 * schedules. Rows are never deleted: removing a date stamps `removedAt`, so the table also serves as
 * the audit trail. Only future dates can be added or removed, which keeps attendance snapshots and
 * already calculated payroll history stable.
 */
export const companyNonWorkingDay = pgTable(
  'company_non_working_day',
  {
    /** PostgreSQL 18 UUIDv7 record identity. */
    id: uuidv7PrimaryKey(),
    /** Company-local calendar date that becomes a rest day; date-only, no timezone. */
    date: date('date', { mode: 'string' }).notNull(),
    /** Georgian name shown to employees and managers, such as `ახალი წელი`; 2-100 characters. */
    name: text('name').notNull(),
    /** Account that marked the date; deletion is restricted so the audit identity is kept. */
    addedBy: text('added_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Database-generated UTC instant when the date was marked. */
    createdAt: createdAt(),
    /** UTC instant when the date was unmarked; null while it is still a rest day. */
    removedAt: timestamp('removed_at', { withTimezone: true }),
    /** Account that unmarked the date; null exactly when `removedAt` is null. */
    removedBy: text('removed_by').references(() => user.id, {
      onDelete: 'restrict',
    }),
  },
  (table) => [
    // At most one active marking per date; also serves the date lookups of schedule resolution.
    uniqueIndex('company_non_working_day_active_date')
      .on(table.date)
      .where(sql`${table.removedAt} is null`),
    // Yearly listings scan by date, including removed rows for history.
    index('company_non_working_day_date').on(table.date, table.createdAt),
    check(
      'company_non_working_day_name_valid',
      sql`length(trim(${table.name})) between 2 and 100`,
    ),
    check(
      'company_non_working_day_date_valid',
      sql`${table.date} between date '2000-01-01' and date '2100-12-31'`,
    ),
    check(
      'company_non_working_day_removal_complete',
      sql`(${table.removedAt} is null) = (${table.removedBy} is null)`,
    ),
  ],
)
