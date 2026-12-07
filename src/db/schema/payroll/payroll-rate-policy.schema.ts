import { sql } from 'drizzle-orm'
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { createdAt, uuidv7PrimaryKey } from '../_shared/columns'
import { user } from '../auth/auth.schema'
import type { StoredRateRules } from '#/features/payroll/rates/payroll-rates.rules'

/**
 * Company-wide payroll rate rules (time bands, premium multipliers and allowances) by earning month.
 * Each row is one immutable, audited event: either a rule change starting in a month, or the
 * cancellation of a change that has not taken effect yet. A month uses the latest active change
 * starting on or before it; with no applicable row the application uses its built-in defaults.
 */
export const payrollRatePolicy = pgTable(
  'payroll_rate_policy',
  {
    /** PostgreSQL 18 UUIDv7 record identity. */
    id: uuidv7PrimaryKey(),
    /** Company-wide monotonic event number; used for optimistic concurrency and same-month tie-breaking. */
    version: integer('version').notNull(),
    /** First day of the company-local earning month this change applies from; date-only, no timezone. */
    effectiveMonth: date('effective_month', { mode: 'string' }).notNull(),
    /**
     * Complete rule set for a change; null on a cancellation event. Validated by Zod before insert.
     * Versions saved before `fixedRestDayBasis` existed lack it and are read as the per-day basis.
     */
    rules: jsonb('rules').$type<StoredRateRules>(),
    /** Version of the earlier change this event cancels; null on a rule change. */
    cancelsVersion: integer('cancels_version'),
    /** Trusted payroll configurator who recorded the event; restricted so the audit trail survives. */
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Required explanation shown in the change history. */
    reason: text('reason').notNull(),
    /** Database-generated UTC instant when the event was recorded. */
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('payroll_rate_policy_version').on(table.version),
    // Resolution reads the latest change on or before a month.
    index('payroll_rate_policy_effective').on(
      table.effectiveMonth,
      table.version,
    ),
    // A change can be cancelled at most once.
    uniqueIndex('payroll_rate_policy_cancels')
      .on(table.cancelsVersion)
      .where(sql`${table.cancelsVersion} is not null`),
    check('payroll_rate_policy_version_valid', sql`${table.version} > 0`),
    check(
      'payroll_rate_policy_month_valid',
      sql`extract(day from ${table.effectiveMonth}) = 1 and ${table.effectiveMonth} between date '2000-01-01' and date '2100-12-01'`,
    ),
    check(
      'payroll_rate_policy_kind_valid',
      sql`(${table.cancelsVersion} is null and jsonb_typeof(${table.rules}) = 'object') or (${table.cancelsVersion} is not null and ${table.rules} is null and ${table.cancelsVersion} < ${table.version})`,
    ),
    check(
      'payroll_rate_policy_reason_valid',
      sql`length(trim(${table.reason})) between 5 and 500`,
    ),
  ],
)
