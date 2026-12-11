import { IconAlertTriangle, IconGift } from '@tabler/icons-react'
import { cn } from '#/lib/utils'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { SalaryAdjustmentSummary } from '../dashboard-widgets.rules'

/** Rewards and fines of the latest statement as two compact figures split by a hairline. */
export function SalaryStatementBreakdown({
  summary,
}: {
  summary: SalaryAdjustmentSummary
}) {
  const hasRewards = summary.rewardsMinor > 0
  const hasFine = summary.fineMinor > 0
  const bothRewards = summary.bonusMinor > 0 && summary.premiumMinor > 0
  const rewardsLabel = bothRewards
    ? 'ბონუსი / პრემია'
    : summary.premiumMinor > 0
      ? 'პრემია'
      : 'ბონუსი'

  return (
    <dl className="grid grid-cols-2 divide-x divide-border/60 rounded-xl bg-muted/40 py-2.5">
      <div className="flex min-w-0 flex-col gap-1 px-3">
        <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <IconGift
            className={cn(
              'size-icon-sm shrink-0',
              hasRewards && 'text-badge-green-foreground',
            )}
            aria-hidden="true"
          />
          <span className="truncate">{rewardsLabel}</span>
        </dt>
        <dd
          className={cn(
            'text-sm leading-tight font-semibold whitespace-nowrap tabular-nums md:text-base',
            hasRewards ? 'text-badge-green-foreground' : 'text-foreground',
          )}
        >
          {hasRewards ? '+' : ''}
          {formatSalary({ amountMinor: summary.rewardsMinor })}
        </dd>
        {bothRewards ? (
          <dd className="text-caption truncate tabular-nums">
            {formatSalary({ amountMinor: summary.bonusMinor })} +{' '}
            {formatSalary({ amountMinor: summary.premiumMinor })}
          </dd>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-1 px-3">
        <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <IconAlertTriangle
            className={cn(
              'size-icon-sm shrink-0',
              hasFine && 'text-badge-red-foreground',
            )}
            aria-hidden="true"
          />
          <span className="truncate">ჯარიმა</span>
        </dt>
        <dd
          className={cn(
            'text-sm leading-tight font-semibold whitespace-nowrap tabular-nums md:text-base',
            hasFine ? 'text-badge-red-foreground' : 'text-foreground',
          )}
        >
          {hasFine ? '-' : ''}
          {formatSalary({ amountMinor: summary.fineMinor })}
        </dd>
      </div>
    </dl>
  )
}
