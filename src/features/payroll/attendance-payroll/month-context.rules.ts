import { sessionNeedsCheck } from '#/features/attendance/attendance.rules'
import { isUnpaidLeave } from '#/features/leave/leave.rules'
import { monthlyBounds } from '../monthly.rules'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import {
  isDateWithinEmployment,
  resolveSalaryTermOnDate,
} from './effective-terms.rules'
import { addDays, localDateTimeToUtcMs } from './local-time.rules'
import { businessTripDatesInMonth } from './business-trip-items.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { RateRules } from '../rates/payroll-rates.rules'
import type { SalaryTerm } from '../salary.types'
import type {
  AttendanceSessionInput,
  EvaluateMonthInput,
} from './evaluation.types'

/** Facts derived once per employee month and shared by every calculation step. */
export type MonthContext = {
  input: EvaluateMonthInput
  rates: RateRules
  start: string
  end: string
  /** Last date of the first installment period. */
  firstHalfCutoff: string
  monthStartMs: number
  nextMonthStartMs: number
  scheduleByDate: ReadonlyMap<string, EmployeeScheduleDay>
  scheduledWorkingDays: number
  scheduleHasGaps: boolean
  fullMonthEmployed: boolean
  /**
   * Employed scheduled working days covered by an approved unpaid day off or unpaid leave. A
   * fixed salary is not earned on them: the month is prorated by the remaining working days.
   */
  unpaidLeaveDates: ReadonlySet<string>
  /**
   * Dates of the month the person spends on an active business trip. The trip pays them
   * (docs/business-trips/business-trips-tasks.md), so clock-in, GPS and day checks skip them.
   */
  tripDates: ReadonlySet<string>
  /** Sessions that still count; rejected sessions and sessions on trip days never earn pay. */
  validSessions: readonly AttendanceSessionInput[]
  resolvedDailyTerms: readonly { day: EmployeeScheduleDay; term: SalaryTerm }[]
  hasFixed: boolean
  hasHourly: boolean
  hasMixedSalaryKinds: boolean
}

export function createMonthContext(input: EvaluateMonthInput): MonthContext {
  const { start, end } = monthlyBounds(input.month)
  const monthStartMs = localDateTimeToUtcMs(start, 0, 0, 0, input.timezone)
  const nextMonthStartMs = localDateTimeToUtcMs(
    addDays(end, 1),
    0,
    0,
    0,
    input.timezone,
  )
  const fullMonthEmployed =
    input.employmentConfirmed &&
    input.employmentPeriods.length === 1 &&
    input.employmentPeriods[0].startDate <= start &&
    (input.employmentPeriods[0].endDate === null ||
      input.employmentPeriods[0].endDate >= end)

  // Resolve the active salary term on each employed day so same-day superseded terms do not create false transitions.
  const resolvedDailyTerms = input.scheduleDays
    .filter((day) => isDateWithinEmployment(input.employmentPeriods, day.date))
    .map((day) => ({
      day,
      term: resolveSalaryTermOnDate(input.salaryTerms, day.date),
    }))
    .filter(
      (entry): entry is { day: EmployeeScheduleDay; term: SalaryTerm } =>
        entry.term !== null,
    )
  const hasFixed = resolvedDailyTerms.some(
    ({ term }) => term.kind === 'monthly',
  )
  const hasHourly = resolvedDailyTerms.some(
    ({ term }) => term.kind === 'hourly',
  )
  const tripDates = businessTripDatesInMonth(
    input.businessTrips ?? [],
    start,
    end,
  )

  return {
    input,
    rates: input.rates ?? DEFAULT_PAYROLL_RATE_RULES,
    start,
    end,
    firstHalfCutoff: `${input.month}-15`,
    monthStartMs,
    nextMonthStartMs,
    scheduleByDate: new Map(input.scheduleDays.map((day) => [day.date, day])),
    scheduledWorkingDays: input.scheduleDays.filter(
      (day) => day.kind === 'scheduled',
    ).length,
    scheduleHasGaps: input.scheduleDays.some(
      (day) => day.kind === 'unknown_history' || day.kind === 'unconfigured',
    ),
    fullMonthEmployed,
    unpaidLeaveDates: new Set(
      input.scheduleDays
        .filter(
          (day) =>
            day.kind === 'scheduled' &&
            isDateWithinEmployment(input.employmentPeriods, day.date) &&
            input.approvedLeaves.some(
              (leave) =>
                isUnpaidLeave(leave.kind) &&
                leave.startDate <= day.date &&
                (leave.endDate === null || leave.endDate >= day.date),
            ),
        )
        .map((day) => day.date),
    ),
    tripDates,
    // A trip day pays 8 hours instead of the clock (decision 1), so its sessions are left out.
    validSessions: input.sessions
      .filter(
        (session) =>
          session.reviewState !== 'rejected' &&
          !tripDates.has(session.workDate),
      )
      .map(countForgottenSessionAsZero),
    resolvedDailyTerms,
    hasFixed,
    hasHourly,
    hasMixedSalaryKinds: input.employmentConfirmed && hasFixed && hasHourly,
  }
}

/**
 * A forgotten after-hours session counts 0 hours until HR unblocks clock-in (decisions 4 and 12
 * of the overtime task list). Shortening it to its start instant makes every calculation step
 * (hourly bands, fixed overtime, rest-day bonus, evening premium, GPS overlap) see no worked time,
 * while the session still exists for the incomplete and needs-check flags. When HR unblocks, the
 * real end returns and the changed fingerprint sends any earlier decision back to review.
 */
function countForgottenSessionAsZero(
  session: AttendanceSessionInput,
): AttendanceSessionInput {
  if (!session.awaitingClockUnblock || session.endedAt === null) return session
  return { ...session, endedAt: session.startedAt }
}

/** The session is a forgotten after-hours session that counts 0 hours until HR unblocks. */
export function isUncountedForgottenSession(session: AttendanceSessionInput) {
  return session.awaitingClockUnblock === true
}

/**
 * Open or automatically closed sessions need review before their time is trusted. This includes
 * the evening automatic checkout: the employee forgot to clock out, so the real departure is
 * unknown and the hours up to the cutoff may not have been worked.
 */
export function isIncompleteSession(session: AttendanceSessionInput) {
  return (
    session.endedAt === null ||
    session.autoClosedAt !== null ||
    (session.scheduleClosedAt ?? null) !== null
  )
}

/**
 * The session is one attendance marks "გადასამოწმებელი" (after hours, a day without schedule,
 * more than 35 minutes before the start or more than 15 minutes after the end; see
 * sessionNeedsCheck) and nobody has decided it yet. Payroll holds hourly pay for that day until
 * a reviewer decides it. An evening automatic close is not part of it; isIncompleteSession still
 * flags that day as incomplete attendance.
 */
export function attendanceNeedsCheck(session: AttendanceSessionInput) {
  const check = session.attendanceCheck
  if (!check || !session.endedAt) return false
  return sessionNeedsCheck({
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt.toISOString(),
    cutoffKind: check.cutoffKind,
    expectedStartAt: check.expectedStartAt.toISOString(),
    expectedEndAt: check.expectedEndAt.toISOString(),
    reviewState: session.reviewState,
    lateStartGraceMinutes: check.lateStartGraceMinutes,
    earlyStartGraceMinutes: check.earlyStartGraceMinutes,
  })
}

/** Stable session facts for review fingerprints. */
export function sessionFingerprint(session: AttendanceSessionInput) {
  return {
    id: session.id,
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
    autoClosedAt: session.autoClosedAt?.toISOString() ?? null,
  }
}
