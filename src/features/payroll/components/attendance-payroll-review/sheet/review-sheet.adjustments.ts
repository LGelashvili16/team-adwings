import { isDateInPeriod } from '#/features/payroll/live-payroll.rules'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import type { MonthlyAdjustment } from '#/features/payroll/monthly.schemas'

/** The part of the month the sheet currently shows. A day wins over a week, a week over a half. */
export type ReviewSheetDateScope = {
  month: string
  period: AttendancePayrollPeriod
  /** Dates of the selected calendar week that fall inside the month. */
  weekDates: readonly string[] | null
  selectedDate: string | null
}

export type ScopedAdjustmentLine = MonthlyAdjustment & {
  /**
   * False for termination compensation, which belongs to the final settlement and is left out
   * of the live total exactly as the salaries table leaves it out.
   */
  countsInTotal: boolean
}

export type ScopedAdjustments = {
  lines: ScopedAdjustmentLine[]
  bonusMinor: number
  premiumMinor: number
  fineMinor: number
  compensationMinor: number
  /** Bonuses plus premiums minus fines: what the lines add to the attendance amount. */
  netMinor: number
}

/** Whether a line belongs to the visible scope. Undated legacy lines only fit the whole month. */
function isLineInScope(line: MonthlyAdjustment, scope: ReviewSheetDateScope) {
  if (!line.date) {
    return (
      scope.period === 'all' &&
      scope.weekDates === null &&
      scope.selectedDate === null
    )
  }
  if (scope.selectedDate !== null) return line.date === scope.selectedDate
  if (scope.weekDates !== null) return scope.weekDates.includes(line.date)
  return isDateInPeriod(line.date, scope.month, scope.period)
}

/**
 * Bonuses, premiums, fines and compensations dated inside the sheet's scope, with the subtotals
 * that explain how they change the attendance amount. Mirrors `adjustmentsInPeriod`, so a half
 * month in the sheet adds up to the same total as the salaries table row.
 */
export function adjustmentsInScope(
  lines: readonly MonthlyAdjustment[],
  scope: ReviewSheetDateScope,
): ScopedAdjustments {
  const result: ScopedAdjustments = {
    lines: [],
    bonusMinor: 0,
    premiumMinor: 0,
    fineMinor: 0,
    compensationMinor: 0,
    netMinor: 0,
  }
  // Date order with undated legacy lines last, as in the adjustments popover.
  const ordered = [...lines].sort((a, b) =>
    (a.date ?? '9999').localeCompare(b.date ?? '9999'),
  )
  for (const line of ordered) {
    if (!isLineInScope(line, scope)) continue
    result.lines.push({ ...line, countsInTotal: line.kind !== 'compensation' })
    if (line.kind === 'bonus') result.bonusMinor += line.amountMinor
    else if (line.kind === 'premium') result.premiumMinor += line.amountMinor
    else if (line.kind === 'fine') result.fineMinor += line.amountMinor
    else result.compensationMinor += line.amountMinor
  }
  result.netMinor = result.bonusMinor + result.premiumMinor - result.fineMinor
  return result
}
