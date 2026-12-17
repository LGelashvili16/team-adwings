import type { ReactNode } from 'react'
import {
  IconCoins,
  IconGift,
  IconLuggage,
  IconReceiptOff,
  IconStar,
} from '@tabler/icons-react'
import type { Icon } from '@tabler/icons-react'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { cn } from '#/lib/utils'
import { formatSalary } from '../../salary.presentation'
import type { MyLivePayroll } from '../../live-payroll.types'

const money = (amountMinor: number) => formatSalary({ amountMinor })

function AmountTile({
  icon: TileIcon,
  label,
  value,
  tone,
  children,
}: {
  icon: Icon
  label: string
  value: string
  tone?: 'negative'
  children?: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-border/70 bg-muted/25 px-3.5 py-3">
      <dt className="flex items-center gap-2 text-caption font-medium text-muted-foreground">
        <TileIcon className="size-icon-sm shrink-0" aria-hidden="true" />
        {label}
      </dt>
      <dd
        className={cn(
          'text-lg font-semibold tracking-tight tabular-nums',
          tone === 'negative' && 'text-destructive',
        )}
      >
        {value}
      </dd>
      {children ? (
        <dd className="flex flex-col gap-0.5 text-xs text-muted-foreground tabular-nums">
          {children}
        </dd>
      ) : null}
    </div>
  )
}

/**
 * Salary with its hours, then the manual bonus, premium and fine totals. Automatic fixed-salary
 * extras never appear as money here; their hours show as extra worked time under the salary.
 */
export function MyLivePayrollAmounts({ view }: { view: MyLivePayroll }) {
  const fines = view.adjustments.fineMinor
  const trip = view.breakdown
  const tripDays = trip.businessTripDays ?? 0

  return (
    <div className="flex flex-col gap-group-gap">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-3xl leading-none font-semibold tracking-tight tabular-nums sm:text-4xl">
          {view.totalMinor === null ? '-' : money(view.totalMinor)}
        </p>
        <span className="text-caption font-medium">
          {view.totalMinor === null
            ? 'ჯამი ჯერ ვერ გამოითვლება'
            : view.final
              ? 'ჯამი'
              : 'გამომუშავებული ჯამი'}
        </span>
      </div>
      <dl
        className={cn(
          'grid grid-cols-1 gap-control-gap sm:grid-cols-2',
          tripDays > 0 ? 'xl:grid-cols-5' : 'xl:grid-cols-4',
        )}
      >
        <AmountTile
          icon={IconCoins}
          label="ხელფასი"
          value={view.salaryMinor === null ? '-' : money(view.salaryMinor)}
        >
          {view.salaryKind === 'hourly' || view.hasMixedSalaryKinds ? (
            <span>
              ანაზღაურებადი დრო: {formatWorkedTime(view.hourlyPayableSeconds)}
            </span>
          ) : null}
          <span>ნამუშევარი დრო: {formatWorkedTime(view.workedSeconds)}</span>
          {view.extraWorkedSeconds ? (
            <span>
              განრიგზე მეტი: {formatWorkedTime(view.extraWorkedSeconds)}
            </span>
          ) : null}
          {view.travelSeconds > 0 ? (
            <span>
              მათ შორის GPS გზა: {formatWorkedTime(view.travelSeconds)}
            </span>
          ) : null}
        </AmountTile>
        {tripDays > 0 ? (
          // Business trip money beside the salary (docs/business-trips/business-trips-tasks.md).
          <AmountTile
            icon={IconLuggage}
            label="მივლინება"
            value={money(trip.businessTripPayMinor ?? 0)}
          >
            <span>დღეები: {tripDays}</span>
            <span>დღიური: {money(trip.businessTripAllowanceMinor ?? 0)}</span>
            {(trip.businessTripTravelSeconds ?? 0) > 0 ? (
              <span>
                მგზავრობა:{' '}
                {formatWorkedTime(trip.businessTripTravelSeconds ?? 0)}
              </span>
            ) : null}
          </AmountTile>
        ) : null}
        <AmountTile
          icon={IconGift}
          label="ბონუსები"
          value={money(view.adjustments.bonusMinor)}
        />
        <AmountTile
          icon={IconStar}
          label="პრემიები"
          value={money(view.adjustments.premiumMinor)}
        />
        <AmountTile
          icon={IconReceiptOff}
          label="ჯარიმები"
          value={fines > 0 ? `-${money(fines)}` : money(0)}
          tone={fines > 0 ? 'negative' : undefined}
        />
      </dl>
    </div>
  )
}
