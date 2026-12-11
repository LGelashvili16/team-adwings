import {
  IconAlertTriangle,
  IconCoins,
  IconGift,
  IconStar,
} from '@tabler/icons-react'
import type { Icon } from '@tabler/icons-react'
import { cn } from '#/lib/utils'
import { formatSalary } from '#/features/payroll/salary.presentation'

function Figure({
  icon: FigureIcon,
  label,
  amountMinor,
  sign,
}: {
  icon: Icon
  label: string
  amountMinor: number | null
  /** Shown before a non-zero amount, coloured green for additions and red for deductions. */
  sign?: '+' | '-'
}) {
  const tone = amountMinor && amountMinor > 0 ? sign : undefined
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <FigureIcon
          className={cn(
            'size-icon-sm shrink-0',
            tone === '+' && 'text-badge-green-foreground',
            tone === '-' && 'text-badge-red-foreground',
          )}
          aria-hidden="true"
        />
        <span className="truncate">{label}</span>
      </dt>
      <dd
        className={cn(
          'text-sm leading-tight font-semibold whitespace-nowrap tabular-nums',
          tone === '+' && 'text-badge-green-foreground',
          tone === '-' && 'text-badge-red-foreground',
        )}
      >
        {amountMinor === null
          ? '-'
          : `${tone ?? ''}${formatSalary({ amountMinor })}`}
      </dd>
    </div>
  )
}

/**
 * The month's salary, bonuses, premiums and fines as four compact figures. Bonuses join the
 * manual ones and the automatic rest-day bonus, as on the live salary card on /payroll.
 */
export function SalaryMonthBreakdown({
  salaryMinor,
  bonusMinor,
  premiumMinor,
  fineMinor,
}: {
  salaryMinor: number | null
  bonusMinor: number
  premiumMinor: number
  fineMinor: number
}) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-xl bg-muted/40 px-3 py-2.5">
      <Figure icon={IconCoins} label="ხელფასი" amountMinor={salaryMinor} />
      <Figure
        icon={IconGift}
        label="ბონუსები"
        amountMinor={bonusMinor}
        sign="+"
      />
      <Figure
        icon={IconStar}
        label="პრემიები"
        amountMinor={premiumMinor}
        sign="+"
      />
      <Figure
        icon={IconAlertTriangle}
        label="ჯარიმები"
        amountMinor={fineMinor}
        sign="-"
      />
    </dl>
  )
}
