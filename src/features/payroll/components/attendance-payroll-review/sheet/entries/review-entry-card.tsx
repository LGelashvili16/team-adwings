import type { ReactNode } from 'react'
import { cn } from 'cn'
import { formatGeorgianWeekdayDate } from '#/features/payroll/attendance-payroll.calendar'

/** Shared bordered card used for both reviewable items and plain worked days. */
export function ReviewEntryCard({
  date,
  borderClassName,
  children,
}: {
  /** Day of the card; links between the parts of an overnight session move focus here. */
  date: string
  /** Status-specific border tone. */
  borderClassName: string
  children: ReactNode
}) {
  return (
    <article
      data-review-date={date}
      tabIndex={-1}
      className={cn(
        'flex scroll-my-4 flex-col gap-2.5 rounded-2xl border bg-card p-3.5 shadow-card transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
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
