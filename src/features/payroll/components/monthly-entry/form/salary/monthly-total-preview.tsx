import { Separator } from '#/components/ui/separator'
import { monthlySalaryLabels } from '#/features/payroll/monthly.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { MonthlySource } from '#/features/payroll/monthly.types'
import { MonthlyAmountBreakdown } from '../../monthly-amount-breakdown'
import { previewMonthlyTotals } from '../monthly-entry-form.rules'
import type { MonthlyEntryFormApi } from '../use-monthly-entry-form'

/** Upper bound for a plausible total, matching the 1 000 000 GEL field limits. */
const MAX_TOTAL_MINOR = 100000000

/**
 * Live month total for the draft, with the salary and adjustment lines it adds
 * up from once the draft has adjustments. Hidden while the draft is invalid.
 */
export function MonthlyTotalPreview({
  form,
  source,
  paidBase,
}: {
  form: MonthlyEntryFormApi
  source: MonthlySource
  paidBase: number | null
}) {
  return (
    <form.Subscribe selector={(state) => state.values}>
      {(values) => {
        const totals = previewMonthlyTotals({ values, source, paidBase })
        if (!totals) return null
        const total = totals.totalMinor
        const plausible = total >= 0 && total <= MAX_TOTAL_MINOR
        const hasAdjustments = Boolean(
          totals.bonusMinor ||
          totals.premiumMinor ||
          totals.compensationMinor ||
          totals.fineMinor,
        )
        return (
          <div
            className="flex flex-col gap-1 rounded-2xl border bg-muted/25 p-4 shadow-card"
            aria-live="polite"
          >
            <span className="text-caption">თვის ჯამი</span>
            <strong className="text-metric tabular-nums">
              {plausible
                ? formatSalary({ amountMinor: total })
                : 'გადაამოწმეთ თანხები'}
            </strong>
            {plausible && hasAdjustments ? (
              <>
                <Separator className="my-2" />
                <MonthlyAmountBreakdown
                  amounts={totals}
                  baseLabel={monthlySalaryLabels.all}
                />
              </>
            ) : null}
          </div>
        )
      }}
    </form.Subscribe>
  )
}
