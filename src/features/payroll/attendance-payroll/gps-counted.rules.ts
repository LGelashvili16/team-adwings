import type { AttendancePayrollItem } from '../attendance-payroll.types'

/**
 * A GPS item (zone time or paid travel) counts toward salary only after an explicit approval or
 * adjustment. Until then, or when voided or made stale by changed source data, it stays a
 * reference outside every total.
 */
export function isCountedGpsItem(
  item: Pick<AttendancePayrollItem, 'itemKind' | 'reviewStatus'>,
): boolean {
  return (
    (item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_travel') &&
    (item.reviewStatus === 'approved' || item.reviewStatus === 'overridden')
  )
}

/**
 * Items of the GPS counter: zone time, paid travel and the fixed-salary travel suggestion. Only
 * GPS reviewers decide them, and a waiting one never holds up the salary stage.
 */
export function isGpsItemKind(itemKind: string): boolean {
  return (
    itemKind === 'gps_job_earning' ||
    itemKind === 'gps_travel' ||
    itemKind === 'fixed_gps_travel'
  )
}
