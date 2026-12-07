import '@tanstack/react-start/server-only'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { assertPermission } from '#/lib/authorization/access'
import {
  currentAuthorization,
  hasAnyPermission,
  hasPermission,
} from '#/lib/authorization/permissions'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import {
  earliestRateMonth,
  normalizeStoredRateRules,
  rateRulesEqual,
  resolveRateRulesForMonth,
} from '../payroll-rates.rules'
import {
  cancelPayrollRatesSchema,
  payrollRatesHistorySchema,
  savePayrollRatesSchema,
} from '../payroll-rates.schemas'
import { currentAccount } from '../../server/payroll-settings.repository.server'
import { countCurrentHourly } from '../../server/salary.repository.server'
import * as repository from './payroll-rates.repository.server'
import { activeChanges } from './payroll-rates.timeline.server'
import type { Actor } from '#/lib/authorization/actor'
import type { PayrollTransaction } from '../../server/payroll-settings.repository.server'
import type {
  OwnPayrollRates,
  PayrollRatesHistory,
  PayrollRatesView,
} from '../payroll-rates.types'

export class PayrollRatesError extends Error {}

const historyPageSize = 10

// The reason is optional; the audit row still needs a note, so an empty reason records these defaults.
const DEFAULT_CHANGE_NOTE = 'ანაზღაურების წესები შეიცვალა.'
const DEFAULT_CANCEL_NOTE = 'დაგეგმილი ცვლილება გაუქმდა.'

async function authorize(
  tx: PayrollTransaction,
  actor: Actor | null,
  write: boolean,
) {
  if (!actor) throw new AuthorizationError()
  const { account, person } = await currentAccount(tx, actor.id)
  if (!account || account.state !== 'active' || person?.status === 'inactive')
    throw new AuthorizationError()
  const current = { ...actor, ...currentAuthorization(account) }
  assertPermission(current, 'manage.access')
  if (write) assertPermission(current, 'payroll.configure')
  else if (
    !hasAnyPermission(current, ['payroll.read.all', 'payroll.configure'])
  )
    throw new AuthorizationError()
  return {
    actorId: actor.id,
    canEdit: hasPermission(current, 'payroll.configure'),
  }
}

/** Company-local current month and the earliest month a change may still start in. */
async function editableWindow(tx: PayrollTransaction) {
  const workday = await getCompanyWorkday(new Date(), tx)
  const currentMonth = workday.date.slice(0, 7)
  const currentMonthPaid = await repository.monthHasPayments(
    tx,
    `${currentMonth}-01`,
  )
  return {
    today: workday.date,
    currentMonth,
    earliestMonth: earliestRateMonth(currentMonth, currentMonthPaid),
  }
}

export async function readPayrollRates(
  actor: Actor | null,
): Promise<PayrollRatesView> {
  return repository.transactPayrollRates(
    async (tx) => {
      const { canEdit } = await authorize(tx, actor, false)
      const window = await editableWindow(tx)
      const events = await repository.listEvents(tx)
      const timeline = activeChanges(events)
      const current = resolveRateRulesForMonth(timeline, window.currentMonth)
      const currentChange = timeline.find(
        (point) => point.version === current.version,
      )
      return {
        currentMonth: window.currentMonth,
        current: {
          rules: current.rules,
          version: current.version,
          effectiveMonth: currentChange?.effectiveMonth ?? null,
          // A change that started this month can still be withdrawn until the month's first payment.
          cancellable:
            currentChange?.effectiveMonth === window.currentMonth &&
            window.earliestMonth === window.currentMonth,
        },
        // Only the change that wins its month is in force; superseded ones stay visible in history.
        scheduled: timeline
          .filter(
            (point) =>
              point.effectiveMonth > window.currentMonth &&
              resolveRateRulesForMonth(timeline, point.effectiveMonth)
                .version === point.version,
          )
          .sort(
            (a, b) =>
              a.effectiveMonth.localeCompare(b.effectiveMonth) ||
              a.version - b.version,
          )
          .map((point) => ({
            ...point,
            cancellable: point.effectiveMonth >= window.earliestMonth,
          })),
        earliestMonth: window.earliestMonth,
        latestVersion: events.at(-1)?.version ?? 0,
        canEdit,
        hourlyEmployeeCount: await countCurrentHourly(tx, window.today),
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}

export async function readPayrollRatesHistory(
  actor: Actor | null,
  input: unknown,
): Promise<PayrollRatesHistory> {
  const { page } = payrollRatesHistorySchema.parse(input)
  return repository.transactPayrollRates(
    async (tx) => {
      await authorize(tx, actor, false)
      const { timezone } = await getCompanyWorkday(new Date(), tx)
      const events = await repository.listEvents(tx)
      const cancelled = new Set(
        events.flatMap((event) =>
          event.cancelsVersion === null ? [] : [event.cancelsVersion],
        ),
      )
      const { rows, total } = await repository.listHistory(
        tx,
        page,
        historyPageSize,
      )
      return {
        entries: rows.map((row) => {
          // Compare against what applied to the same month just before this event was recorded.
          const earlier = activeChanges(
            events.filter((event) => event.version < row.version),
          )
          const month = row.effectiveMonth.slice(0, 7)
          return {
            version: row.version,
            kind: row.cancelsVersion === null ? 'change' : 'cancellation',
            effectiveMonth: month,
            rules: row.rules ? normalizeStoredRateRules(row.rules) : null,
            previousRules: resolveRateRulesForMonth(earlier, month).rules,
            cancelsVersion: row.cancelsVersion,
            cancelled: cancelled.has(row.version),
            reason: row.reason,
            actorName: row.actorName,
            createdAt: row.createdAt.toISOString(),
          }
        }),
        total,
        page,
        pageSize: historyPageSize,
        timezone,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}

async function assertCurrentVersion(
  tx: PayrollTransaction,
  expectedVersion: number,
) {
  if ((await repository.latestVersion(tx)) !== expectedVersion)
    throw new PayrollRatesError(
      'წესები სხვა მომხმარებელმა შეცვალა. განაახლეთ გვერდი და გადაამოწმეთ ცვლილებები.',
    )
}

export async function savePayrollRates(actor: Actor | null, input: unknown) {
  const data = savePayrollRatesSchema.parse(input)
  return repository.transactPayrollRates(async (tx) => {
    await repository.lockRates(tx)
    const { actorId } = await authorize(tx, actor, true)
    await assertCurrentVersion(tx, data.expectedVersion)
    const window = await editableWindow(tx)
    // Paid months keep the rules they were paid under; changes start no earlier than the first unpaid month.
    if (data.effectiveMonth < window.earliestMonth)
      throw new PayrollRatesError(
        window.earliestMonth === window.currentMonth
          ? 'ცვლილება წარსული თვიდან ვერ დაიწყება.'
          : 'მიმდინარე თვის ხელფასი უკვე გაიცა. ცვლილება შემდეგი თვიდან დაიწყება.',
      )
    const timeline = activeChanges(await repository.listEvents(tx))
    const applicable = resolveRateRulesForMonth(timeline, data.effectiveMonth)
    if (rateRulesEqual(applicable.rules, data.rules))
      throw new PayrollRatesError(
        'არჩეული თვისთვის ეს წესები უკვე მოქმედებს. შეცვალეთ მინიმუმ ერთი მნიშვნელობა.',
      )
    return repository.insertEvent(tx, {
      version: data.expectedVersion + 1,
      effectiveMonth: `${data.effectiveMonth}-01`,
      rules: data.rules,
      actorId,
      reason: data.reason || DEFAULT_CHANGE_NOTE,
    })
  })
}

export async function cancelPayrollRates(actor: Actor | null, input: unknown) {
  const data = cancelPayrollRatesSchema.parse(input)
  return repository.transactPayrollRates(async (tx) => {
    await repository.lockRates(tx)
    const { actorId } = await authorize(tx, actor, true)
    await assertCurrentVersion(tx, data.expectedVersion)
    const target = activeChanges(await repository.listEvents(tx)).find(
      (point) => point.version === data.version,
    )
    if (!target)
      throw new PayrollRatesError('ცვლილება ვერ მოიძებნა ან უკვე გაუქმებულია.')
    const window = await editableWindow(tx)
    if (target.effectiveMonth < window.earliestMonth)
      throw new PayrollRatesError(
        'ცვლილება უკვე მოქმედებს გაცემულ ხელფასზე და ვეღარ გაუქმდება.',
      )
    return repository.insertEvent(tx, {
      version: data.expectedVersion + 1,
      effectiveMonth: `${target.effectiveMonth}-01`,
      cancelsVersion: target.version,
      actorId,
      reason: data.reason || DEFAULT_CANCEL_NOTE,
    })
  })
}

/** The signed-in employee's view: rules for the current month and the next scheduled change, nothing administrative. */
export async function readOwnPayrollRates(
  actor: Actor | null,
): Promise<OwnPayrollRates> {
  if (!actor) throw new AuthorizationError()
  return repository.transactPayrollRates(
    async (tx) => {
      const workday = await getCompanyWorkday(new Date(), tx)
      const currentMonth = workday.date.slice(0, 7)
      const timeline = activeChanges(await repository.listEvents(tx))
      const upcoming = timeline
        .filter((point) => point.effectiveMonth > currentMonth)
        .sort(
          (a, b) =>
            a.effectiveMonth.localeCompare(b.effectiveMonth) ||
            b.version - a.version,
        )
        .at(0)
      return {
        currentMonth,
        current: resolveRateRulesForMonth(timeline, currentMonth).rules,
        upcoming: upcoming
          ? {
              effectiveMonth: upcoming.effectiveMonth,
              rules: resolveRateRulesForMonth(timeline, upcoming.effectiveMonth)
                .rules,
            }
          : null,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}
