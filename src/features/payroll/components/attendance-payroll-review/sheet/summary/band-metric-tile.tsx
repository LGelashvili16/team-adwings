import type { ReactNode } from 'react'
import { cn } from 'cn'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'

/**
 * One pay band (standard, evening, night, rest day or GPS) with its earned amount and worked
 * time. Tiles sit edge to edge inside one panel, so an empty band recedes instead of competing.
 */
export function BandMetricTile({
  label,
  rateLabel,
  amountMinor,
  seconds,
  needsConfirmation = false,
  footer,
  className,
}: {
  label: string
  rateLabel: string
  /** Null when no salary applies or the fixed base still needs confirmation. */
  amountMinor: number | null
  seconds: number
  needsConfirmation?: boolean
  footer?: ReactNode
  className?: string
}) {
  const isEmpty = seconds <= 0 && (amountMinor ?? 0) <= 0

  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-0.5 bg-card px-3 py-2.5 tabular-nums',
        className,
      )}
    >
      {/* Long Georgian band names wrap above the rate instead of being cut off. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-caption font-medium">{label}</span>
        <span className="text-caption shrink-0">{rateLabel}</span>
      </div>
      {amountMinor !== null ? (
        <span
          className={cn(
            'text-label font-semibold',
            isEmpty && 'font-normal text-muted-foreground',
          )}
        >
          {formatSalary({ amountMinor })}
        </span>
      ) : needsConfirmation ? (
        <span className="text-label text-muted-foreground">
          დასადასტურებელია
        </span>
      ) : (
        <span className="text-label text-muted-foreground">-</span>
      )}
      <span className={cn('text-caption', !isEmpty && 'text-foreground/75')}>
        {seconds > 0 ? formatWorkedTime(seconds) : '00:00:00'}
      </span>
      {footer}
    </div>
  )
}
