import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import {
  isDateCoveredByApprovedLeave,
  isDateWithinEmployment,
  resolveRestDayPolicy,
  resolveSalaryTermOnDate,
  scheduledDurationSeconds,
} from './effective-terms.rules'
import { buildFixedEveningPremiumItems } from './fixed-evening-premium.rules'
import { keepAsSuggestion } from './held-fixed-items.rules'
import { splitIntervalByLocalBands } from './hourly-bands.rules'
import { closedSessionSeconds } from './intervals.rules'
import {
  isIncompleteSession,
  isUncountedForgottenSession,
  sessionFingerprint,
} from './month-context.rules'
import {
  calculateFixedRestDayBonusMinor,
  calculateHourlySegmentMinor,
  calculateMonthlyHourlyRateMinor,
} from './pay-amounts.rules'
import { applyDecision, hashSource } from './review-decision.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from '../salary.types'
import type {
  AttendancePayrollFlag,
  AttendancePayrollItem,
} from '../attendance-payroll.types'
import type { AttendanceSessionInput } from './evaluation.types'
import type { MonthContext } from './month-context.rules'

/**
 * Time over the scheduled shift a fixed-salary day needs before an overtime item is proposed;
 * the same tolerance attendance uses for its outside-schedule check.
 */
export const FIXED_OVERTIME_THRESHOLD_SECONDS = 15 * 60

/**
 * Fixed monthly salary items: review flags for missed or incomplete scheduled days (never an
 * automatic deduction) and for approved unpaid days the employee worked, rest-day bonuses where the employee's switch is on, overtime on
 * scheduled days, and the evening and night premium. Bonuses, overtime and the premium are
 * proposals: they count, and the employee sees them, only once HR or an administrator approves
 * or adjusts them.
 */
export function buildFixedSalaryItems(
  ctx: MonthContext,
): AttendancePayrollItem[] {
  const { input } = ctx
  if (!ctx.hasFixed || !input.employmentConfirmed) return []

  const fixedTermsInMonth = input.scheduleDays
    .filter((day) => isDateWithinEmployment(input.employmentPeriods, day.date))
    .map((day) => resolveSalaryTermOnDate(input.salaryTerms, day.date))
    .filter((term): term is SalaryTerm => term?.kind === 'monthly')
  const scheduledDays = input.scheduleDays.filter(
    (day) => day.kind === 'scheduled',
  )
  const divisors: FixedBonusDivisors = {
    singleFixedRate:
      fixedTermsInMonth.length > 0 &&
      fixedTermsInMonth.every(
        (term) => term.amountMinor === fixedTermsInMonth[0].amountMinor,
      ),
    scheduledMonthSeconds: scheduledDays.reduce(
      (sum, day) => sum + scheduledDurationSeconds(day),
      0,
    ),
    allShiftLengthsKnown: scheduledDays.every(
      (day) => scheduledDurationSeconds(day) > 0,
    ),
    timeByLocalDate:
      ctx.rates.fixedRestDayBasis === 'hour'
        ? closedTimeByLocalDate(ctx)
        : new Map(),
  }

  const items: AttendancePayrollItem[] = []
  const startCheck = salaryStartCheckItem(ctx)
  if (startCheck) items.push(startCheck)
  for (const day of input.scheduleDays) {
    if (!isDateWithinEmployment(input.employmentPeriods, day.date)) continue
    // A business trip pays the day itself: no missing-day check, rest-day bonus or overtime.
    if (ctx.tripDates.has(day.date)) continue
    const termOnDay = resolveSalaryTermOnDate(input.salaryTerms, day.date)
    if (!termOnDay || termOnDay.kind !== 'monthly') continue

    const daySessions = ctx.validSessions.filter(
      (session) => session.workDate === day.date,
    )
    const item =
      day.kind === 'scheduled'
        ? scheduledDayItem(ctx, day, daySessions)
        : day.kind === 'day_off'
          ? restDayBonusItem(ctx, day, daySessions, termOnDay, divisors)
          : null
    if (item) items.push(item)
    const workedUnpaid = workedUnpaidDayItem(ctx, day, daySessions)
    if (workedUnpaid) items.push(workedUnpaid)
    if (day.kind === 'scheduled') {
      const overtime = fixedOvertimeItem(
        ctx,
        day,
        daySessions,
        termOnDay,
        divisors,
      )
      if (overtime) items.push(overtime)
    }
  }
  items.push(...buildFixedEveningPremiumItems(ctx, divisors))
  return items
}

/** Month-wide facts that turn a monthly salary into a daily or hourly rate. */
export type FixedBonusDivisors = {
  /** Every fixed day of the month uses the same salary, so one divisor is fair. */
  singleFixedRate: boolean
  /** Planned shift seconds of all scheduled working days in the month. */
  scheduledMonthSeconds: number
  /** False when a scheduled day has no usable hours, which would understate the month. */
  allShiftLengthsKnown: boolean
  /** Closed attendance per local calendar date; filled only for per-hour rest-day pricing. */
  timeByLocalDate: ReadonlyMap<string, LocalDateTime>
}

type LocalDateTime = { seconds: number; sessions: AttendanceSessionInput[] }

/**
 * A first fixed agreement that starts after the employee was already employed that month leaves
 * the earlier working days without any salary, so the month is prorated from the agreement start.
 * That is often only a late data entry, so HR checks it: move the agreement's start date back if
 * the employee earned this salary from the 1st, or mark it resolved if the late start is real.
 */
function salaryStartCheckItem(ctx: MonthContext): AttendancePayrollItem | null {
  const first = ctx.resolvedDailyTerms.find(
    ({ term }) => term.kind === 'monthly',
  )
  if (!first) return null
  const uncoveredDates = ctx.input.scheduleDays
    .filter(
      (day) =>
        day.kind === 'scheduled' &&
        day.date < first.day.date &&
        isDateWithinEmployment(ctx.input.employmentPeriods, day.date) &&
        resolveSalaryTermOnDate(ctx.input.salaryTerms, day.date) === null,
    )
    .map((day) => day.date)
  if (uncoveredDates.length === 0) return null
  const itemKey = `salary_start_check:${first.day.date}`
  return applyDecision(
    {
      itemKey,
      itemKind: 'salary_start_check',
      date: first.day.date,
      title: `ხელფასის დაწყების თარიღი (${first.day.date})`,
      note: `ხელფასის შეთანხმება ${first.day.date}-დან მოქმედებს; ${uncoveredDates.length} სამუშაო დღე მანამდე ანაზღაურებას არ იღებს`,
      sourceHash: hashSource({
        kind: 'salary_start_check',
        start: first.day.date,
        version: first.term.version,
        uncoveredDates,
      }),
      calculatedSeconds: 0,
      calculatedAmountMinor: 0,
      flags: ['salary_starts_mid_month'],
      stage: 'salary',
      formula: {},
    },
    ctx.input.decisionsByKey.get(itemKey) ?? null,
  )
}

/**
 * Time worked on a scheduled day beyond the planned shift, priced at the monthly salary's hourly
 * equivalent (salary divided by the month's scheduled hours) times the configurable overtime
 * percentage (100% by default). Proposed only beyond
 * FIXED_OVERTIME_THRESHOLD_SECONDS and held until approved; HR may adjust the amount.
 */
function fixedOvertimeItem(
  ctx: MonthContext,
  day: EmployeeScheduleDay,
  daySessions: readonly AttendanceSessionInput[],
  termOnDay: SalaryTerm,
  divisors: FixedBonusDivisors,
): AttendancePayrollItem | null {
  const shiftSeconds = scheduledDurationSeconds(day)
  if (shiftSeconds <= 0 || daySessions.length === 0) return null
  const workedSeconds = daySessions.reduce(
    (sum, session) => sum + closedSessionSeconds(session),
    0,
  )
  const extraSeconds = workedSeconds - shiftSeconds
  if (extraSeconds <= FIXED_OVERTIME_THRESHOLD_SECONDS) return null

  const flags: AttendancePayrollFlag[] = ['overtime_needs_approval']
  if (daySessions.some(isIncompleteSession)) flags.push('incomplete_attendance')
  if (
    ctx.scheduleHasGaps ||
    !divisors.singleFixedRate ||
    !divisors.allShiftLengthsKnown
  )
    flags.push('divisor_needs_review')
  const hourlyRateMinor = calculateMonthlyHourlyRateMinor(
    termOnDay.amountMinor,
    divisors.scheduledMonthSeconds,
  )
  const multiplierPercent = ctx.rates.fixedOvertimePercent
  const itemKey = `fixed_overtime:${day.date}`
  return keepAsSuggestion(
    applyDecision(
      {
        itemKey,
        itemKind: 'fixed_overtime',
        date: day.date,
        title: `ზეგანაკვეთური სამუშაო (${day.date})`,
        note: `განრიგზე მეტი ნამუშევარი დრო (${day.date})`,
        sourceHash: hashSource({
          kind: 'fixed_overtime',
          date: day.date,
          monthlySalaryMinor: termOnDay.amountMinor,
          scheduledMonthSeconds: divisors.scheduledMonthSeconds,
          shiftSeconds,
          multiplierPercent,
          sessions: daySessions.map(sessionFingerprint),
        }),
        calculatedSeconds: extraSeconds,
        calculatedAmountMinor: calculateHourlySegmentMinor(
          hourlyRateMinor,
          extraSeconds,
          multiplierPercent,
        ),
        flags,
        stage: 'adjustments',
        formula: {
          monthlySalaryMinor: termOnDay.amountMinor,
          scheduledMonthSeconds: divisors.scheduledMonthSeconds,
          hourlyRateMinor,
          multiplierPercent,
          sessionIds: daySessions.map((session) => session.id),
        },
      },
      ctx.input.decisionsByKey.get(itemKey) ?? null,
    ),
  )
}

/**
 * Closed attendance seconds on each local calendar date, split at local midnight and clamped to
 * the month exactly like hourly pay. An overnight session that starts on a rest day therefore
 * earns the rest-day bonus only until midnight, and one that starts the evening before earns it
 * from midnight on.
 */
function closedTimeByLocalDate(ctx: MonthContext) {
  const byDate = new Map<string, LocalDateTime>()
  for (const session of ctx.validSessions) {
    if (session.endedAt === null) continue
    const slices = splitIntervalByLocalBands(
      session.startedAt.getTime(),
      session.endedAt.getTime(),
      ctx.monthStartMs,
      ctx.nextMonthStartMs,
      ctx.input.timezone,
      ctx.rates.bands,
    )
    for (const slice of slices) {
      const entry = byDate.get(slice.date) ?? { seconds: 0, sessions: [] }
      entry.seconds += slice.seconds
      if (!entry.sessions.includes(session)) entry.sessions.push(session)
      byDate.set(slice.date, entry)
    }
  }
  return byDate
}

function scheduledDayItem(
  ctx: MonthContext,
  day: EmployeeScheduleDay,
  daySessions: readonly AttendanceSessionInput[],
): AttendancePayrollItem | null {
  const itemKey = `missing_scheduled_day:${day.date}`
  const decision = ctx.input.decisionsByKey.get(itemKey) ?? null

  // Flag missing attendance on past scheduled days without approved leave (no auto deduction).
  if (
    day.date < ctx.input.today &&
    !isDateCoveredByApprovedLeave(ctx.input.approvedLeaves, day.date) &&
    daySessions.length === 0
  ) {
    return applyDecision(
      {
        itemKey,
        itemKind: 'missing_scheduled_day',
        date: day.date,
        title: `გამოუცხადებელი სამუშაო დღე (${day.date})`,
        note: `დაგეგმილ სამუშაო დღეს (${day.date}) დასწრება არ დაფიქსირდა`,
        sourceHash: hashSource({
          kind: 'missing_scheduled_day',
          date: day.date,
          schedule: day.hours,
        }),
        calculatedSeconds: 0,
        calculatedAmountMinor: 0,
        flags: ['missing_scheduled_attendance'],
        stage: 'salary',
        formula: {},
      },
      decision,
    )
  }

  if (!daySessions.some(isIncompleteSession)) return null
  return applyDecision(
    {
      itemKey,
      itemKind: 'missing_scheduled_day',
      date: day.date,
      title: `დაუსრულებელი დასწრება (${day.date})`,
      note: `სამუშაო დღის (${day.date}) დასწრება ღიაა ან ავტომატურად დაიხურა`,
      sourceHash: hashSource({
        kind: 'incomplete_scheduled_day',
        date: day.date,
        sessions: daySessions.map(sessionFingerprint),
      }),
      calculatedSeconds: daySessions.reduce(
        (sum, session) => sum + closedSessionSeconds(session),
        0,
      ),
      calculatedAmountMinor: 0,
      flags: daySessions.some(isUncountedForgottenSession)
        ? ['incomplete_attendance', 'forgotten_session_uncounted']
        : ['incomplete_attendance'],
      stage: 'salary',
      formula: { sessionIds: daySessions.map((s) => s.id) },
    },
    decision,
  )
}

/**
 * Attendance on a day an approved unpaid request removed from the fixed salary. The warning adds
 * no money and the deduction stays: HR cancels or corrects the request to pay the day, or
 * resolves the warning to keep the day unpaid.
 */
function workedUnpaidDayItem(
  ctx: MonthContext,
  day: EmployeeScheduleDay,
  daySessions: readonly AttendanceSessionInput[],
): AttendancePayrollItem | null {
  if (!ctx.unpaidLeaveDates.has(day.date)) return null
  // A forgotten after-hours session is not work until HR unblocks it; its own flag covers it.
  const sessions = daySessions.filter(
    (session) => !isUncountedForgottenSession(session),
  )
  if (sessions.length === 0) return null
  const itemKey = `worked_unpaid_day:${day.date}`
  return applyDecision(
    {
      itemKey,
      itemKind: 'worked_unpaid_day',
      date: day.date,
      title: `ნამუშევარი უხელფასო დღე (${day.date})`,
      note: `დამტკიცებულ უხელფასო დღეს (${day.date}) დასწრება დაფიქსირდა`,
      sourceHash: hashSource({
        kind: 'worked_unpaid_day',
        date: day.date,
        sessions: sessions.map(sessionFingerprint),
      }),
      // The incomplete-day item of the same date already carries the time; count it once.
      calculatedSeconds: daySessions.some(isIncompleteSession)
        ? 0
        : sessions.reduce(
            (sum, session) => sum + closedSessionSeconds(session),
            0,
          ),
      calculatedAmountMinor: 0,
      flags: ['worked_on_unpaid_day'],
      stage: 'salary',
      formula: { sessionIds: sessions.map((session) => session.id) },
    },
    ctx.input.decisionsByKey.get(itemKey) ?? null,
  )
}

function restDayBonusItem(
  ctx: MonthContext,
  day: EmployeeScheduleDay,
  daySessions: readonly AttendanceSessionInput[],
  termOnDay: SalaryTerm,
  divisors: FixedBonusDivisors,
): AttendancePayrollItem | null {
  const policy = resolveRestDayPolicy(ctx.input.restDayPolicyTimeline, day.date)
  if (!policy.autoRestDayBonusEnabled) return null

  const hourBasis = ctx.rates.fixedRestDayBasis === 'hour'
  // Per-day pricing groups sessions by the date they started. Per-hour pricing counts only the
  // time on the rest day itself, plus sessions started that day that are still open.
  const onDate = hourBasis ? divisors.timeByLocalDate.get(day.date) : undefined
  const sessions = hourBasis
    ? [
        ...(onDate?.sessions ?? []),
        ...daySessions.filter((session) => !onDate?.sessions.includes(session)),
      ]
    : daySessions
  if (sessions.length === 0) return null

  const flags: AttendancePayrollFlag[] = []
  const hasIncomplete = sessions.some(isIncompleteSession)
  if (hasIncomplete) flags.push('incomplete_attendance')
  if (sessions.some(isUncountedForgottenSession))
    flags.push('forgotten_session_uncounted')

  const closedSeconds = hourBasis
    ? (onDate?.seconds ?? 0)
    : daySessions.reduce(
        (sum, session) => sum + closedSessionSeconds(session),
        0,
      )
  if (closedSeconds === 0 && !hasIncomplete) return null

  // The short-shift warning only matters when any amount of work earns a full day's bonus.
  if (
    !hourBasis &&
    closedSeconds > 0 &&
    closedSeconds < ctx.rates.shortRestDayMinutes * 60
  ) {
    flags.push('short_rest_day_session')
  }

  const { scheduledWorkingDays } = ctx
  if (
    ctx.scheduleHasGaps ||
    scheduledWorkingDays <= 0 ||
    !ctx.fullMonthEmployed ||
    !divisors.singleFixedRate ||
    (hourBasis && !divisors.allShiftLengthsKnown)
  )
    flags.push('divisor_needs_review')

  const multiplierPercent = ctx.rates.fixedRestDayBonusPercent
  const itemKey = `fixed_rest_day_bonus:${day.date}`
  const decision = ctx.input.decisionsByKey.get(itemKey) ?? null
  const base = {
    itemKey,
    itemKind: 'fixed_rest_day_bonus',
    date: day.date,
    title: `დასვენების დღის ბონუსი (${day.date})`,
    note: `დასვენების დღეს მუშაობის ბონუსი (${day.date})`,
    calculatedSeconds: closedSeconds,
    flags,
    stage: 'adjustments',
  } as const
  const sourceFacts = {
    kind: 'fixed_rest_day_bonus',
    date: day.date,
    monthlySalaryMinor: termOnDay.amountMinor,
    scheduledWorkingDays,
    autoRestDayBonusEnabled: true,
    sessions: sessions.map(sessionFingerprint),
  }
  const sessionIds = sessions.map((s) => s.id)

  if (!hourBasis) {
    return keepAsSuggestion(
      applyDecision(
        {
          ...base,
          sourceHash: hashSource({
            ...sourceFacts,
            // Added only for non-default rates so decisions saved before rates became configurable stay valid.
            ...(multiplierPercent !==
            DEFAULT_PAYROLL_RATE_RULES.fixedRestDayBonusPercent
              ? { multiplierPercent }
              : {}),
          }),
          calculatedAmountMinor:
            scheduledWorkingDays > 0
              ? calculateFixedRestDayBonusMinor(
                  termOnDay.amountMinor,
                  scheduledWorkingDays,
                  multiplierPercent,
                )
              : 0,
          formula: {
            monthlySalaryMinor: termOnDay.amountMinor,
            workingDays: scheduledWorkingDays,
            multiplierPercent,
            sessionIds,
          },
        },
        decision,
      ),
    )
  }

  const { scheduledMonthSeconds } = divisors
  const hourlyRateMinor = calculateMonthlyHourlyRateMinor(
    termOnDay.amountMinor,
    scheduledMonthSeconds,
  )
  const decided = applyDecision(
    {
      ...base,
      sourceHash: hashSource({
        ...sourceFacts,
        restDayBasis: 'hour',
        scheduledMonthSeconds,
        multiplierPercent,
      }),
      calculatedAmountMinor: calculateHourlySegmentMinor(
        hourlyRateMinor,
        closedSeconds,
        multiplierPercent,
      ),
      formula: {
        monthlySalaryMinor: termOnDay.amountMinor,
        scheduledMonthSeconds,
        hourlyRateMinor,
        multiplierPercent,
        restDayBasis: 'hour',
        sessionIds,
      },
    },
    decision,
  )
  return keepAsSuggestion(decided)
}
