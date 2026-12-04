import type { ReactNode } from 'react'
import { cn } from 'cn'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'

/** One pay band (standard, evening, night, rest day or GPS) with its earned amount and worked time. */
export function BandMetricTile({
  label,
  rateLabel,
  amountMinor,
  seconds,
  needsConfirmation = false,
  footer,
}: {
  label: string
  rateLabel: string
  /** Null when no salary applies or the fixed base still needs confirmation. */
  amountMinor: number | null
  seconds: number
  needsConfirmation?: boolean
  footer?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border bg-card px-2.5 py-2 tabular-nums">
      <div className="flex items-baseline justify-between gap-1">
        <span className="truncate text-[11px] font-medium text-muted-foreground">
          {label}
        </span>
        <span className="shrink-0 text-[10px] text-muted-foreground/80">
          {rateLabel}
        </span>
      </div>
      {amountMinor !== null ? (
        <span
          className={cn(
            'text-sm font-semibold',
            amountMinor === 0 && 'font-medium text-muted-foreground',
          )}
        >
          {formatSalary({ amountMinor })}
        </span>
      ) : needsConfirmation ? (
        <span className="text-xs font-medium text-muted-foreground">
          დასადასტ.
        </span>
      ) : (
        <span className="text-sm text-muted-foreground">-</span>
      )}
      <span className="text-[11px] text-muted-foreground">
        {seconds > 0 ? formatWorkedTime(seconds) : '00:00:00'}
      </span>
      {footer}
    </div>
  )
}
