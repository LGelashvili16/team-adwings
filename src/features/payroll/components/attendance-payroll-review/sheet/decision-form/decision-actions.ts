import type { PayrollAttendanceDecisionAction } from '#/db/schema/payroll/payroll-attendance.schema'
import {
  fixedExtraActions,
  isFixedExtraItemKind,
} from '#/features/payroll/attendance-payroll/held-fixed-items.rules'
import {
  attendancePayrollActionLabels,
  attendancePayrollKindLabels,
} from '#/features/payroll/attendance-payroll.presentation'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { formatGeorgianDate } from '#/lib/date-format'

/**
 * Actions a reviewer may pick for an item. Missing scheduled days and salary start checks carry
 * no money, so they can only be resolved. Automatic fixed-salary extras are paid only as a manual
 * bonus or premium line, or declined; the server enforces the same rule.
 */
export function allowedDecisionActions(
  item: AttendancePayrollItem,
): readonly PayrollAttendanceDecisionAction[] {
  if (isFixedExtraItemKind(item.itemKind)) return fixedExtraActions(item)
  return item.itemKind === 'missing_scheduled_day' ||
    item.itemKind === 'salary_start_check'
    ? ['resolved']
    : ['approved', 'overridden', 'voided']
}

/** Declining a fixed-salary extra keeps its hours on record, so it reads as "not paid" rather than "cancelled". */
export function decisionActionLabel(
  item: AttendancePayrollItem,
  action: PayrollAttendanceDecisionAction,
) {
  if (action === 'voided' && isFixedExtraItemKind(item.itemKind))
    return 'არ ანაზღაურდება'
  return attendancePayrollActionLabels[action]
}

/** Default note of a converted line: names the work and the day, so the adjustments page explains the line. */
export function conversionLineNote(item: AttendancePayrollItem) {
  return `${attendancePayrollKindLabels[item.itemKind]}, ${formatGeorgianDate(item.date)}`
}
