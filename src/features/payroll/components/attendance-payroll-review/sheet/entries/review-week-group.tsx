import type { ReactNode } from 'react'
import { Accordion } from '#/components/ui/accordion'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatCalendarWeekHeading } from '#/features/payroll/attendance-payroll.calendar'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { ReviewDayGroup, ReviewWeekDays } from '../review-sheet.days'
import { ReviewDayRow } from './review-day-row'

/**
 * One calendar week: heading and counts above one grouped list of day rows. Every week has
 * its own accordion, but they share the open day, so only one day in the month is open.
 */
export function ReviewWeekGroupSection({
  week: { group, days },
  expandedDate,
  onExpandedDateChange,
  renderDay,
}: {
  week: ReviewWeekDays
  expandedDate: string | null
  onExpandedDateChange: (date: string | null) => void
  renderDay: (day: ReviewDayGroup) => ReactNode
}) {
  const heading = formatCalendarWeekHeading(group.week)
  const openValue =
    expandedDate && days.some((day) => day.date === expandedDate)
      ? [expandedDate]
      : []

  return (
    <section aria-label={heading} className="flex flex-col gap-2">
      <header className="flex items-end justify-between gap-3 px-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-label font-semibold text-foreground">
            {heading}
          </h3>
          <p className="text-caption flex flex-wrap items-center gap-x-1.5 tabular-nums">
            <span>{days.length} დღე</span>
            {group.needsReviewCount > 0 ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-badge-yellow-foreground">
                  <span
                    className="size-1.5 rounded-full bg-badge-yellow-foreground"
                    aria-hidden="true"
                  />
                  {group.needsReviewCount} გადასამოწმებელი
                </span>
              </>
            ) : null}
          </p>
        </div>
        {group.totalAmountMinor > 0 || group.totalSeconds > 0 ? (
          <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
            {group.totalAmountMinor > 0 ? (
              <span className="text-label font-semibold text-foreground">
                {formatSalary({ amountMinor: group.totalAmountMinor })}
              </span>
            ) : null}
            {group.totalSeconds > 0 ? (
              <span className="text-caption">
                {formatWorkedTime(group.totalSeconds)}
              </span>
            ) : null}
          </div>
        ) : null}
      </header>
      <Accordion
        value={openValue}
        onValueChange={(value: unknown[]) => {
          const [date] = value
          onExpandedDateChange(typeof date === 'string' ? date : null)
        }}
        className="overflow-hidden rounded-2xl border bg-card shadow-card"
      >
        {days.map((day) => (
          <ReviewDayRow key={day.date} day={day}>
            {renderDay(day)}
          </ReviewDayRow>
        ))}
      </Accordion>
    </section>
  )
}
