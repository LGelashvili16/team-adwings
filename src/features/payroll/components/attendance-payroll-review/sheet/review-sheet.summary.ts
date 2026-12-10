import {
  formatSalary,
  salaryKindLabels,
} from '#/features/payroll/salary.presentation'
import type { SalaryTerm } from '#/features/payroll/salary.types'
import type {
  AttendancePayrollBreakdown,
  AttendancePayrollDailySummary,
} from '#/features/payroll/attendance-payroll.types'

export type SalaryKind = 'monthly' | 'hourly' | null

/** A day can belong to a different salary term than the month; fall back to the current term when it carries none. */
export function resolveDaySalaryKind(
  day: AttendancePayrollDailySummary,
  fallback: SalaryKind,
): SalaryKind {
  return day.salaryKind !== undefined ? day.salaryKind : fallback
}

/**
 * Projects one day's summary onto the month breakdown shape so the summary
 * strip renders a single selected day with the same tiles as a whole period.
 */
export function buildDayBreakdown(
  day: AttendancePayrollDailySummary,
  fallbackSalaryKind: SalaryKind,
): AttendancePayrollBreakdown {
  const salaryKind = resolveDaySalaryKind(day, fallbackSalaryKind)
  const isHourly = salaryKind === 'hourly'
  const standardAmountMinor =
    salaryKind !== null && (isHourly || day.standardAmountMinor > 0)
      ? day.standardAmountMinor
      : null
  const totalEarnedMinor =
    day.earnedMinor > 0 ? day.earnedMinor : isHourly ? 0 : null

  return {
    standardSeconds: day.standardSeconds,
    standardAmountMinor,
    fulfilledShiftDays: day.fulfilledShift ? 1 : 0,
    scheduledShiftDays:
      day.employed &&
      day.scheduleKind === 'scheduled' &&
      day.scheduledSeconds > 0
        ? 1
        : 0,
    scheduledShiftSeconds: day.scheduledSeconds,
    eveningSeconds: day.eveningSeconds,
    eveningAmountMinor: day.eveningAmountMinor,
    nightSeconds: day.nightSeconds,
    nightAmountMinor: day.nightAmountMinor,
    restDaySeconds: day.restDaySeconds,
    restDayAmountMinor: day.restDayAmountMinor,
    gpsSeconds: day.gpsSeconds,
    gpsAmountMinor: day.gpsAmountMinor,
    pendingGpsSeconds: day.pendingGpsSeconds,
    pendingGpsAmountMinor: day.pendingGpsAmountMinor,
    gpsWaitingCount: day.gpsWaitingCount,
    totalWorkedSeconds: day.totalWorkedSeconds,
    totalEarnedMinor,
    fixedBaseNeedsConfirmation: false,
  }
}

const salaryKindDisplay = (kind: 'monthly' | 'hourly') =>
  kind === 'monthly' ? 'ყოველთვიური' : salaryKindLabels[kind]

/** Header salary description; the configured amount is shown only when it applies to the whole visible scope. */
export function describeSalary({
  salary,
  activeKind,
  scopeHasMixedKinds,
  monthHasMixedKinds,
}: {
  salary: SalaryTerm | null
  activeKind: SalaryKind
  scopeHasMixedKinds: boolean
  monthHasMixedKinds: boolean
}): string {
  if (scopeHasMixedKinds) return 'შერეული (ფიქს. + საათ.)'
  if (!activeKind) return 'ტარიფი განსაზღვრული არ არის'
  if (salary && salary.kind === activeKind && !monthHasMixedKinds) {
    return `${salaryKindDisplay(activeKind)} · ${formatSalary(salary)}`
  }
  return salaryKindDisplay(activeKind)
}

/** Headline total for the summary strip; fixed salaries have no per-week or per-day amount. */
export function describeEarnedTotal({
  breakdown,
  isPartialScope,
  activeKind,
}: {
  breakdown: AttendancePayrollBreakdown
  isPartialScope: boolean
  activeKind: SalaryKind
}): string {
  if (breakdown.totalEarnedMinor !== null) {
    return formatSalary({ amountMinor: breakdown.totalEarnedMinor })
  }
  if (breakdown.fixedBaseNeedsConfirmation) return 'დასადასტურებელია'
  if (isPartialScope && activeKind === 'monthly') return 'ფიქს. ტარიფი'
  return '-'
}

/** Formats seconds as a compact HH:MM label for the narrow week-day buttons. */
export function formatCompactHoursMinutes(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = String(Math.floor(safe / 3600)).padStart(2, '0')
  const minutes = String(Math.floor((safe % 3600) / 60)).padStart(2, '0')
  return `${hours}:${minutes}`
}
