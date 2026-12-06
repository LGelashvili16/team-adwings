import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import type {
  AttendancePayrollPeriod,
  AttendancePayrollReviewRow,
} from '#/features/payroll/attendance-payroll.types'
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
  onOpen,
}: {
  rows: readonly AttendancePayrollReviewRow[]
  activeWeek: CalendarWeek | null
  period: AttendancePayrollPeriod
  onOpen: OpenEmployeeSheet
}) {
  const employeeColumns = buildEmployeeColumns({
    compact: activeWeek !== null,
    onOpen,
  })
  const scopeColumns = activeWeek
    ? buildWeekColumns({ week: activeWeek, onOpen })
    : buildPeriodColumns({ period, showGps: hasGpsActivity(rows) })
  return reviewColumnHelper.columns([...employeeColumns, ...scopeColumns])
}
