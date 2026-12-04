import type { ReactNode } from 'react'
import { Badge } from '#/components/ui/badge'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatCalendarWeekHeading } from '#/features/payroll/attendance-payroll.calendar'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { ReviewWeekEntry, ReviewWeekGroup } from '../review-sheet.filters'

/** One calendar week of entries with its record count, review count and totals. */
export function ReviewWeekGroupSection({
  group,
  renderEntry,
}: {
  group: ReviewWeekGroup
  renderEntry: (entry: ReviewWeekEntry) => ReactNode
}) {
  const heading = formatCalendarWeekHeading(group.week)

  return (
    <section aria-label={heading} className="flex flex-col gap-2.5">
      <header className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-semibold text-foreground">{heading}</h3>
          <span className="text-xs text-muted-foreground tabular-nums">
            {group.entries.length} ჩანაწერი
          </span>
          {group.needsReviewCount > 0 ? (
            <Badge variant="yellow">
              {group.needsReviewCount} გადასამოწმებელი
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-xs tabular-nums">
          {group.totalSeconds > 0 ? (
            <span className="text-muted-foreground">
              {formatWorkedTime(group.totalSeconds)}
            </span>
          ) : null}
          {group.totalAmountMinor > 0 ? (
            <span className="font-semibold text-foreground">
              {formatSalary({ amountMinor: group.totalAmountMinor })}
            </span>
          ) : null}
        </div>
      </header>
      <div className="flex flex-col gap-2.5">
        {group.entries.map(renderEntry)}
      </div>
    </section>
  )
}
