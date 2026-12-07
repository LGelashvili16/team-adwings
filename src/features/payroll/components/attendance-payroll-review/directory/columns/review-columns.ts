import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import type {
  AttendancePayrollPeriod,
  AttendancePayrollReviewRow,
} from '#/features/payroll/attendance-payroll.types'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import { buildEmployeeColumns } from './employee-columns'
import { buildPeriodColumns, hasGpsActivity } from './period-columns'
import { reviewColumnHelper } from './review-columns.types'
import type { OpenEmployeeSheet } from './review-columns.types'
import { buildWeekColumns } from './week-columns'

/**
 * A selected week shows one column per day; otherwise the table shows pay
 * band columns for the whole month or the selected half.
 */
export function buildReviewColumns({
  rows,
  activeWeek,
  period,
  rates,
  onOpen,
}: {
  rows: readonly AttendancePayrollReviewRow[]
  activeWeek: CalendarWeek | null
  period: AttendancePayrollPeriod
  /** Rules for the shown month, used in band headers and day breakdowns. */
  rates: RateRules
  onOpen: OpenEmployeeSheet
}) {
  const employeeColumns = buildEmployeeColumns({
    compact: activeWeek !== null,
    onOpen,
  })
  const scopeColumns = activeWeek
    ? buildWeekColumns({ week: activeWeek, rates, onOpen })
    : buildPeriodColumns({
        period,
        rates,
        showGps: hasGpsActivity(rows),
      })
  return reviewColumnHelper.columns([...employeeColumns, ...scopeColumns])
}
