import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  lte,
  max,
  or,
  sql,
} from 'drizzle-orm'
import { db } from '#/db'
import {
  employee,
  employeeEmploymentPeriod,
  employeeSalaryTerm as term,
  payrollMonthlyEntry,
  payrollPayment,
  user,
} from '#/db/schema'
import { monthlyBounds } from '../monthly.rules'
import type { SalaryDirectorySearch } from '../salary.schemas'
import type { PayrollTransaction } from './payroll-settings.repository.server'

export const transactSalaries = db.transaction.bind(db)
export const pageSize = 20
export const historyPageSize = 10
const termColumns = {
  version: term.version,
  effectiveFrom: term.effectiveFrom,
  kind: term.kind,
  amountBasis: term.amountBasis,
  amountMinor: term.amountMinor,
  currency: term.currency,
}
const personColumns = {
  id: employee.id,
  userId: employee.userId,
  name: employee.fullName,
  username: employee.username,
  jobTitle: employee.jobTitle,
  status: employee.status,
}
export async function person(
  tx: PayrollTransaction,
  userId: string,
  lock?: 'share' | 'update',
) {
  const query = tx
    .select(personColumns)
    .from(employee)
    .where(eq(employee.userId, userId))
  return (await (lock ? query.for(lock) : query)).at(0)
}
export async function latestVersion(
  tx: PayrollTransaction,
  employeeId: string,
) {
  return (
    (
      await tx
        .select({ version: term.version })
        .from(term)
        .where(eq(term.employeeId, employeeId))
        .orderBy(desc(term.version))
        .limit(1)
    ).at(0)?.version ?? 0
  )
}
export async function applicable(
  tx: PayrollTransaction,
  employeeId: string,
  date: string,
  future = false,
) {
  return (
    (
      await tx
        .select(termColumns)
        .from(term)
        .where(
          and(
            eq(term.employeeId, employeeId),
            future
              ? gt(term.effectiveFrom, date)
              : lte(term.effectiveFrom, date),
          ),
        )
        .orderBy(
          future ? asc(term.effectiveFrom) : desc(term.effectiveFrom),
          desc(term.version),
        )
        .limit(1)
    ).at(0) ?? null
  )
}
export async function history(
  tx: PayrollTransaction,
  employeeId: string,
  page: number,
  audit: boolean,
) {
  // Self-service never selects administrative reasons or author details.
  if (!audit)
    return tx
      .select({ ...termColumns, createdAt: term.createdAt })
      .from(term)
      .where(eq(term.employeeId, employeeId))
      .orderBy(desc(term.version))
      .limit(historyPageSize)
      .offset((page - 1) * historyPageSize)
  return tx
    .select({
      ...termColumns,
      createdAt: term.createdAt,
      reason: term.reason,
      actorName: user.name,
    })
    .from(term)
    .innerJoin(user, eq(user.id, term.actorId))
    .where(eq(term.employeeId, employeeId))
    .orderBy(desc(term.version))
    .limit(historyPageSize)
    .offset((page - 1) * historyPageSize)
}
export async function totalHistory(tx: PayrollTransaction, employeeId: string) {
  return (
    await tx
      .select({ total: count() })
      .from(term)
      .where(eq(term.employeeId, employeeId))
  )[0].total
}
export async function insert(
  tx: PayrollTransaction,
  values: typeof term.$inferInsert,
) {
  await tx.insert(term).values(values)
}

/**
 * Start date of the employment period in force on `today` per employee (the latest
 * non-voided period that has started). A first salary agreement defaults to it, so entering
 * the salary after the employee started never leaves the first days unpaid.
 */
export async function currentEmploymentStarts(
  tx: PayrollTransaction,
  employeeIds: readonly string[],
  today: string,
): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  if (employeeIds.length === 0) return result
  const rows = await tx
    .selectDistinctOn([employeeEmploymentPeriod.employeeId], {
      employeeId: employeeEmploymentPeriod.employeeId,
      startDate: employeeEmploymentPeriod.startDate,
    })
    .from(employeeEmploymentPeriod)
    .where(
      and(
        inArray(employeeEmploymentPeriod.employeeId, [...employeeIds]),
        isNull(employeeEmploymentPeriod.voidedAt),
        lte(employeeEmploymentPeriod.startDate, today),
      ),
    )
    .orderBy(
      employeeEmploymentPeriod.employeeId,
      desc(employeeEmploymentPeriod.startDate),
    )
  for (const row of rows) result.set(row.employeeId, row.startDate)
  return result
}

/** Resolves the latest company-local date covered by an already-paid salary stage or finalized legacy statement per employee. */
export async function paidThroughDates(
  tx: PayrollTransaction,
  employeeIds: readonly string[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  if (employeeIds.length === 0) return result

  const latestEntries = tx
    .selectDistinctOn(
      [payrollMonthlyEntry.employeeId, payrollMonthlyEntry.month],
      {
        employeeId: payrollMonthlyEntry.employeeId,
        month: payrollMonthlyEntry.month,
        status: payrollMonthlyEntry.status,
      },
    )
    .from(payrollMonthlyEntry)
    .where(inArray(payrollMonthlyEntry.employeeId, [...employeeIds]))
    .orderBy(
      payrollMonthlyEntry.employeeId,
      payrollMonthlyEntry.month,
      desc(payrollMonthlyEntry.version),
    )
    .as('latest_monthly_entries')

  const paymentRows = await tx
    .select({
      employeeId: payrollPayment.employeeId,
      stage: payrollPayment.stage,
      maxMonth: max(payrollPayment.month),
    })
    .from(payrollPayment)
    .where(
      and(
        inArray(payrollPayment.employeeId, [...employeeIds]),
        inArray(payrollPayment.stage, ['first', 'salary']),
      ),
    )
    .groupBy(payrollPayment.employeeId, payrollPayment.stage)
  const finalizedRows = await tx
    .select({
      employeeId: latestEntries.employeeId,
      maxMonth: max(latestEntries.month),
    })
    .from(latestEntries)
    .where(eq(latestEntries.status, 'finalized'))
    .groupBy(latestEntries.employeeId)

  const record = (employeeId: string, candidate: string) => {
    const existing = result.get(employeeId)
    if (!existing || candidate > existing) {
      result.set(employeeId, candidate)
    }
  }

  for (const row of paymentRows) {
    if (!row.maxMonth) continue
    const month = row.maxMonth.slice(0, 7)
    record(
      row.employeeId,
      row.stage === 'first' ? `${month}-15` : monthlyBounds(month).end,
    )
  }

  for (const row of finalizedRows) {
    if (!row.maxMonth) continue
    record(row.employeeId, monthlyBounds(row.maxMonth.slice(0, 7)).end)
  }

  return result
}

export async function directory(
  tx: PayrollTransaction,
  search: SalaryDirectorySearch,
  today: string,
) {
  const current = tx
    .select(termColumns)
    .from(term)
    .where(
      and(eq(term.employeeId, employee.id), lte(term.effectiveFrom, today)),
    )
    .orderBy(desc(term.effectiveFrom), desc(term.version))
    .limit(1)
    .as('current_salary')
  const next = tx
    .select(termColumns)
    .from(term)
    .where(and(eq(term.employeeId, employee.id), gt(term.effectiveFrom, today)))
    .orderBy(asc(term.effectiveFrom), desc(term.version))
    .limit(1)
    .as('next_salary')
  const pattern = `%${search.q.replace(/[\\%_]/g, '\\$&')}%`
  const scope = and(
    search.status !== 'all' ? eq(employee.status, search.status) : undefined,
    search.q
      ? or(
          ilike(employee.fullName, pattern),
          ilike(employee.username, pattern),
          ilike(employee.jobTitle, pattern),
        )
      : undefined,
  )
  const where = and(
    scope,
    search.kind === 'all'
      ? undefined
      : search.kind === 'unconfigured'
        ? isNull(current.kind)
        : eq(current.kind, search.kind),
  )
  const query = () =>
    tx
      .select({
        ...personColumns,
        version: sql<number>`(select coalesce(max(st.version),0) from employee_salary_term st where st.employee_id = ${employee.id})`,
        current: {
          version: current.version,
          effectiveFrom: current.effectiveFrom,
          kind: current.kind,
          amountBasis: current.amountBasis,
          amountMinor: current.amountMinor,
          currency: current.currency,
        },
        next: {
          version: next.version,
          effectiveFrom: next.effectiveFrom,
          kind: next.kind,
          amountBasis: next.amountBasis,
          amountMinor: next.amountMinor,
          currency: next.currency,
        },
      })
      .from(employee)
      .leftJoinLateral(current, sql`true`)
      .leftJoinLateral(next, sql`true`)
  const records = await query()
    .where(where)
    .orderBy(
      search.sort === 'name' ? asc(employee.fullName) : desc(employee.fullName),
      asc(employee.id),
    )
    .limit(pageSize)
    .offset((search.page - 1) * pageSize)
  const total = (
    await tx
      .select({ total: count() })
      .from(employee)
      .leftJoinLateral(current, sql`true`)
      .where(where)
  )[0].total
  const counts = (
    await tx
      .select({
        monthly:
          sql<number>`count(*) filter (where ${current.kind} = 'monthly')`.mapWith(
            Number,
          ),
        hourly:
          sql<number>`count(*) filter (where ${current.kind} = 'hourly')`.mapWith(
            Number,
          ),
        unconfigured:
          sql<number>`count(*) filter (where ${current.kind} is null)`.mapWith(
            Number,
          ),
      })
      .from(employee)
      .leftJoinLateral(current, sql`true`)
      .where(scope)
  )[0]
  const paidThroughByEmployee = await paidThroughDates(
    tx,
    records.map((row) => row.id),
  )
  const employmentStarts = await currentEmploymentStarts(
    tx,
    records.map((row) => row.id),
    today,
  )
  return {
    records: records.map(({ id, ...row }) => ({
      ...row,
      paidThroughDate: paidThroughByEmployee.get(id) ?? null,
      employmentStartDate: employmentStarts.get(id) ?? null,
    })),
    total,
    counts,
    pageSize,
    today,
  }
}

/** Active employees whose salary agreement in force on `today` is hourly. */
export async function countCurrentHourly(
  tx: PayrollTransaction,
  today: string,
) {
  const current = tx
    .select({ kind: term.kind })
    .from(term)
    .where(
      and(eq(term.employeeId, employee.id), lte(term.effectiveFrom, today)),
    )
    .orderBy(desc(term.effectiveFrom), desc(term.version))
    .limit(1)
    .as('current_salary')
  const row = (
    await tx
      .select({ total: count() })
      .from(employee)
      .innerJoinLateral(current, sql`true`)
      .where(and(eq(employee.status, 'active'), eq(current.kind, 'hourly')))
  ).at(0)
  return row?.total ?? 0
}
