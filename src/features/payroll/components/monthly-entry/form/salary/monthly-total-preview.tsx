import { formatSalary } from '#/features/payroll/salary.presentation'
import type { MonthlySource } from '#/features/payroll/monthly.types'
import { previewMonthlyTotalMinor } from '../monthly-entry-form.rules'
import type { MonthlyEntryFormApi } from '../use-monthly-entry-form'

/** Upper bound for a plausible total, matching the 1 000 000 GEL field limits. */
const MAX_TOTAL_MINOR = 100000000

/** Live month total for the draft; hidden while the draft is invalid. */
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
        const total = previewMonthlyTotalMinor({ values, source, paidBase })
        if (total === null) return null
        return (
          <div
            className="flex flex-col gap-1 rounded-2xl border bg-muted/25 p-4 shadow-card"
            aria-live="polite"
          >
            <span className="text-caption">თვის ჯამი</span>
            <strong className="text-metric tabular-nums">
              {total >= 0 && total <= MAX_TOTAL_MINOR
                ? formatSalary({ amountMinor: total })
                : 'გადაამოწმეთ თანხები'}
            </strong>
          </div>
        )
      }}
    </form.Subscribe>
  )
}
