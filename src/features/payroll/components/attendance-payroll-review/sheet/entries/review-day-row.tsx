import type { ReactNode } from 'react'
import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Badge } from '#/components/ui/badge'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatGeorgianWeekdayDate } from '#/features/payroll/attendance-payroll.calendar'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { ReviewDayGroup } from '../review-sheet.days'

/** DOM id of a day row, so keyboard steps and session links can scroll to it. */
export function reviewDayRowId(date: string) {
  return `review-day-${date}`
}

/**
 * One day of the month as a single row: the date, what kinds of pay it holds, whether anything
 * waits and the day's time and amount. Opening it shows the day's cards; the week's accordion
 * keeps one day open at a time so the reviewer works through days one by one.
 */
export function ReviewDayRow({
  day,
  children,
}: {
  day: ReviewDayGroup
  /** The day's cards, rendered only while the row is open. */
  children: ReactNode
}) {
  const waiting = day.needsReviewCount > 0
  return (
    <AccordionItem
      value={day.date}
      id={reviewDayRowId(day.date)}
      // The toolbar sticks to the top of the sheet from `sm` up; keep the row below it.
      className="scroll-mt-3 border-border/70 sm:scroll-mt-32"
    >
      <AccordionTrigger className="items-center gap-3 rounded-none px-3.5 py-3 transition-colors hover:bg-muted/40 hover:no-underline focus-visible:border-transparent focus-visible:ring-inset aria-expanded:bg-muted/30">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-label font-semibold text-foreground">
            {formatGeorgianWeekdayDate(day.date)}
          </span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
            {waiting ? (
              <Badge variant="yellow">
                {day.needsReviewCount} გადასამოწმებელი
              </Badge>
            ) : null}
            <span className="text-caption min-w-0 truncate font-normal">
              {day.kindLabels.join(' · ')}
            </span>
          </span>
        </span>
        {day.amountMinor > 0 || day.workedSeconds > 0 ? (
          <span className="flex shrink-0 flex-col items-end gap-0.5 text-right tabular-nums">
            {/* A fixed salary pays most days through the base, so only extra pay shows an amount. */}
            {day.amountMinor > 0 ? (
              <span className="text-label font-semibold text-foreground">
                {formatSalary({ amountMinor: day.amountMinor })}
              </span>
            ) : null}
            {day.workedSeconds > 0 ? (
              <span className="text-caption font-normal">
                {formatWorkedTime(day.workedSeconds)}
              </span>
            ) : null}
          </span>
        ) : null}
      </AccordionTrigger>
      <AccordionContent className="flex flex-col gap-3 border-t border-border/60 bg-muted/25 p-3 sm:p-3.5 [&_a]:no-underline [&_p:not(:last-child)]:mb-0">
        {children}
      </AccordionContent>
    </AccordionItem>
  )
}
