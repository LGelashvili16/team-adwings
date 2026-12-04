import type { AttendancePayrollReviewSearch } from '#/features/payroll/attendance-payroll.schemas'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'

/** Number of filters that narrow the directory; shown on the collapsed mobile filter panel. */
export function countActiveReviewFilters(
  search: AttendancePayrollReviewSearch,
): number {
  return (
    (search.q.trim() ? 1 : 0) +
    (search.onlyFlagged ? 1 : 0) +
    (search.period !== 'all' ? 1 : 0) +
    (search.week !== undefined ? 1 : 0)
  )
}

/** Explains why the list is empty, naming the narrowest active scope. */
export function describeEmptyDirectory({
  onlyFlagged,
  query,
  hasWeek,
  period,
}: {
  onlyFlagged: boolean
  query: string
  hasWeek: boolean
  period: AttendancePayrollPeriod
}): string {
  if (onlyFlagged) {
    if (hasWeek) return 'არჩეულ კვირაში გადასამოწმებელი ჩანაწერები არ არის'
    if (period !== 'all') {
      return 'არჩეულ პერიოდში გადასამოწმებელი ჩანაწერები არ არის'
    }
    return 'გადასამოწმებელი ჩანაწერები არ არის'
  }
  if (query) return 'შესაბამისი თანამშრომელი არ მოიძებნა'
  return 'ამ თვეში გამოთვლები ჯერ არ არის'
}
