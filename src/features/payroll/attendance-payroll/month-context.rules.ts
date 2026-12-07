import { monthlyBounds } from '../monthly.rules'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import {
  isDateWithinEmployment,
  resolveSalaryTermOnDate,
} from './effective-terms.rules'
import { addDays, localDateTimeToUtcMs } from './local-time.rules'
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
  /** Sessions that still count; rejected sessions never earn pay. */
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
    validSessions: input.sessions.filter(
      (session) => session.reviewState !== 'rejected',
    ),
    resolvedDailyTerms,
    hasFixed,
    hasHourly,
    hasMixedSalaryKinds: input.employmentConfirmed && hasFixed && hasHourly,
  }
}

/** Open or auto-closed sessions need review before their time is trusted. */
export function isIncompleteSession(session: AttendanceSessionInput) {
  return session.endedAt === null || session.autoClosedAt !== null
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
