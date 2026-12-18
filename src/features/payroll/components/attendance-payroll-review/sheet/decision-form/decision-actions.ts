import type { PayrollAttendanceDecisionAction } from '#/db/schema/payroll/payroll-attendance.schema'
import { isFixedExtraItemKind } from '#/features/payroll/attendance-payroll/held-fixed-items.rules'
import {
  attendancePayrollActionLabels,
  attendancePayrollKindLabels,
} from '#/features/payroll/attendance-payroll.presentation'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { formatGeorgianDate } from '#/lib/date-format'

// Shared with the server, which enforces the same choices for single and bulk decisions.
export { allowedDecisionActions } from '#/features/payroll/attendance-payroll/decision-actions.rules'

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
