import { sql } from 'drizzle-orm'
import {
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, uuidv7PrimaryKey } from '#/db/schema/_shared/columns'
import { user } from '#/db/schema/auth/auth.schema'
import { employee } from '#/db/schema/employees/employee.schema'
import { payrollPolicy } from './payroll-policy.schema'
import type { PayStage } from '#/features/payroll/payroll-settings.schemas'

/** One published amount per employee, earning month and payment stage. Rows are written once when a payroll manager publishes a stage and are never edited, so later payroll changes cannot rewrite money already issued. */
export const payrollPayment = pgTable(
  'payroll_payment',
  {
    /** Database-generated UUIDv7 identity of this published payment. */
    id: uuidv7PrimaryKey(),
    /** Employee who received this amount; history is kept, so deletion is restricted. */
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employee.id, { onDelete: 'restrict' }),
    /** First calendar date of the company-local earning month this payment belongs to. */
    month: date('month', { mode: 'string' }).notNull(),
    /** Payment stage: first half salary, salary (remaining salary plus any termination compensation) or adjustments (bonuses and premiums). */
    stage: text('stage').$type<PayStage>().notNull(),
    /** Payroll policy version whose payment schedule applied at publication. */
    policyVersion: integer('policy_version')
      .notNull()
      .references(() => payrollPolicy.version, { onDelete: 'restrict' }),
    /** Company-local calendar date the amount was issued. */
    paidOn: date('paid_on', { mode: 'string' }).notNull(),
    /** Salary part in tetri; zero for the adjustments stage. */
    baseMinor: integer('base_minor').notNull(),
    /** Bonus part in tetri; only paid in the adjustments stage. */
    bonusMinor: integer('bonus_minor').notNull(),
    /** Premium part in tetri; only paid in the adjustments stage. */
    premiumMinor: integer('premium_minor').notNull(),
    /** Termination compensation in tetri. Paid with the final salary; the adjustments stage pays it only when that salary was already issued without it. Always zero for the first payment. */
    compensationMinor: integer('compensation_minor').notNull().default(0),
    /** Fine deducted at this stage in tetri. */
    fineMinor: integer('fine_minor').notNull(),
    /** Net issued amount in tetri: base plus bonus, premium and compensation minus fine. */
    totalMinor: integer('total_minor').notNull(),
    /** Payroll manager who published this payment. */
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Actor-scoped retry identity shared by one publication request. */
    requestId: uuid('request_id').notNull(),
    /** SHA-256 of the validated publication command, rejecting changed retries. */
    commandHash: text('command_hash').notNull(),
    /** Database-generated UTC publication instant. */
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('payroll_payment_employee_stage').on(
      t.employeeId,
      t.month,
      t.stage,
    ),
    index('payroll_payment_month').on(t.month),
    index('payroll_payment_request').on(t.actorId, t.requestId),
    check(
      'payroll_payment_scope',
      sql`extract(day from ${t.month}) = 1 and ${t.paidOn} >= ${t.month} and ${t.stage} in ('first','salary','adjustments')`,
    ),
    check(
      'payroll_payment_amounts',
      sql`${t.baseMinor} between 0 and 100000000 and ${t.bonusMinor} between 0 and 100000000 and ${t.premiumMinor} between 0 and 100000000 and ${t.compensationMinor} between 0 and 100000000 and ${t.fineMinor} between 0 and 100000000 and ${t.totalMinor} between 0 and 400000000 and ${t.totalMinor} = ${t.baseMinor} + ${t.bonusMinor} + ${t.premiumMinor} + ${t.compensationMinor} - ${t.fineMinor}`,
    ),
    check(
      'payroll_payment_stage_components',
      sql`(${t.stage} = 'adjustments' and ${t.baseMinor} = 0) or (${t.stage} = 'salary' and ${t.bonusMinor} = 0 and ${t.premiumMinor} = 0) or (${t.stage} = 'first' and ${t.bonusMinor} = 0 and ${t.premiumMinor} = 0 and ${t.compensationMinor} = 0 and ${t.fineMinor} = 0)`,
    ),
    check('payroll_payment_hash', sql`${t.commandHash} ~ '^[0-9a-f]{64}$'`),
  ],
)
