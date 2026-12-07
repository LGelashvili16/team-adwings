import '@tanstack/react-start/server-only'
import { createHash } from 'node:crypto'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { assertPermission } from '#/lib/authorization/access'
import {
  currentAuthorization,
  hasAnyPermission,
  hasPermission,
} from '#/lib/authorization/permissions'
import { readEmploymentEligibilityBatch } from '#/features/employees/server/employment.service.server'
import { readGpsVisitsForPayrollBatch } from '#/features/gps/server/gps-geofence-presence.service.server'
import {
  getCompanyWorkday,
  getHistoricalEmployeesSchedule,
} from '#/features/scheduling/server/scheduling.service.server'
import { monthlyBounds } from '../monthly.rules'
import {
  resolveReviewDateRange,
  sliceAttendancePayrollSummary,
} from '../attendance-payroll.calendar'
import { evaluateAttendancePayrollMonth } from '../attendance-payroll/evaluate-month.rules'
import {
  resolveRestDayPolicy,
  resolveSalaryTermOnDate,
} from '../attendance-payroll/effective-terms.rules'
import {
  attendancePayrollDetailSchema,
  attendancePayrollReviewSearchSchema,
  saveAttendancePayrollDecisionSchema,
} from '../attendance-payroll.schemas'
import { resolveRatesForMonth } from '../rates/server/payroll-rates.timeline.server'
import { currentAccount } from './payroll-settings.repository.server'
import * as salaries from './salary.repository.server'
import * as monthlyRepository from './monthly.repository.server'
import * as policyRepository from './rest-day-policy.repository.server'
import * as repository from './attendance-payroll.repository.server'
import type { PayrollTransaction } from './payroll-settings.repository.server'
import type { Actor } from '#/lib/authorization/actor'
import type {
  AttendancePayrollDecisionRecord,
  AttendancePayrollEmployeeDetail,
  AttendancePayrollReviewDirectory,
  EmployeeAttendancePayrollEvaluation,
} from '../attendance-payroll.types'
import type { GpsJobVisitPayrollInput } from '../attendance-payroll/evaluation.types'

export class AttendancePayrollError extends Error {}

function shiftDate(date: string, delta: number) {
  const dt = new Date(`${date}T12:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + delta)
  return dt.toISOString().slice(0, 10)
}

function fingerprint(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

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
  if (write) {
    assertPermission(current, 'payroll.attendance.review')
  } else if (
    !hasAnyPermission(current, [
      'payroll.attendance.review',
      'payroll.read.all',
    ])
  ) {
    throw new AuthorizationError()
  }
  return current
}

/** Optional hook populated once GPS job visits are enabled (Phase 4). */
export type GpsVisitsReader = (
  tx: PayrollTransaction,
  employeeId: string,
  startDate: string,
  endDate: string,
) => Promise<GpsJobVisitPayrollInput[]>

let registeredGpsVisitsReader: GpsVisitsReader | null = null
export function registerGpsVisitsPayrollReader(reader: GpsVisitsReader) {
  registeredGpsVisitsReader = reader
}

export type AttendancePayrollEvaluationResult = {
  evaluation: EmployeeAttendancePayrollEvaluation
  history: Record<string, AttendancePayrollDecisionRecord[]>
}

/** Batched evaluation shared by HR/admin review screens and monthly payroll calculations. Caller owns transaction and authorization. */
export async function evaluateEmployeesAttendancePayroll(
  tx: PayrollTransaction,
  params: {
    employees: Array<{
      employeeId: string
      userId: string
      employeeName: string
    }>
    month: string
    today: string
    timezone: string
  },
): Promise<Map<string, AttendancePayrollEvaluationResult>> {
  const results = new Map<string, AttendancePayrollEvaluationResult>()
  if (!params.employees.length) return results

  const { start, end } = monthlyBounds(params.month)
  const prevDay = shiftDate(start, -1)
  const nextDay = shiftDate(end, 1)
  const employeeIds = params.employees.map((item) => item.employeeId)
  const userIds = params.employees.map((item) => item.userId)
  // Each earning month is priced with the rate version that applies to it, not the newest one.
  const { rules: rates } = await resolveRatesForMonth(tx, params.month)

  // Execute batched reads sequentially on tx so a single pg.Client never receives overlapping queries.
  const eligibilityByEmployee = await readEmploymentEligibilityBatch(tx, {
    employeeIds,
    startDate: start,
    endDate: end,
  })
  const salaryRowsByEmployee = await monthlyRepository.salarySourcesBatch(
    tx,
    employeeIds,
    start,
    end,
  )
  const scheduleDaysByEmployee = await getHistoricalEmployeesSchedule(tx, {
    employeeIds,
    startDate: start,
    endDate: end,
  })
  const approvedLeavesByUser = await repository.readApprovedLeavesInMonthBatch(
    tx,
    userIds,
    start,
    end,
  )
  const restDayTimelineByEmployee =
    await policyRepository.readEmployeesRestDayPolicyTimeline(
      tx,
      employeeIds,
      end,
    )
  const sessionsByEmployee = await repository.readMonthAttendanceSessionsBatch(
    tx,
    employeeIds,
    prevDay,
    nextDay,
  )
  const decisionRowsByEmployee = await repository.readEmployeesMonthDecisions(
    tx,
    employeeIds,
    params.month,
  )
  const gpsVisitsByEmployee = new Map<string, GpsJobVisitPayrollInput[]>()
  if (registeredGpsVisitsReader) {
    for (const employeeId of new Set(employeeIds)) {
      gpsVisitsByEmployee.set(
        employeeId,
        await registeredGpsVisitsReader(tx, employeeId, start, end),
      )
    }
  } else {
    const batchedVisits = await readGpsVisitsForPayrollBatch(
      tx,
      employeeIds,
      start,
      end,
    )
    for (const [employeeId, visits] of batchedVisits) {
      gpsVisitsByEmployee.set(employeeId, visits)
    }
  }

  const effectiveToday = params.today < end ? params.today : end

  for (const person of params.employees) {
    const eligibility = eligibilityByEmployee.get(person.employeeId) ?? {
      status: 'unknown' as const,
      revision: 0,
      periods: [],
    }
    const salaryRows = salaryRowsByEmployee.get(person.employeeId) ?? []
    const scheduleDays = scheduleDaysByEmployee.get(person.employeeId) ?? []
    const approvedLeaves = approvedLeavesByUser.get(person.userId) ?? []
    const restDayTimeline =
      restDayTimelineByEmployee.get(person.employeeId) ?? []
    const sessions = sessionsByEmployee.get(person.employeeId) ?? []
    const decisionRows = decisionRowsByEmployee.get(person.employeeId) ?? []
    const gpsVisits = gpsVisitsByEmployee.get(person.employeeId) ?? []

    const salaryTerms = salaryRows.map((row) => ({
      version: row.version,
      effectiveFrom: row.effectiveFrom,
      kind: row.kind,
      amountBasis: row.amountBasis,
      amountMinor: row.amountMinor,
      currency: row.currency,
    }))

    const latestDecisionByKey = new Map<
      string,
      AttendancePayrollDecisionRecord
    >()
    const history: Record<string, AttendancePayrollDecisionRecord[]> = {}
    for (const row of decisionRows) {
      const record: AttendancePayrollDecisionRecord = {
        version: row.version,
        action: row.action,
        sourceHash: row.sourceHash,
        calculatedSeconds: row.calculatedSeconds,
        overrideSeconds: row.overrideSeconds,
        calculatedAmountMinor: row.calculatedAmountMinor,
        overrideAmountMinor: row.overrideAmountMinor,
        note: row.note,
        reason: row.reason,
        actorName: row.actorName,
        recordedAt: row.createdAt.toISOString(),
      }
      if (!latestDecisionByKey.has(row.itemKey)) {
        latestDecisionByKey.set(row.itemKey, record)
      }
      const bucket = history[row.itemKey] ?? []
      bucket.push(record)
      history[row.itemKey] = bucket
    }

    const currentPolicy = resolveRestDayPolicy(restDayTimeline, effectiveToday)
    const latestSalary = resolveSalaryTermOnDate(salaryTerms, end)

    const computed = evaluateAttendancePayrollMonth({
      month: params.month,
      today: params.today,
      timezone: params.timezone,
      employmentPeriods: eligibility.periods,
      employmentConfirmed: eligibility.status === 'confirmed',
      salaryTerms,
      scheduleDays,
      approvedLeaves: approvedLeaves.map((leave) => ({
        kind: leave.kind,
        startDate: leave.startDate,
        endDate: leave.endDate,
      })),
      restDayPolicyTimeline: restDayTimeline,
      sessions,
      gpsVisits,
      decisionsByKey: latestDecisionByKey,
      rates,
    })

    results.set(person.employeeId, {
      evaluation: {
        userId: person.userId,
        employeeId: person.employeeId,
        employeeName: person.employeeName,
        month: params.month,
        timezone: params.timezone,
        salary: latestSalary,
        restDayClockInAllowed: currentPolicy.restDayClockInAllowed,
        autoRestDayBonusEnabled: currentPolicy.autoRestDayBonusEnabled,
        ...computed,
      },
      history,
    })
  }

  return results
}

/** Internal evaluation shared by HR/admin review screens and monthly payroll calculations. Caller owns transaction and authorization. */
export async function evaluateEmployeeAttendancePayroll(
  tx: PayrollTransaction,
  params: {
    employeeId: string
    userId: string
    employeeName: string
    month: string
    today: string
    timezone: string
  },
): Promise<AttendancePayrollEvaluationResult> {
  const results = await evaluateEmployeesAttendancePayroll(tx, {
    employees: [
      {
        employeeId: params.employeeId,
        userId: params.userId,
        employeeName: params.employeeName,
      },
    ],
    month: params.month,
    today: params.today,
    timezone: params.timezone,
  })
  return results.get(params.employeeId)!
}

export async function readAttendancePayrollReview(
  actor: Actor | null,
  input: unknown,
): Promise<AttendancePayrollReviewDirectory> {
  const data = attendancePayrollReviewSearchSchema.parse(input)
  return repository.transactAttendancePayroll(
    async (tx) => {
      const currentActor = await authorize(tx, actor, false)
      const workday = await getCompanyWorkday(new Date(), tx)
      const month = data.month ?? workday.date.slice(0, 7)
      const range = resolveReviewDateRange(month, data.period, data.week)
      const people = await repository.listReviewEmployees(tx, data.q)

      const { rules: rates } = await resolveRatesForMonth(tx, month)
      const evaluatedByEmployee = await evaluateEmployeesAttendancePayroll(tx, {
        employees: people.map((person) => ({
          employeeId: person.employeeId,
          userId: person.userId,
          employeeName: person.fullName,
        })),
        month,
        today: workday.date,
        timezone: workday.timezone,
      })
      const evaluated = people.map((person) => {
        const { evaluation } = evaluatedByEmployee.get(person.employeeId)!
        const salaryKind = evaluation.salary?.kind ?? null
        const sliced = sliceAttendancePayrollSummary(
          {
            month,
            salaryKind,
            hasMixedSalaryKinds: evaluation.hasMixedSalaryKinds,
            fixedProrationComplete: evaluation.fixedProrationComplete,
            proratedFixedMinor: evaluation.proratedFixedMinor,
            firstHalfProratedFixedMinor: evaluation.firstHalfProratedFixedMinor,
            breakdown: evaluation.breakdown,
            dailySummaries: evaluation.dailySummaries,
            gpsVisits: evaluation.gpsVisits,
            items: evaluation.items,
          },
          range.activePeriod,
          range.activeWeek?.weekNumber ?? null,
        )
        return {
          userId: evaluation.userId,
          employeeName: evaluation.employeeName,
          salaryKind: sliced.salaryKind,
          hasMixedSalaryKinds: sliced.hasMixedSalaryKinds,
          proratedFixedMinor: evaluation.proratedFixedMinor,
          autoRestDayBonusEnabled: evaluation.autoRestDayBonusEnabled,
          restDayClockInAllowed: evaluation.restDayClockInAllowed,
          autoBonusMinor: sliced.autoBonusMinor,
          hourlyCalculatedMinor: sliced.hourlyCalculatedMinor,
          hourlyPayableSeconds: sliced.hourlyPayableSeconds,
          breakdown: sliced.breakdown,
          ...(range.activeWeek ? { days: sliced.days } : {}),
          gpsVisits: sliced.gpsVisits,
          needsReviewCount: sliced.needsReviewCount,
          totalItems: sliced.totalItems,
        }
      })

      const filtered = data.onlyFlagged
        ? evaluated.filter((row) => row.needsReviewCount > 0)
        : evaluated

      // Put employees needing review first, then alphabetically.
      filtered.sort(
        (a, b) =>
          (b.needsReviewCount > 0 ? 1 : 0) - (a.needsReviewCount > 0 ? 1 : 0) ||
          b.needsReviewCount - a.needsReviewCount ||
          a.employeeName.localeCompare(b.employeeName, 'ka'),
      )

      const total = filtered.length
      const startIndex = (data.page - 1) * repository.reviewPageSize
      const records = filtered.slice(
        startIndex,
        startIndex + repository.reviewPageSize,
      )

      return {
        month,
        period: range.activePeriod,
        week: range.activeWeek?.weekNumber ?? null,
        records,
        total,
        pageSize: repository.reviewPageSize,
        canReview: hasPermission(currentActor, 'payroll.attendance.review'),
        rates,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}

export async function readEmployeeAttendancePayrollDetail(
  actor: Actor | null,
  input: unknown,
): Promise<AttendancePayrollEmployeeDetail> {
  const data = attendancePayrollDetailSchema.parse(input)
  return repository.transactAttendancePayroll(
    async (tx) => {
      const currentActor = await authorize(tx, actor, false)
      const target = await salaries.person(tx, data.userId)
      if (!target)
        throw new AttendancePayrollError('თანამშრომლის ჩანაწერი ვერ მოიძებნა.')
      const workday = await getCompanyWorkday(new Date(), tx)
      const { evaluation, history } = await evaluateEmployeeAttendancePayroll(
        tx,
        {
          employeeId: target.id,
          userId: target.userId,
          employeeName: target.name,
          month: data.month,
          today: workday.date,
          timezone: workday.timezone,
        },
      )
      return {
        ...evaluation,
        canReview:
          currentActor.id !== target.userId &&
          hasPermission(currentActor, 'payroll.attendance.review'),
        canEditSelf: currentActor.id === target.userId,
        history,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}

export async function saveAttendancePayrollDecision(
  actor: Actor | null,
  input: unknown,
) {
  const data = saveAttendancePayrollDecisionSchema.parse(input)
  const commandHash = fingerprint({ operation: 'attendance-decision', ...data })
  return repository.transactAttendancePayroll(async (tx) => {
    const currentActor = await authorize(tx, actor, true)
    if (currentActor.id === data.userId)
      throw new AttendancePayrollError(
        'საკუთარი გამოთვლების გადამოწმება ან შეცვლა დაუშვებელია.',
      )
    await repository.lockDecisionCommand(tx, currentActor.id, data.requestId)
    const prior = (
      await repository.decisionRetry(tx, currentActor.id, data.requestId)
    ).at(0)
    if (prior) {
      if (prior.commandHash !== commandHash)
        throw new AttendancePayrollError(
          'ეს მოთხოვნა უკვე გამოყენებულია სხვა მონაცემებით. განაახლეთ გვერდი.',
        )
      return { version: prior.version }
    }
    const target = await salaries.person(tx, data.userId, 'update')
    if (!target)
      throw new AttendancePayrollError('თანამშრომლის ჩანაწერი ვერ მოიძებნა.')
    const workday = await getCompanyWorkday(new Date(), tx)
    const { evaluation } = await evaluateEmployeeAttendancePayroll(tx, {
      employeeId: target.id,
      userId: target.userId,
      employeeName: target.name,
      month: data.month,
      today: workday.date,
      timezone: workday.timezone,
    })
    const item = evaluation.items.find(
      (entry) =>
        entry.itemKey === data.itemKey && entry.itemKind === data.itemKind,
    )
    if (!item)
      throw new AttendancePayrollError(
        'გამოთვლილი ჩანაწერი აღარ არსებობს. განაახლეთ გვერდი.',
      )
    if (item.sourceHash !== data.sourceHash)
      throw new AttendancePayrollError(
        'წყარო მონაცემები შეიცვალა. განაახლეთ და ხელახლა გადაამოწმეთ ჩანაწერი.',
      )
    const latestVersion = await repository.latestDecisionVersion(
      tx,
      target.id,
      data.month,
      data.itemKey,
    )
    if (latestVersion !== data.expectedVersion)
      throw new AttendancePayrollError(
        'ეს ჩანაწერი უკვე გადაამოწმა სხვა მომხმარებელმა. განაახლეთ გვერდი.',
      )
    // Protect already-published payment stages from silent retroactive overrides.
    const payments = await monthlyRepository.employeePayments(
      tx,
      target.id,
      data.month,
    )
    if (
      (item.stage === 'adjustments' &&
        payments.some((p) => p.stage === 'adjustments')) ||
      (item.stage === 'salary' && payments.some((p) => p.stage === 'salary'))
    ) {
      throw new AttendancePayrollError(
        'ამ ეტაპის თანხა უკვე გაცემულია და ვერ შეიცვლება. გაცემის შემდეგ კორექტირება უნდა აისახოს მომდევნო ეტაპზე.',
      )
    }

    const nextVersion = latestVersion + 1
    await repository.insertAttendancePayrollDecision(tx, {
      employeeId: target.id,
      month: `${data.month}-01`,
      itemKey: data.itemKey,
      itemKind: data.itemKind,
      version: nextVersion,
      action: data.action,
      sourceHash: data.sourceHash,
      calculatedSeconds: item.calculatedSeconds,
      overrideSeconds:
        data.action === 'overridden' ? (data.overrideSeconds ?? null) : null,
      calculatedAmountMinor: item.calculatedAmountMinor,
      overrideAmountMinor:
        data.action === 'overridden'
          ? (data.overrideAmountMinor ?? null)
          : null,
      note: data.note ?? '',
      reason: data.reason,
      actorId: currentActor.id,
      requestId: data.requestId,
      commandHash,
    })
    return { version: nextVersion }
  })
}
