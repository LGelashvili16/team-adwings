import type { LivePayrollSearch } from '#/features/payroll/live-payroll.schemas'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'

/** Number of filters that narrow the table; shown on the collapsed mobile filter panel. */
export function countActiveLivePayrollFilters(
  search: Pick<LivePayrollSearch, 'q' | 'onlyFlagged' | 'period'>,
): number {
  return (
    (search.q.trim() ? 1 : 0) +
    (search.onlyFlagged ? 1 : 0) +
    (search.period !== 'all' ? 1 : 0)
  )
}

/** Explains why the list is empty, naming the narrowest active scope. */
export function describeEmptyLivePayroll({
  onlyFlagged,
  query,
  period,
}: {
  onlyFlagged: boolean
  query: string
  period: AttendancePayrollPeriod
}): string {
  if (onlyFlagged) {
    return period === 'all'
      ? 'გადასამოწმებელი ხელფასები არ არის'
      : 'არჩეულ პერიოდში გადასამოწმებელი ხელფასები არ არის'
  }
  if (query) return 'შესაბამისი თანამშრომელი არ მოიძებნა'
  return 'ამ თვეში ხელფასები ჯერ არ არის'
}
