import type { ReactNode } from 'react'
import { cn } from 'cn'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'

/** Column title with a muted second line for the time window, rate or range. */
export function TwoLineHeader({
  title,
  subtitle,
  mutedTitle = false,
}: {
  title: string
  subtitle: ReactNode
  mutedTitle?: boolean
}) {
  return (
    <div className="flex flex-col leading-tight">
      <span className={mutedTitle ? 'text-muted-foreground' : undefined}>
        {title}
      </span>
      <span className="text-xs font-normal text-muted-foreground tabular-nums">
        {subtitle}
      </span>
    </div>
  )
}

/** Small muted note line under a cell's amount. */
export function CellNote({ children }: { children: ReactNode }) {
  return <span className="text-xs text-muted-foreground">{children}</span>
}

/**
 * Amount and worked time for one pay band. A null amount renders as `-`, or
 * as `emptyLabel` when the reason (such as a fixed rate) is worth showing.
 */
export function AmountCell({
  amountMinor,
  seconds,
  emphasis = 'medium',
  emptyLabel,
  gapClassName = 'gap-0.5',
  className,
  children,
}: {
  amountMinor: number | null
  seconds: number
  /** Weight for a positive amount; totals use semibold. */
  emphasis?: 'medium' | 'semibold'
  emptyLabel?: string
  gapClassName?: string
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={cn('flex flex-col tabular-nums', gapClassName, className)}>
      {amountMinor !== null ? (
        <span
          className={
            amountMinor > 0
              ? emphasis === 'semibold'
                ? 'font-semibold'
                : 'font-medium'
              : 'text-muted-foreground'
          }
        >
          {formatSalary({ amountMinor })}
        </span>
      ) : emptyLabel ? (
        <CellNote>{emptyLabel}</CellNote>
      ) : (
        <span className="text-muted-foreground">-</span>
      )}
      {seconds > 0 ? <CellNote>{formatWorkedTime(seconds)}</CellNote> : null}
      {children}
    </div>
  )
}
