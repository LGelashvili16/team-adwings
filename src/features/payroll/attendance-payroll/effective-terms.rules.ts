import { parseClockMinutes } from './local-time.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from '../salary.types'
import type {
  ApprovedLeaveRange,
  EmploymentPeriodInput,
  PolicyPoint,
} from './evaluation.types'

/** Resolves effective employee rest-day switches on a company-local date from descending-ordered timeline. */
export function resolveRestDayPolicy(
  timeline: readonly PolicyPoint[],
  date: string,
) {
  for (const point of timeline) {
    if (point.effectiveFrom <= date) {
      return {
        restDayClockInAllowed: point.restDayClockInAllowed,
        autoRestDayBonusEnabled: point.autoRestDayBonusEnabled,
      }
    }
  }
  return {
    restDayClockInAllowed: true,
    autoRestDayBonusEnabled: false,
  }
}

/** Salary agreement in force on a date: greatest effective date, then greatest version. */
export function resolveSalaryTermOnDate(
  terms: readonly SalaryTerm[],
  date: string,
): SalaryTerm | null {
  let winner: SalaryTerm | null = null
  for (const term of terms) {
    if (term.effectiveFrom > date) continue
    if (
      !winner ||
      term.effectiveFrom > winner.effectiveFrom ||
      (term.effectiveFrom === winner.effectiveFrom &&
        term.version > winner.version)
    ) {
      winner = term
    }
  }
  return winner
}

export function isDateWithinEmployment(
  periods: readonly EmploymentPeriodInput[],
  date: string,
) {
  return periods.some(
    (period) =>
      period.startDate <= date &&
      (period.endDate === null || period.endDate >= date),
  )
}

export function isDateCoveredByApprovedLeave(
  leaves: readonly ApprovedLeaveRange[],
  date: string,
) {
  return leaves.some(
    (leave) =>
      leave.startDate <= date &&
      (leave.endDate === null || leave.endDate >= date),
  )
}

/** Planned shift length for a scheduled day; zero for rest days, unknown history and overnight-looking hours. */
export function scheduledDurationSeconds(day: EmployeeScheduleDay): number {
  if (day.kind !== 'scheduled' || !day.hours) return 0
  const startMin = parseClockMinutes(day.hours.start)
  const endMin = parseClockMinutes(day.hours.end)
  return endMin > startMin ? (endMin - startMin) * 60 : 0
}
