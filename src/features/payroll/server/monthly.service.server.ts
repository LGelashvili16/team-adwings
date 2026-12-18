import '@tanstack/react-start/server-only'
import { createHash, randomUUID } from 'node:crypto'
import type { z } from 'zod'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { assertPermissions } from '#/lib/authorization/access'
import { currentAuthorization } from '#/lib/authorization/permissions'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import {
  monthlyDetailSchema,
  monthlyAdjustmentsSaveSchema,
  monthlySearchSchema,
} from '../monthly.schemas'
import { monthlyAdjustmentLabels, monthlyTotals } from '../monthly.rules'
import { deliverNotifications } from '#/features/notifications/server/notifications.service.server'
import { formatGeorgianDate } from '#/lib/date-format'
import { currentAccount } from './payroll-settings.repository.server'
import * as salaries from './salary.repository.server'
import * as repository from './monthly.repository.server'
import { undatedAdjustmentIssue } from '../live-payroll.rules'
import type { Actor } from '#/lib/authorization/actor'
import type { DepartureCompensation } from '#/features/employees/employment.schemas'
import type { PayrollTransaction } from './payroll-settings.repository.server'
import type {
  MonthlyDetail,
  MonthlyDirectory,
  MonthlyEntry,
  PublishedPayment,
} from '../monthly.types'

/**
 * Monthly bonuses, premiums, compensations and fines. Each revision of an employee's month is an
 * immutable row; the live salaries table reads the latest one. Payouts are no longer recorded,
 * but payments recorded before that change still protect the lines they settled.
 */
export class MonthlyPayrollError extends Error {}
const fingerprint = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')

async function authorize(
  tx: PayrollTransaction,
  actor: Actor | null,
  write = false,
) {
  if (!actor) throw new AuthorizationError()
  const { account, person } = await currentAccount(tx, actor.id)
  if (!account || account.state !== 'active' || person?.status === 'inactive')
    throw new AuthorizationError()
  const current = { ...actor, ...currentAuthorization(account) }
  assertPermissions(current, [
    'manage.access',
    'payroll.read.all',
    ...(write ? ['payroll.manage' as const] : []),
  ])
  return current
}

/** Legacy months finalized before payment runs existed stay read-only. */
async function state(tx: PayrollTransaction, month: string) {
  const rows = await repository.monthState(tx, month)
  if (rows.length > 1000)
    throw new MonthlyPayrollError(
      'ერთი თვის უწყისი მაქსიმუმ 1 000 თანამშრომელს მოიცავს.',
    )
  return { rows, closed: rows.some((r) => r.status === 'finalized') }
}

function projection(
  row: Awaited<ReturnType<typeof repository.history>>['records'][number],
): MonthlyEntry {
  const r = row.entry
  return {
    userId: row.userId,
    employeeName: row.employeeName,
    actorName: row.actorName,
    version: r.version,
    status: r.status,
    salary: r.salary,
    workedSeconds: r.workedSeconds,
    baseMinor: r.baseMinor,
    baseReason: r.baseReason,
    manualBase: r.manualBase,
    adjustments: r.adjustments,
    bonusMinor: r.bonusMinor,
    premiumMinor: r.premiumMinor,
    compensationMinor: r.compensationMinor,
    fineMinor: r.fineMinor,
    totalMinor: r.totalMinor,
    reason: r.reason,
    recordedAt: r.createdAt.toISOString(),
  }
}

/** A recorded payment that carried bonuses, premiums, compensation or a fine settled these lines. */
function settledAdjustments(payments: PublishedPayment[]) {
  return payments.some(
    (line) =>
      line.stage === 'adjustments' ||
      line.fineMinor > 0 ||
      line.compensationMinor > 0,
  )
}

async function replay(
  tx: PayrollTransaction,
  actorId: string,
  requestId: string,
  hash: string,
) {
  await repository.lockCommand(tx, actorId, requestId)
  const rows = await repository.retries(tx, actorId, requestId)
  if (rows.some((r) => r.commandHash !== hash))
    throw new MonthlyPayrollError(
      'ეს მოთხოვნა უკვე გამოყენებულია სხვა მონაცემებით. ხელახლა გახსენით ფორმა.',
    )
  return rows.length
}

function checkedTotals(
  baseMinor: number,
  adjustments: MonthlyEntry['adjustments'],
  basePending = false,
) {
  const totals = monthlyTotals(baseMinor, adjustments)
  if (
    [
      baseMinor,
      totals.bonusMinor,
      totals.premiumMinor,
      totals.compensationMinor,
      totals.fineMinor,
      Math.abs(totals.totalMinor),
    ].some((v) => v > 100000000) ||
    (!basePending && totals.totalMinor < 0)
  )
    throw new MonthlyPayrollError(
      'ჯამი უნდა იყოს 0-დან 1 000 000 ლარამდე. გადაამოწმეთ თანხები და ჯარიმები.',
    )
  return totals
}

/** Employees with lines in the month, for the adjustments tab. */
export async function readMonthlyPayroll(
  actor: Actor | null,
  input: unknown,
): Promise<MonthlyDirectory> {
  const data = monthlySearchSchema.parse(input)
  return repository.transactMonthly(
    async (tx) => {
      await authorize(tx, actor)
      const month =
        data.month ?? (await getCompanyWorkday(new Date(), tx)).date.slice(0, 7)
      const snapshot = await state(tx, month)
      const result = await repository.directory(tx, month, data)
      return {
        month,
        closed: snapshot.closed,
        total: result.total,
        pageSize: repository.pageSize,
        records: result.records.map((row) => ({
          userId: row.userId,
          employeeName: row.employeeName,
          version: row.version,
          status: row.status,
          bonusMinor: row.bonusMinor,
          premiumMinor: row.premiumMinor,
          compensationMinor: row.compensationMinor,
          fineMinor: row.fineMinor,
          adjustments: row.adjustments,
          paidAdjustments: row.paidAdjustments,
        })),
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}

export async function readMonthlyEmployees(
  actor: Actor | null,
  input: unknown,
) {
  const data = monthlySearchSchema.parse(input)
  return repository.transactMonthly(async (tx) => {
    await authorize(tx, actor, true)
    return repository.employees(tx, data.q, data.page)
  })
}

/** One employee's lines for the month, with their revision history. */
export async function readMonthlyEmployee(
  actor: Actor | null,
  input: unknown,
): Promise<MonthlyDetail> {
  const data = monthlyDetailSchema.parse(input)
  return repository.transactMonthly(
    async (tx) => {
      await authorize(tx, actor)
      const target = await salaries.person(tx, data.userId)
      if (!target) throw new MonthlyPayrollError('თანამშრომელი ვერ მოიძებნა.')
      const rows = await repository.history(
        tx,
        target.id,
        data.month,
        data.page,
      )
      const latest =
        data.page === 1
          ? rows.records
          : (await repository.history(tx, target.id, data.month, 1)).records
      const workday = await getCompanyWorkday(new Date(), tx)
      const payments = await repository.employeePayments(
        tx,
        target.id,
        data.month,
      )
      return {
        timezone: workday.timezone,
        today: workday.date,
        current: latest[0] ? projection(latest[0]) : null,
        history: rows.records.map(projection),
        total: rows.total,
        pageSize: repository.historyPageSize,
        closed: (await state(tx, data.month)).closed,
        adjustmentsSettled: settledAdjustments(payments),
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}

export async function saveMonthlyAdjustments(
  actor: Actor | null,
  input: unknown,
) {
  const data = monthlyAdjustmentsSaveSchema.parse(input)
  const hash = fingerprint({ operation: 'adjustments', ...data })
  return repository.transactMonthly(async (tx) => {
    const current = await authorize(tx, actor, true)
    if (current.id === data.userId)
      throw new MonthlyPayrollError('საკუთარი ჩანაწერების შეცვლა დაუშვებელია.')
    if (await replay(tx, current.id, data.requestId, hash)) return { saved: 1 }
    await writeMonthlyAdjustments(tx, current.id, data, hash, (adjustments) =>
      adjustments.length
        ? 'თვის დამატებითი ჩანაწერები განახლდა.'
        : 'თვის დამატებითი ჩანაწერები ამოღებულია.',
    )
    return { saved: 1 }
  })
}

/**
 * New lines must be dated so the live table can place them in a half of the month. Undated lines
 * written before dates existed may be kept unchanged, but not added or edited.
 */
function assertDatedAdjustments(
  previous: Pick<MonthlyEntry, 'status' | 'adjustments'> | null | undefined,
  next: MonthlyEntry['adjustments'],
) {
  const kept =
    previous && previous.status !== 'voided' ? previous.adjustments : []
  const issue = undatedAdjustmentIssue(kept, next)
  if (issue) throw new MonthlyPayrollError(issue)
}

/** Shared adjustment writer. The caller has authorized the actor and owns the transaction. */
async function writeMonthlyAdjustments(
  tx: PayrollTransaction,
  actorId: string,
  data: z.infer<typeof monthlyAdjustmentsSaveSchema>,
  hash: string,
  revisionReason: (adjustments: MonthlyEntry['adjustments']) => string,
) {
  await repository.lockMonth(tx, data.month)
  const snapshot = await state(tx, data.month)
  if (snapshot.closed)
    throw new MonthlyPayrollError('ეს თვე ძველი ფორმატით არის დასრულებული.')
  const target = await salaries.person(tx, data.userId, 'share')
  if (!target) throw new MonthlyPayrollError('თანამშრომელი ვერ მოიძებნა.')
  const previous = await repository.currentEntry(tx, target.id, data.month)
  if ((previous?.version ?? 0) !== data.expectedVersion)
    throw new MonthlyPayrollError(
      'ჩანაწერი უკვე შეიცვალა. ხელახლა გახსენით ფორმა.',
    )
  if (!previous && snapshot.rows.length >= 1000)
    throw new MonthlyPayrollError(
      'ერთი თვის უწყისი მაქსიმუმ 1 000 თანამშრომელს მოიცავს.',
    )
  const draft = previous?.status === 'draft' ? previous : undefined
  const { adjustments } = data
  assertDatedAdjustments(previous, adjustments)
  if (!draft && !adjustments.length)
    throw new MonthlyPayrollError('დაამატეთ ბონუსი, პრემია ან ჯარიმა.')
  const payments = await repository.employeePayments(tx, target.id, data.month)
  if (settledAdjustments(payments))
    throw new MonthlyPayrollError(
      'ამ თვის ჩანაწერები უკვე გაცემულ თანხაშია და აღარ იცვლება.',
    )
  const baseMinor = draft?.baseMinor ?? 0
  const totals = checkedTotals(baseMinor, adjustments, !draft?.salary)
  await repository.insert(tx, {
    employeeId: target.id,
    month: `${data.month}-01`,
    version: data.expectedVersion + 1,
    status:
      !draft?.salary && !adjustments.length && !payments.length
        ? 'voided'
        : 'draft',
    salary: draft?.salary ?? null,
    workedSeconds: draft?.workedSeconds ?? 0,
    manualBase: draft?.manualBase ?? false,
    baseReason: draft?.baseReason ?? '',
    baseMinor,
    adjustments,
    ...totals,
    actorId,
    reason: revisionReason(adjustments),
    requestId: data.requestId,
    commandHash: hash,
  })
  await notifyNewAdjustments(tx, {
    actorId,
    userId: data.userId,
    employeeId: target.id,
    month: data.month,
    version: data.expectedVersion + 1,
    before:
      previous && previous.status !== 'voided' ? previous.adjustments : [],
    after: adjustments,
  })
}

/**
 * A bonus, premium, compensation or fine changes what the employee is paid, so they are told
 * which lines were added or changed. Amounts stay on the private salary page rather than in an
 * inbox entry or toast someone nearby could read. Removed lines are visible there too.
 */
async function notifyNewAdjustments(
  tx: PayrollTransaction,
  change: {
    actorId: string
    userId: string
    employeeId: string
    month: string
    version: number
    before: MonthlyEntry['adjustments']
    after: MonthlyEntry['adjustments']
  },
) {
  const remaining = change.before.map((line) => JSON.stringify(line))
  const added = change.after.filter((line) => {
    const index = remaining.indexOf(JSON.stringify(line))
    if (index === -1) return true
    remaining.splice(index, 1)
    return false
  })
  if (!added.length) return
  const lines = added.map(
    (line) =>
      `${monthlyAdjustmentLabels[line.kind]}${line.date ? `, ${formatGeorgianDate(line.date)}` : ''}`,
  )
  await deliverNotifications(tx, {
    eventKey: `payroll-adjustment:${change.employeeId}:${change.month}:${change.version}`,
    recipientIds: [change.userId],
    actorId: change.actorId,
    title: added.some((line) => line.kind === 'fine')
      ? 'ხელფასში ჯარიმა აისახა'
      : 'ხელფასში ახალი ჩანაწერი აისახა',
    body: `${lines.join('; ')}. თანხა და დეტალები იხილეთ ხელფასის გვერდზე.`.slice(
      0,
      2000,
    ),
    destination: { kind: 'payroll', month: change.month },
  })
}

/**
 * Prices a termination compensation. A month multiple uses the salary agreement
 * in effect on the last working day, so the amount never depends on a figure sent
 * by the browser. Only a fixed monthly salary has a "month of salary"; hourly or
 * missing agreements need a typed amount.
 */
async function compensationAmount(
  tx: PayrollTransaction,
  employeeId: string,
  endDate: string,
  compensation: DepartureCompensation,
) {
  if (compensation.kind === 'manual')
    return {
      amountMinor: compensation.amountMinor,
      note: 'დასაქმების დასრულება კომპანიის ინიციატივით.',
    }
  const term = (
    await repository.salarySources(tx, employeeId, endDate, endDate)
  ).at(0)
  if (!term || term.kind !== 'monthly')
    throw new MonthlyPayrollError(
      'თვის ხელფასის მიხედვით კომპენსაცია მხოლოდ ფიქსირებული თვიური ხელფასისთვის გამოითვლება. მიუთითეთ თანხა ხელით.',
    )
  const amountMinor = term.amountMinor * compensation.months
  if (amountMinor > 100000000)
    throw new MonthlyPayrollError(
      'კომპენსაცია არ უნდა აღემატებოდეს 1 000 000 ლარს. მიუთითეთ თანხა ხელით.',
    )
  return {
    amountMinor,
    note: `დასაქმების დასრულება კომპანიის ინიციატივით: ${compensation.months} თვის ხელფასი.`,
  }
}

/** Departure workflow lock. Take it before locking the employee so this path uses the same lock order as payroll saves. */
export async function lockPayrollMonthForDeparture(
  tx: PayrollTransaction,
  endDate: string,
) {
  await repository.lockMonth(tx, endDate.slice(0, 7))
}

/**
 * Departure workflow interface: appends a termination compensation line, dated on the last
 * working day, to that month's lines. The caller owns the transaction, so the compensation
 * commits or rolls back with the employment ending. Payroll permissions are checked here
 * against the current persisted identity, independently of the employee-management permission.
 */
export async function addTerminationCompensation(
  tx: PayrollTransaction,
  actor: Actor,
  input: {
    userId: string
    endDate: string
    compensation: DepartureCompensation
  },
) {
  const current = await authorize(tx, actor, true)
  if (current.id === input.userId)
    throw new MonthlyPayrollError('საკუთარი ჩანაწერების შეცვლა დაუშვებელია.')
  const month = input.endDate.slice(0, 7)
  const target = await salaries.person(tx, input.userId, 'share')
  if (!target) throw new MonthlyPayrollError('თანამშრომელი ვერ მოიძებნა.')
  const previous = await repository.currentEntry(tx, target.id, month)
  const existing = previous?.status === 'draft' ? previous.adjustments : []
  // Rescheduling a departure within the same month must not add compensation twice.
  if (existing.some((line) => line.kind === 'compensation'))
    throw new MonthlyPayrollError(
      'ამ თვეში კომპენსაცია უკვე დამატებულია. თანხა ბონუსების, პრემიებისა და ჯარიმების გვერდზე შეცვალეთ და კომპენსაციის ველი ცარიელი დატოვეთ.',
    )
  if (existing.length >= 20)
    throw new MonthlyPayrollError(
      'ამ თვეში უკვე 20 დამატებითი ჩანაწერია. კომპენსაციისთვის ჯერ გაათავისუფლეთ ადგილი.',
    )
  const { amountMinor, note } = await compensationAmount(
    tx,
    target.id,
    input.endDate,
    input.compensation,
  )
  const data = monthlyAdjustmentsSaveSchema.parse({
    month,
    userId: input.userId,
    expectedVersion: previous?.version ?? 0,
    // A departure is single-use through the employment revision check, so a fresh retry identity is safe here.
    requestId: randomUUID(),
    adjustments: [
      ...existing,
      {
        kind: 'compensation',
        // Compensation is earned on the last working day.
        date: input.endDate,
        amountMinor,
        reason: note,
      },
    ],
  })
  await writeMonthlyAdjustments(
    tx,
    current.id,
    data,
    fingerprint({ operation: 'termination-compensation', ...data }),
    () => 'დასაქმების დასრულების კომპენსაცია დაემატა.',
  )
  return { month }
}

/**
 * Attendance review interface: pays an automatic fixed-salary extra (rest-day bonus, overtime,
 * evening and night premium) by appending an ordinary dated bonus or premium line to that month.
 * The caller owns the transaction and has taken the month lock before locking the employee, so
 * the line commits or rolls back with the review decision that records the conversion. Payroll
 * write permission is checked here against the current persisted identity, the same as for a
 * line typed on the adjustments page.
 */
export async function addConvertedExtraLine(
  tx: PayrollTransaction,
  actor: Actor,
  input: {
    userId: string
    month: string
    line: {
      kind: 'bonus' | 'premium'
      date: string
      amountMinor: number
      reason: string
    }
  },
) {
  const current = await authorize(tx, actor, true)
  if (current.id === input.userId)
    throw new MonthlyPayrollError('საკუთარი ჩანაწერების შეცვლა დაუშვებელია.')
  const target = await salaries.person(tx, input.userId, 'share')
  if (!target) throw new MonthlyPayrollError('თანამშრომელი ვერ მოიძებნა.')
  const previous = await repository.currentEntry(tx, target.id, input.month)
  const existing = previous?.status === 'draft' ? previous.adjustments : []
  if (existing.length >= 20)
    throw new MonthlyPayrollError(
      'ამ თვეში უკვე 20 დამატებითი ჩანაწერია. ჯერ გაათავისუფლეთ ადგილი ბონუსების, პრემიებისა და ჯარიმების გვერდზე.',
    )
  const data = monthlyAdjustmentsSaveSchema.parse({
    month: input.month,
    userId: input.userId,
    expectedVersion: previous?.version ?? 0,
    // The review decision is single-use through its own version check, so a fresh retry identity is safe here.
    requestId: randomUUID(),
    adjustments: [...existing, input.line],
  })
  await writeMonthlyAdjustments(
    tx,
    current.id,
    data,
    fingerprint({ operation: 'converted-extra', ...data }),
    () => 'ავტომატური დამატება ბონუსად დაემატა.',
  )
}

/**
 * GPS crew correction interface: a crew change moves GPS pay between people, so the visit's
 * payroll month must still be open for each of them. Takes the month lock first, the same lock
 * order as the adjustments page, and refuses a month finalized in the old format or a person whose
 * salary for that month is already paid. The caller owns the transaction.
 */
export async function assertPayrollMonthOpenFor(
  tx: PayrollTransaction,
  employeeIds: readonly string[],
  month: string,
) {
  await repository.lockMonth(tx, month)
  if ((await state(tx, month)).closed)
    throw new MonthlyPayrollError(
      'ამ თვის ხელფასი უკვე დასრულებულია, ამიტომ შემსრულებლები აღარ იცვლება.',
    )
  for (const employeeId of employeeIds) {
    const payments = await repository.employeePayments(tx, employeeId, month)
    if (payments.some((payment) => payment.stage === 'salary'))
      throw new MonthlyPayrollError(
        'ამ თვის ხელფასი უკვე გაცემულია, ამიტომ შემსრულებლები აღარ იცვლება.',
      )
  }
}
