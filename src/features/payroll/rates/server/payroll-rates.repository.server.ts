import '@tanstack/react-start/server-only'
import { count, desc, eq, max, sql } from 'drizzle-orm'
import { db } from '#/db'
import { payrollPayment, payrollRatePolicy, user } from '#/db/schema'
import type { PayrollTransaction } from '../../server/payroll-settings.repository.server'

export const transactPayrollRates = db.transaction.bind(db)

export type RatePolicyEvent = Pick<
  typeof payrollRatePolicy.$inferSelect,
  'version' | 'effectiveMonth' | 'rules' | 'cancelsVersion'
>

/** Serializes rate changes and cancellations, including the very first save when no row exists. */
export async function lockRates(tx: PayrollTransaction) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('team-adwings-payroll-rate-policy'))`,
  )
}

export async function latestVersion(tx: PayrollTransaction) {
  const row = (
    await tx
      .select({ version: max(payrollRatePolicy.version) })
      .from(payrollRatePolicy)
  ).at(0)
  return row?.version ?? 0
}

/**
 * Every rate event in version order. The table holds one row per deliberate company-wide
 * change, so the full timeline stays small enough to resolve in memory.
 */
export function listEvents(tx: PayrollTransaction): Promise<RatePolicyEvent[]> {
  return tx
    .select({
      version: payrollRatePolicy.version,
      effectiveMonth: payrollRatePolicy.effectiveMonth,
      rules: payrollRatePolicy.rules,
      cancelsVersion: payrollRatePolicy.cancelsVersion,
    })
    .from(payrollRatePolicy)
    .orderBy(payrollRatePolicy.version)
}

/** One page of audited events, newest first, with the recording account's display name. */
export async function listHistory(
  tx: PayrollTransaction,
  page: number,
  pageSize: number,
) {
  const [rows, [{ total }]] = await Promise.all([
    tx
      .select({
        version: payrollRatePolicy.version,
        effectiveMonth: payrollRatePolicy.effectiveMonth,
        rules: payrollRatePolicy.rules,
        cancelsVersion: payrollRatePolicy.cancelsVersion,
        reason: payrollRatePolicy.reason,
        actorName: user.name,
        createdAt: payrollRatePolicy.createdAt,
      })
      .from(payrollRatePolicy)
      .innerJoin(user, eq(user.id, payrollRatePolicy.actorId))
      .orderBy(desc(payrollRatePolicy.version))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    tx.select({ total: count() }).from(payrollRatePolicy),
  ])
  return { rows, total }
}

/** True once any salary, installment or adjustment payment was published for the earning month. */
export async function monthHasPayments(
  tx: PayrollTransaction,
  monthStart: string,
) {
  const row = (
    await tx
      .select({ total: count() })
      .from(payrollPayment)
      .where(eq(payrollPayment.month, monthStart))
  ).at(0)
  return (row?.total ?? 0) > 0
}

export async function insertEvent(
  tx: PayrollTransaction,
  data: typeof payrollRatePolicy.$inferInsert,
) {
  const row = (
    await tx
      .insert(payrollRatePolicy)
      .values(data)
      .returning({ version: payrollRatePolicy.version })
  ).at(0)
  return row
}
