import type { ReactNode } from 'react'
import { cn } from 'cn'
import { formatGeorgianWeekdayDate } from '#/features/payroll/attendance-payroll.calendar'

/** Shared bordered card used for both reviewable items and plain worked days. */
export function ReviewEntryCard({
  borderClassName,
  children,
}: {
  /** Status-specific border tone. */
  borderClassName: string
  children: ReactNode
}) {
  return (
    <article
      className={cn(
        'flex flex-col gap-2.5 rounded-2xl border bg-card p-3.5 shadow-card transition-colors',
        borderClassName,
      )}
    >
      {children}
    </article>
  )
}

/** Card heading row: date and badges on the left, amount and time summary on the right. */
export function ReviewEntryCardHeader({
  date,
  badges,
  description,
  aside,
}: {
  date: string
  badges: ReactNode
  description?: ReactNode
  aside: ReactNode
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-semibold text-foreground">
            {formatGeorgianWeekdayDate(date)}
          </h4>
          {badges}
        </div>
        {description}
      </div>
      <div className="shrink-0 text-right tabular-nums">{aside}</div>
    </div>
  )
}
