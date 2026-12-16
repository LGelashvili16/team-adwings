import type { PayrollAttendanceItemKind } from '#/db/schema/payroll/payroll-attendance.schema'
import type { AttendancePayrollItem } from '../attendance-payroll.types'

/**
 * Fixed-salary extras that are only suggestions: the rest-day bonus, overtime, the evening and
 * night premium, and paid GPS travel (added 2026-12-16). Decided on 2026-12-15: their amount never counts in any total and the employee
 * never sees it. HR pays extra work by converting the suggestion into an ordinary manual bonus or
 * premium line, which every view shows the same way.
 */
const fixedExtraItemKinds: ReadonlySet<string> =
  new Set<PayrollAttendanceItemKind>([
    'fixed_rest_day_bonus',
    'fixed_overtime',
    'fixed_evening_premium',
    'fixed_gps_travel',
  ])

export function isFixedExtraItemKind(itemKind: string) {
  return fixedExtraItemKinds.has(itemKind)
}

/**
 * Keeps an automatic fixed-salary extra as a suggestion. Its amount stays visible to HR in
 * `calculatedAmountMinor` but counts zero. An undecided or stale item waits for HR to convert or
 * decline it. An approval or override saved before conversions existed is waiting again, flagged,
 * so HR can re-add the amount as a manual line before the month is paid.
 */
export function keepAsSuggestion(decided: AttendancePayrollItem) {
  decided.effectiveAmountMinor = 0
  if (decided.reviewStatus === 'ready') decided.reviewStatus = 'needs_review'
  if (
    decided.reviewStatus === 'approved' ||
    decided.reviewStatus === 'overridden'
  ) {
    decided.reviewStatus = 'needs_review'
    if (!decided.flags.includes('auto_approval_retired'))
      decided.flags.push('auto_approval_retired')
  }
  // Once HR converted or declined the item, the "add it as a bonus" hint no longer applies.
  if (decided.reviewStatus === 'resolved' || decided.reviewStatus === 'voided')
    decided.flags = decided.flags.filter(
      (flag) => flag !== 'overtime_needs_approval',
    )
  return decided
}

/** Actions HR may save on an automatic fixed-salary extra. */
export function fixedExtraActions(
  item: Pick<AttendancePayrollItem, 'decision'>,
) {
  // A converted item already has its manual line; a later re-check only marks it reviewed.
  return item.decision?.action === 'converted'
    ? (['resolved'] as const)
    : (['converted', 'voided'] as const)
}
