import '@tanstack/react-start/server-only'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { assertPermission } from '#/lib/authorization/access'
import {
  currentAuthorization,
  hasAnyPermission,
  hasPermission,
} from '#/lib/authorization/permissions'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import { sliceAttendancePayrollSummary } from '../attendance-payroll.calendar'
import {
  livePayrollExportSchema,
  livePayrollRequestSchema,
  myLivePayrollRequestSchema,
} from '../live-payroll.schemas'
import type { LivePayrollRequest } from '../live-payroll.schemas'
import {
  adjustmentsInPeriod,
  isLivePayrollFinal,
  livePayrollAmounts,
  livePayrollNeedsAttention,
  ownPayrollView,
} from '../live-payroll.rules'
import { resolveRatesForMonth } from '../rates/server/payroll-rates.timeline.server'
import { currentAccount } from './payroll-settings.repository.server'
import {
  AttendancePayrollError,
  evaluateEmployeeAttendancePayroll,
  evaluateEmployeesAttendancePayroll,
} from './attendance-payroll.service.server'
import * as attendanceRepository from './attendance-payroll.repository.server'
import * as monthlyRepository from './monthly.repository.server'
import type { Actor } from '#/lib/authorization/actor'
import type { PayrollTransaction } from './payroll-settings.repository.server'
import type {
  LivePayrollDirectory,
  LivePayrollRow,
  MyLivePayroll,
} from '../live-payroll.types'

/**
 * Payroll readers and attendance reviewers both use the salary table. Permissions come from the
 * stored account, not the session snapshot, so a revoked grant stops access immediately.
 */
async function authorize(tx: PayrollTransaction, actor: Actor | null) {
  if (!actor) throw new AuthorizationError()
  const { account, person } = await currentAccount(tx, actor.id)
  if (!account || account.state !== 'active' || person?.status === 'inactive')
    throw new AuthorizationError()
  const current = { ...actor, ...currentAuthorization(account) }
  assertPermission(current, 'manage.access')
  if (
    !hasAnyPermission(current, [
      'payroll.read.all',
      'payroll.attendance.review',
      'payroll.gps.review',
    ])
  )
    throw new AuthorizationError()
  return current
}

type LivePayrollSlice = Omit<
  LivePayrollDirectory,
  'records' | 'total' | 'pageSize'
> & {
  /** Every matching row in name order, before paging. */
  rows: LivePayrollRow[]
}

/**
 * Live salaries for one month or half: attendance-based pay from the month evaluator plus the
 * dated manual bonuses, premiums and fines, recalculated on every read. Nothing is stored, so a
 * late attendance correction or an approved proposal shows up on the next refresh. The table and
 * the Excel and PDF exports share this, so a file always matches the screen.
 */
async function readLivePayrollRows(
  tx: PayrollTransaction,
  currentActor: Actor,
  data: Omit<LivePayrollRequest, 'page'>,
): Promise<LivePayrollSlice> {
  const workday = await getCompanyWorkday(new Date(), tx)
  const currentMonth = workday.date.slice(0, 7)
  const month = data.month ?? currentMonth
  const people = await attendanceRepository.listReviewEmployees(tx, data.q)
  const { rules: rates } = await resolveRatesForMonth(tx, month)
  const evaluated = await evaluateEmployeesAttendancePayroll(tx, {
    employees: people.map((person) => ({
      employeeId: person.employeeId,
      userId: person.userId,
      employeeName: person.fullName,
    })),
    month,
    today: workday.date,
    timezone: workday.timezone,
  })
  // Manual lines are payroll data; attendance-only reviewers never receive them.
  const canReadPayroll = hasPermission(currentActor, 'payroll.read.all')
  const linesByEmployee = canReadPayroll
    ? await monthlyRepository.monthAdjustmentLines(
        tx,
        month,
        people.map((person) => person.employeeId),
      )
    : new Map()

  const rows: LivePayrollRow[] = []
  for (const person of people) {
    const result = evaluated.get(person.employeeId)
    if (!result) continue
    const { evaluation } = result
    const lines = linesByEmployee.get(person.employeeId) ?? []
    // Former employees stay out of the month unless it still holds their lines.
    if (evaluation.employment === 'not_employed' && !lines.length) continue
    const sliced = sliceAttendancePayrollSummary(
      {
        month,
        salaryKind: evaluation.salary?.kind ?? null,
        hasMixedSalaryKinds: evaluation.hasMixedSalaryKinds,
        fixedProrationComplete: evaluation.fixedProrationComplete,
        proratedFixedMinor: evaluation.proratedFixedMinor,
        firstHalfProratedFixedMinor: evaluation.firstHalfProratedFixedMinor,
        fixedBase: evaluation.fixedBase,
        breakdown: evaluation.breakdown,
        dailySummaries: evaluation.dailySummaries,
        gpsVisits: evaluation.gpsVisits,
        items: evaluation.items,
      },
      data.period,
    )
    const adjustments = adjustmentsInPeriod(lines, month, data.period)
    const employment =
      evaluation.employment === 'unknown' ? 'unknown' : 'confirmed'
    rows.push({
      userId: evaluation.userId,
      employeeName: evaluation.employeeName,
      salaryKind: sliced.salaryKind,
      hasMixedSalaryKinds: sliced.hasMixedSalaryKinds,
      proratedFixedMinor: evaluation.proratedFixedMinor,
      autoRestDayBonusEnabled: evaluation.autoRestDayBonusEnabled,
      restDayClockInAllowed: evaluation.restDayClockInAllowed,
      hourlyCalculatedMinor: sliced.hourlyCalculatedMinor,
      hourlyPayableSeconds: sliced.hourlyPayableSeconds,
      breakdown: sliced.breakdown,
      gpsVisits: sliced.gpsVisits,
      needsReviewCount: sliced.needsReviewCount,
      totalItems: sliced.totalItems,
      employment,
      adjustments,
      ...livePayrollAmounts({
        breakdown: sliced.breakdown,
        adjustments,
      }),
      needsAttention: livePayrollNeedsAttention({
        needsReviewCount: sliced.needsReviewCount,
        breakdown: sliced.breakdown,
        salaryKind: sliced.salaryKind,
        employment,
        undatedCount: adjustments.undatedCount,
      }),
    })
  }

  return {
    month,
    period: data.period,
    inProgress: month >= currentMonth,
    // People arrive ordered by name; the filter keeps that order.
    rows: data.onlyFlagged ? rows.filter((row) => row.needsAttention) : rows,
    canReview: hasPermission(currentActor, 'payroll.attendance.review'),
    canReadPayroll,
    rates,
  }
}

/** One page of the live salaries table. */
export async function readLivePayroll(
  actor: Actor | null,
  input: unknown,
): Promise<LivePayrollDirectory> {
  const data = livePayrollRequestSchema.parse(input)
  return attendanceRepository.transactAttendancePayroll(
    async (tx) => {
      const currentActor = await authorize(tx, actor)
      const { rows, ...slice } = await readLivePayrollRows(
        tx,
        currentActor,
        data,
      )
      const start = (data.page - 1) * attendanceRepository.reviewPageSize
      return {
        ...slice,
        records: rows.slice(start, start + attendanceRepository.reviewPageSize),
        total: rows.length,
        pageSize: attendanceRepository.reviewPageSize,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}

/** Company-local date the export was made on, for the file header. */
export type LivePayrollExport = Omit<LivePayrollSlice, 'canReview'> & {
  exportedOn: string
}

/**
 * Every matching row for the Excel and PDF exports. Exports carry bonuses, premiums and fines,
 * so they need `payroll.read.all`; attendance-only reviewers can see the table but not export it.
 * The row count is bounded by the company's employees, so the whole slice is built in memory.
 */
export async function readLivePayrollExport(
  actor: Actor | null,
  input: unknown,
): Promise<LivePayrollExport> {
  const data = livePayrollExportSchema.parse(input)
  return attendanceRepository.transactAttendancePayroll(
    async (tx) => {
      const currentActor = await authorize(tx, actor)
      assertPermission(currentActor, 'payroll.read.all')
      const { canReview: _canReview, ...slice } = await readLivePayrollRows(
        tx,
        currentActor,
        data,
      )
      const workday = await getCompanyWorkday(new Date(), tx)
      return { ...slice, exportedOn: workday.date }
    },
    { isolationLevel: 'repeatable read' },
  )
}

/**
 * The signed-in employee's own live month. The subject is always the session's own employee
 * record, so no input can point the read at someone else. Review decisions and their reasons stay
 * with HR; the employee receives amounts, hours, dated manual lines and per-day sources only.
 */
export async function readMyLivePayroll(
  actor: Actor | null,
  input: unknown,
): Promise<MyLivePayroll> {
  const data = myLivePayrollRequestSchema.parse(input)
  return attendanceRepository.transactAttendancePayroll(
    async (tx) => {
      if (!actor) throw new AuthorizationError()
      const { account, person } = await currentAccount(tx, actor.id)
      if (
        !account ||
        account.state !== 'active' ||
        person?.status === 'inactive'
      )
        throw new AuthorizationError()
      const self = await attendanceRepository.ownEmployee(tx, actor.id)
      if (!self)
        throw new AttendancePayrollError('თანამშრომლის ჩანაწერი ვერ მოიძებნა.')
      const workday = await getCompanyWorkday(new Date(), tx)
      const currentMonth = workday.date.slice(0, 7)
      const month = data.month ?? currentMonth
      if (month > currentMonth)
        throw new AttendancePayrollError(
          'მომავალი თვის ხელფასი ჯერ არ ითვლება.',
        )
      const { rules: rates } = await resolveRatesForMonth(tx, month)
      const { evaluation } = await evaluateEmployeeAttendancePayroll(tx, {
        employeeId: self.employeeId,
        userId: self.userId,
        employeeName: self.fullName,
        month,
        today: workday.date,
        timezone: workday.timezone,
      })
      const allLines =
        (
          await monthlyRepository.monthAdjustmentLines(tx, month, [
            self.employeeId,
          ])
        ).get(self.employeeId) ?? []
      const sliced = sliceAttendancePayrollSummary(
        {
          month,
          salaryKind: evaluation.salary?.kind ?? null,
          hasMixedSalaryKinds: evaluation.hasMixedSalaryKinds,
          fixedProrationComplete: evaluation.fixedProrationComplete,
          proratedFixedMinor: evaluation.proratedFixedMinor,
          firstHalfProratedFixedMinor: evaluation.firstHalfProratedFixedMinor,
          fixedBase: evaluation.fixedBase,
          breakdown: evaluation.breakdown,
          dailySummaries: evaluation.dailySummaries,
          gpsVisits: evaluation.gpsVisits,
          items: evaluation.items,
        },
        data.period,
      )
      // Automatic fixed-salary extras stay with HR; the employee sees their hours only.
      const own = ownPayrollView({
        items: sliced.items,
        days: sliced.days,
        salaryKind: sliced.salaryKind,
      })
      const adjustments = adjustmentsInPeriod(allLines, month, data.period)
      // The same figures as HR's live row, so both sides always show one total.
      const amounts = livePayrollAmounts({
        breakdown: sliced.breakdown,
        adjustments,
      })
      const inProgress = month >= currentMonth
      const employment = evaluation.employment
      return {
        month,
        period: data.period,
        today: workday.date,
        inProgress,
        final: isLivePayrollFinal({
          inProgress,
          needsReviewCount: own.needsReviewCount,
          salaryMinor: amounts.salaryMinor,
          employment,
          undatedCount: adjustments.undatedCount,
        }),
        salaryKind: sliced.salaryKind,
        hasMixedSalaryKinds: sliced.hasMixedSalaryKinds,
        employment,
        autoRestDayBonusEnabled: evaluation.autoRestDayBonusEnabled,
        salaryMinor: amounts.salaryMinor,
        totalMinor: amounts.totalMinor,
        extraWorkedSeconds: own.extraWorkedSeconds,
        travelSeconds: own.travelSeconds,
        adjustments,
        hourlyPayableSeconds: sliced.hourlyPayableSeconds,
        workedSeconds: sliced.days.reduce(
          (sum, day) => sum + day.totalWorkedSeconds,
          0,
        ),
        // Employees see approved GPS pay, which is part of their salary. Waiting GPS items and
        // visit details (job locations) stay with managers.
        breakdown: {
          ...sliced.breakdown,
          pendingGpsSeconds: 0,
          pendingGpsAmountMinor: 0,
          gpsWaitingCount: 0,
        },
        needsReviewCount: own.needsReviewCount,
        unpaidLeaveDays: evaluation.fixedBase?.unpaidLeaveDays ?? 0,
        days: own.days
          .filter(
            (day) =>
              day.totalWorkedSeconds > 0 ||
              day.earnedMinor > 0 ||
              day.needsReviewCount > 0,
          )
          .map(({ gpsVisits: _visits, ...day }) => ({
            ...day,
            pendingGpsSeconds: 0,
            pendingGpsAmountMinor: 0,
            gpsWaitingCount: 0,
            hasGps: day.gpsSeconds > 0,
          })),
        rates,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}
