import { Empty, EmptyHeader, EmptyTitle } from '#/components/ui/empty'
import { monthlyAdjustmentLabels } from '#/features/payroll/monthly.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { MonthlyEntry } from '#/features/payroll/monthly.types'

/** Saved bonuses, premiums and fines of the month's record. */
export function AdjustmentsSummary({
  adjustments,
}: {
  adjustments: MonthlyEntry['adjustments']
}) {
  if (!adjustments.length) {
    return (
      <Empty className="rounded-xl border border-dashed">
        <EmptyHeader>
          <EmptyTitle>დამატებითი ჩანაწერები არ არის</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <dl className="flex flex-col divide-y rounded-2xl border bg-card shadow-card">
      {adjustments.map((item, index) => (
        // Saved adjustments have no id and never reorder while displayed.
        <div key={index} className="flex justify-between gap-3 p-4">
          <dt className="min-w-0 wrap-anywhere">
            {monthlyAdjustmentLabels[item.kind]}
            {item.reason ? (
              <span className="block text-muted-foreground">{item.reason}</span>
            ) : null}
          </dt>
          <dd className="shrink-0 tabular-nums">{formatSalary(item)}</dd>
        </div>
      ))}
    </dl>
  )
}
