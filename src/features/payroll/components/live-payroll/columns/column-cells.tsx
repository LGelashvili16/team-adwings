import type { ReactNode } from 'react'
import { cn } from 'cn'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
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

/** A small link that fixes a row's missing setup in place, such as its start date or salary. */
export function RowFixButton({
  pending,
  accessibleName,
  label,
  onClick,
}: {
  pending: boolean
  accessibleName: string
  label: string
  onClick: () => void
}) {
  return (
    <Button
      variant="link"
      size="xs"
      className="h-auto w-fit justify-start p-0 text-left"
      disabled={pending}
      aria-busy={pending}
      aria-label={accessibleName}
      onClick={onClick}
    >
      {label}
      {/* The table sizes columns from their content, so a spinner that appeared only while
          pending would widen this cell and shift every column. Its slot is always reserved. */}
      <span aria-hidden="true" className="inline-flex size-3.5 shrink-0">
        {pending ? <Spinner aria-hidden="true" className="size-3.5" /> : null}
      </span>
    </Button>
  )
}

/**
 * Amount and worked time for one pay band. A null amount renders as `-`, as
 * `emptyLabel` when the reason (such as a fixed rate) is worth showing, or as
 * `emptyAction` when the missing amount can be fixed right here.
 */
export function AmountCell({
  amountMinor,
  seconds,
  emphasis = 'medium',
  emptyLabel,
  emptyAction,
  gapClassName = 'gap-0.5',
  className,
  children,
}: {
  amountMinor: number | null
  seconds: number
  /** Weight for a positive amount; totals use semibold. */
  emphasis?: 'medium' | 'semibold'
  emptyLabel?: string
  emptyAction?: ReactNode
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
      ) : emptyAction ? (
        emptyAction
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
