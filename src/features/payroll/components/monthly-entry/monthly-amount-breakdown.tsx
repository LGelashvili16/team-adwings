import { monthlyAdjustmentColumns } from '#/features/payroll/monthly.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { PaymentAmounts } from '#/features/payroll/monthly.types'

/**
 * Lines that make up a month total: the salary first, then each non-zero
 * adjustment subtotal. Fines are shown as deductions.
 */
export function MonthlyAmountBreakdown({
  amounts,
  baseLabel,
}: {
  amounts: Omit<PaymentAmounts, 'totalMinor'>
  /** Label of the salary line; omitted when the record has no salary yet. */
  baseLabel?: string
}) {
  const lines = [
    ...(baseLabel
      ? [{ label: baseLabel, amountMinor: amounts.baseMinor, deduction: false }]
      : []),
    ...monthlyAdjustmentColumns.flatMap(([key, label]) =>
      amounts[key]
        ? [{ label, amountMinor: amounts[key], deduction: key === 'fineMinor' }]
        : [],
    ),
  ]
  return (
    <dl className="grid w-full grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
      {lines.map(({ label, amountMinor, deduction }) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd
            className={
              deduction
                ? 'text-right text-destructive tabular-nums'
                : 'text-right tabular-nums'
            }
          >
            {deduction ? '− ' : null}
            {formatSalary({ amountMinor })}
          </dd>
        </div>
      ))}
    </dl>
  )
}
