import type { LivePayrollRow } from './live-payroll.types'

export type LivePayrollBadge = {
  label: string
  variant: 'yellow' | 'orange' | 'green' | 'secondary'
}

/**
 * Status badges of one live salary row, most urgent first. A row without problems is either
 * still accruing (the month is not over) or ready; neither means the amount was paid.
 */
export function livePayrollBadges(
  row: Pick<
    LivePayrollRow,
    | 'needsReviewCount'
    | 'breakdown'
    | 'salaryKind'
    | 'employment'
    | 'adjustments'
  >,
  inProgress: boolean,
): LivePayrollBadge[] {
  const badges: LivePayrollBadge[] = []
  if (row.needsReviewCount > 0)
    badges.push({
      label: `გადასამოწმებელია (${row.needsReviewCount})`,
      variant: 'yellow',
    })
  if (row.employment === 'unknown')
    badges.push({
      label: 'დასაქმების თარიღი არ არის მითითებული',
      variant: 'orange',
    })
  else if (row.salaryKind === null)
    badges.push({ label: 'ხელფასი არ არის განსაზღვრული', variant: 'orange' })
  else if (row.breakdown.fixedBaseNeedsConfirmation)
    badges.push({ label: 'ხელფასი ვერ გამოითვალა', variant: 'orange' })
  if (row.adjustments.undatedCount > 0)
    badges.push({
      label: `თარიღის გარეშე ჩანაწერი (${row.adjustments.undatedCount})`,
      variant: 'orange',
    })
  if (badges.length) return badges
  return [
    inProgress
      ? { label: 'მიმდინარე', variant: 'secondary' }
      : { label: 'მზადაა', variant: 'green' },
  ]
}

/** Why a salary cell has no amount, matching the most specific status badge. */
export function missingSalaryLabel(
  row: Pick<LivePayrollRow, 'breakdown' | 'salaryKind' | 'employment'>,
) {
  if (row.employment === 'unknown') return 'ვერ გამოითვლება'
  if (row.salaryKind === null) return 'არ არის განსაზღვრული'
  if (row.breakdown.fixedBaseNeedsConfirmation) return 'გადასამოწმებელია'
  return undefined
}
