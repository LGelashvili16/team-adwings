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
import { readGpsTravelLegsForPayrollBatch } from '#/features/gps/server/gps-travel.service.server'
import { readBusinessTripsForPayrollBatch } from '#/features/business-trips/server/business-trips-payroll.server'
import {
  getCompanyWorkday,
  getHistoricalEmployeesSchedule,
} from '#/features/scheduling/server/scheduling.service.server'
import { monthlyBounds } from '../monthly.rules'
import { evaluateAttendancePayrollMonth } from '../attendance-payroll/evaluate-month.rules'
import {
  resolveRestDayPolicy,
  resolveSalaryTermOnDate,
} from '../attendance-payroll/effective-terms.rules'
import {
  attendancePayrollDetailSchema,
  saveAttendancePayrollBulkDecisionSchema,
  saveAttendancePayrollDecisionSchema,
} from '../attendance-payroll.schemas'
import { bulkDecisionAction } from '../attendance-payroll/decision-actions.rules'
import { resolveRatesForMonth } from '../rates/server/payroll-rates.timeline.server'
import { currentAccount } from './payroll-settings.repository.server'
import * as salaries from './salary.repository.server'
import * as monthlyRepository from './monthly.repository.server'
import {
  addConvertedExtraLine,
  MonthlyPayrollError,
} from './monthly.service.server'
import {
  fixedExtraActions,
  isFixedExtraItemKind,
} from '../attendance-payroll/held-fixed-items.rules'
import { isGpsItemKind } from '../attendance-payroll/gps-counted.rules'
import * as policyRepository from './rest-day-policy.repository.server'
import * as repository from './attendance-payroll.repository.server'
import type { PayrollTransaction } from './payroll-settings.repository.server'
import type { Actor } from '#/lib/authorization/actor'
import type { Permission } from '#/lib/authorization/permissions'
import type {
  AttendancePayrollDecisionRecord,
  AttendancePayrollEmployeeDetail,
  AttendancePayrollItem,
  EmployeeAttendancePayrollEvaluation,
} from '../attendance-payroll.types'
import type { GpsJobVisitPayrollInput } from '../attendance-payroll/evaluation.types'
import type { PayrollAttendanceDecisionAction } from '#/db/schema/payroll/payroll-attendance.schema'

export class AttendancePayrollError extends Error {}

// The reviewer's reason is optional; the audit row still needs a note (5-500 characters in the
// database), so an empty reason records the default for the chosen action.
const DEFAULT_DECISION_NOTES: Record<PayrollAttendanceDecisionAction, string> =
  {
    approved: 'გამოთვლა დადასტურდა.',
    overridden: 'თანხა ან საათები შესწორდა.',
    voided: 'ჩანაწერი გაუქმდა.',
    resolved: 'ჩანაწერი განხილულია.',
    converted: 'ავტომატური დამატება ბონუსად ან პრემიად დაემატა.',
  }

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
  const allowed: Permission[] = write
    ? ['payroll.attendance.review', 'payroll.gps.review']
    : ['payroll.attendance.review', 'payroll.gps.review', 'payroll.read.all']
  if (!hasAnyPermission(current, allowed)) throw new AuthorizationError()
  return current
}

/** Optional hook populated once GPS job visits are enabled (Phase 4). */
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
  const gpsVisitsByEmployee = new Map<string, GpsJobVisitPayrollInput[]>(
    await readGpsVisitsForPayrollBatch(tx, employeeIds, start, end),
  )
  const travelLegsByEmployee = await readGpsTravelLegsForPayrollBatch(
    tx,
    employeeIds,
    start,
    end,
    params.month,
  )
  const businessTripsByEmployee = await readBusinessTripsForPayrollBatch(
    tx,
    employeeIds,
    start,
    end,
  )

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
    const gpsTravelLegs = travelLegsByEmployee.get(person.employeeId) ?? []
    const businessTrips = businessTripsByEmployee.get(person.employeeId) ?? []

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
      // The repository leaves early leaves out; the narrowing keeps the type honest.
      approvedLeaves: approvedLeaves.flatMap((leave) =>
        leave.kind === 'early_leave'
          ? []
          : [
              {
                kind: leave.kind,
                startDate: leave.startDate,
                endDate: leave.endDate,
              },
            ],
      ),
      restDayPolicyTimeline: restDayTimeline,
      sessions,
      gpsVisits,
      gpsTravelLegs,
      businessTrips,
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
        employment:
          eligibility.status !== 'confirmed'
            ? 'unknown'
            : eligibility.periods.length
              ? 'confirmed'
              : 'not_employed',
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
        canReviewGps:
          currentActor.id !== target.userId &&
          hasPermission(currentActor, 'payroll.gps.review'),
        canEditSelf: currentActor.id === target.userId,
        history,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}

/**
 * Automatic fixed-salary extras are paid only by conversion into a manual line, or declined; other
 * items keep their actions and can never be converted.
 */
function assertActionFits(
  item: AttendancePayrollItem,
  action: PayrollAttendanceDecisionAction,
) {
  if (isFixedExtraItemKind(item.itemKind)) {
    const allowed: readonly PayrollAttendanceDecisionAction[] =
      fixedExtraActions(item)
    if (!allowed.includes(action))
      throw new AttendancePayrollError(
        item.decision?.action === 'converted'
          ? 'ეს ჩანაწერი უკვე დაემატა ბონუსად. მონიშნეთ გადაწყვეტილად ან თანხა შეცვალეთ ბონუსების გვერდზე.'
          : 'ავტომატური თანხა ხელფასში აღარ ითვლება. დაამატეთ ბონუსად ან პრემიად, ან უარყავით.',
      )
    return
  }
  if (action === 'converted')
    throw new AttendancePayrollError(
      'ბონუსად დამატება მხოლოდ ფიქსირებული ხელფასის ავტომატურ დამატებაზეა შესაძლებელი.',
    )
}

/**
 * Checks one requested decision against the month as it is now, for single and bulk decisions:
 * the item still exists with the source the reviewer saw, the actor holds the item's review grant,
 * the action fits the item, nobody decided it meanwhile and its payment stage is not paid yet.
 */
async function checkDecisionItem(
  tx: PayrollTransaction,
  {
    actor,
    employeeId,
    month,
    items,
    paidStages,
    request,
    action,
  }: {
    actor: Parameters<typeof assertPermission>[0]
    employeeId: string
    month: string
    items: readonly AttendancePayrollItem[]
    // Stages that already have a recorded payment for this employee and month.
    paidStages: ReadonlySet<string>
    request: {
      itemKey: string
      itemKind: string
      sourceHash: string
      expectedVersion: number
    }
    action: PayrollAttendanceDecisionAction
  },
) {
  const item = items.find(
    (entry) =>
      entry.itemKey === request.itemKey && entry.itemKind === request.itemKind,
  )
  if (!item)
    throw new AttendancePayrollError(
      'გამოთვლილი ჩანაწერი აღარ არსებობს. განაახლეთ გვერდი.',
    )
  // GPS approval moves money into salary, so it has its own grant.
  assertPermission(
    actor,
    isGpsItemKind(item.itemKind)
      ? 'payroll.gps.review'
      : 'payroll.attendance.review',
  )
  if (item.sourceHash !== request.sourceHash)
    throw new AttendancePayrollError(
      'წყარო მონაცემები შეიცვალა. განაახლეთ და ხელახლა გადაამოწმეთ ჩანაწერი.',
    )
  assertActionFits(item, action)
  const latestVersion = await repository.latestDecisionVersion(
    tx,
    employeeId,
    month,
    request.itemKey,
  )
  if (latestVersion !== request.expectedVersion)
    throw new AttendancePayrollError(
      'ეს ჩანაწერი უკვე გადაამოწმა სხვა მომხმარებელმა. განაახლეთ გვერდი.',
    )
  // Protect already-published payment stages from silent retroactive overrides. Approved GPS
  // moves money into salary, so a paid stage locks GPS items too.
  if (paidStages.has(item.stage))
    throw new AttendancePayrollError(
      'ამ ეტაპის თანხა უკვე გაცემულია და ვერ შეიცვლება. გაცემის შემდეგ კორექტირება უნდა აისახოს მომდევნო ეტაპზე.',
    )
  return { item, latestVersion }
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
    // A conversion also writes the month's manual lines. Taking the month lock before the employee
    // lock keeps the same order as the adjustments page, so the two cannot deadlock.
    if (data.action === 'converted')
      await monthlyRepository.lockMonth(tx, data.month)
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
    const payments = await monthlyRepository.employeePayments(
      tx,
      target.id,
      data.month,
    )
    const { item, latestVersion } = await checkDecisionItem(tx, {
      actor: currentActor,
      employeeId: target.id,
      month: data.month,
      items: evaluation.items,
      paidStages: new Set(payments.map((payment) => payment.stage)),
      request: data,
      action: data.action,
    })

    if (data.action === 'converted') {
      if (
        await repository.hasConversion(tx, target.id, data.month, data.itemKey)
      )
        throw new AttendancePayrollError(
          'ეს ჩანაწერი უკვე დაემატა ბონუსად. თანხა შეცვალეთ ბონუსების, პრემიებისა და ჯარიმების გვერდზე.',
        )
      try {
        await addConvertedExtraLine(tx, currentActor, {
          userId: data.userId,
          month: data.month,
          line: {
            kind: data.lineKind ?? 'bonus',
            date: item.date,
            amountMinor: data.overrideAmountMinor ?? 0,
            reason: data.note ?? '',
          },
        })
      } catch (error) {
        if (error instanceof MonthlyPayrollError)
          throw new AttendancePayrollError(error.message)
        throw error
      }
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
        data.action === 'overridden' || data.action === 'converted'
          ? (data.overrideAmountMinor ?? null)
          : null,
      note: data.note ?? '',
      reason: data.reason || DEFAULT_DECISION_NOTES[data.action],
      actorId: currentActor.id,
      requestId: data.requestId,
      commandHash,
    })
    return { version: nextVersion }
  })
}

/**
 * Records one reviewer choice on several waiting items of one employee and month, for example
 * confirming every day whose session closed automatically. The whole batch is one transaction:
 * each item passes the same checks as a single decision and gets its own audit row with the
 * shared reason, and if any item fails, nothing is saved.
 */
export async function saveAttendancePayrollBulkDecision(
  actor: Actor | null,
  input: unknown,
) {
  const data = saveAttendancePayrollBulkDecisionSchema.parse(input)
  const commandHashFor = (itemKey: string) =>
    fingerprint({
      operation: 'attendance-bulk-decision',
      month: data.month,
      userId: data.userId,
      choice: data.choice,
      reason: data.reason,
      item: data.items.find((item) => item.itemKey === itemKey),
    })
  return repository.transactAttendancePayroll(async (tx) => {
    const currentActor = await authorize(tx, actor, true)
    if (currentActor.id === data.userId)
      throw new AttendancePayrollError(
        'საკუთარი გამოთვლების გადამოწმება ან შეცვლა დაუშვებელია.',
      )
    // Locks are taken in a fixed order so two overlapping retries cannot deadlock.
    const requestIds = data.items.map((item) => item.requestId).sort()
    for (const requestId of requestIds)
      await repository.lockDecisionCommand(tx, currentActor.id, requestId)

    // The batch commits as a whole, so either every request ID is new or this is a retry.
    const priors = await Promise.all(
      data.items.map(async (item) => ({
        item,
        prior: (
          await repository.decisionRetry(tx, currentActor.id, item.requestId)
        ).at(0),
      })),
    )
    if (priors.some(({ prior }) => prior)) {
      const sameCommand = priors.every(
        ({ item, prior }) =>
          prior && prior.commandHash === commandHashFor(item.itemKey),
      )
      if (!sameCommand)
        throw new AttendancePayrollError(
          'ეს მოთხოვნა უკვე გამოყენებულია სხვა მონაცემებით. განაახლეთ გვერდი.',
        )
      return { decided: data.items.length }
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
    const payments = await monthlyRepository.employeePayments(
      tx,
      target.id,
      data.month,
    )
    const paidStages = new Set(payments.map((payment) => payment.stage))

    for (const request of data.items) {
      const current = evaluation.items.find(
        (entry) =>
          entry.itemKey === request.itemKey &&
          entry.itemKind === request.itemKind,
      )
      if (!current)
        throw new AttendancePayrollError(
          'გამოთვლილი ჩანაწერი აღარ არსებობს. განაახლეთ გვერდი.',
        )
      // The action comes from the item as it is now, never from the client: a bulk choice can
      // only approve, resolve or void, and only items still waiting for a decision.
      const action = bulkDecisionAction(current, data.choice)
      if (!action)
        throw new AttendancePayrollError(
          'ერთ-ერთ ჩანაწერს ცალკე გადაწყვეტილება სჭირდება. განაახლეთ გვერდი.',
        )
      const { item, latestVersion } = await checkDecisionItem(tx, {
        actor: currentActor,
        employeeId: target.id,
        month: data.month,
        items: evaluation.items,
        paidStages,
        request,
        action,
      })
      await repository.insertAttendancePayrollDecision(tx, {
        employeeId: target.id,
        month: `${data.month}-01`,
        itemKey: request.itemKey,
        itemKind: request.itemKind,
        version: latestVersion + 1,
        action,
        sourceHash: request.sourceHash,
        calculatedSeconds: item.calculatedSeconds,
        overrideSeconds: null,
        calculatedAmountMinor: item.calculatedAmountMinor,
        overrideAmountMinor: null,
        note: item.note,
        reason: data.reason,
        actorId: currentActor.id,
        requestId: request.requestId,
        commandHash: commandHashFor(request.itemKey),
      })
    }
    return { decided: data.items.length }
  })
}
