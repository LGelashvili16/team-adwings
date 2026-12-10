import type { AttendancePayrollItem } from '../attendance-payroll.types'

/**
 * A GPS item counts toward salary only after an explicit approval or adjustment. Until then, or
 * when voided or made stale by changed source data, it stays a reference outside every total.
 */
export function isCountedGpsItem(
  item: Pick<AttendancePayrollItem, 'itemKind' | 'reviewStatus'>,
): boolean {
  return (
    item.itemKind === 'gps_job_earning' &&
    (item.reviewStatus === 'approved' || item.reviewStatus === 'overridden')
  )
}
