import { cn } from 'cn'
import {
  GEORGIAN_WEEKDAYS_SHORT,
  formatGeorgianWeekdayDate,
  resolveReviewDateRange,
} from '#/features/payroll/attendance-payroll.calendar'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollPeriod,
} from '#/features/payroll/attendance-payroll.types'
import { formatCompactHoursMinutes } from '../review-sheet.summary'
import { DayStatusDot } from './week-day-strip'

/** Spoken summary of a day cell, since the dot alone carries its state visually. */
function describeDay(
  date: string,
  day: AttendancePayrollDailySummary | undefined,
) {
  const parts = [formatGeorgianWeekdayDate(date)]
  if (day && day.needsReviewCount > 0)
    parts.push(`${day.needsReviewCount} გადასამოწმებელი`)
  else if (day?.fulfilledShift) parts.push('სრული ცვლა')
  if (day && day.totalWorkedSeconds > 0)
    parts.push(formatCompactHoursMinutes(day.totalWorkedSeconds))
  else if (day?.scheduleKind === 'day_off') parts.push('დასვენების დღე')
  return parts.join(', ')
}

const legend = [
  { tone: 'bg-badge-yellow-foreground', label: 'გადასამოწმებელი' },
  { tone: 'bg-badge-green-foreground', label: 'სრული ცვლა' },
  { tone: 'bg-badge-blue-foreground', label: 'დასვენების დღეს ნამუშევარი' },
] as const

/**
 * The month at a glance for the whole month or a half: a dot marks each day's state, so the
 * reviewer sees where the work is before scrolling. Pressing a day narrows the sheet to it;
 * days outside the chosen half stay visible but cannot be picked.
 */
export function MonthDayCalendar({
  month,
  period,
  weeks,
  dailyByDate,
  selectedDate,
  onToggleDate,
}: {
  month: string
  period: AttendancePayrollPeriod
  weeks: readonly CalendarWeek[]
  dailyByDate: ReadonlyMap<string, AttendancePayrollDailySummary>
  selectedDate: string | null
  onToggleDate: (date: string) => void
}) {
  const range = resolveReviewDateRange(month, period)

  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-7 gap-1" aria-hidden="true">
        {GEORGIAN_WEEKDAYS_SHORT.map((weekday) => (
          <span key={weekday} className="text-caption text-center font-medium">
            {weekday}
          </span>
        ))}
      </div>
      <div
        role="group"
        aria-label="თვის დღეების არჩევა"
        className="grid grid-cols-7 gap-1"
      >
        {weeks.flatMap((week) =>
          week.days.map((slot) => {
            if (!slot.date || slot.dayOfMonth === null) {
              return (
                <span
                  key={`${week.weekNumber}:${slot.weekdayIndex}`}
                  aria-hidden="true"
                />
              )
            }
            const { date } = slot
            const day = dailyByDate.get(date)
            const inPeriod = date >= range.startDate && date <= range.endDate
            const selected = selectedDate === date
            return (
              <button
                key={date}
                type="button"
                disabled={!inPeriod}
                aria-pressed={selected}
                aria-label={describeDay(date, day)}
                onClick={() => onToggleDate(date)}
                // Calendar cells stay borderless like a month view; only the picked day gets a surface.
                className={cn(
                  'flex h-9 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg text-xs tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default disabled:opacity-35',
                  selected
                    ? 'bg-primary text-primary-foreground shadow-control-raised'
                    : 'hover:bg-muted/70 disabled:hover:bg-transparent',
                  !selected &&
                    ((day?.totalWorkedSeconds ?? 0) > 0 ||
                    (day?.needsReviewCount ?? 0) > 0
                      ? 'font-semibold text-foreground'
                      : 'text-muted-foreground'),
                )}
              >
                <span>{slot.dayOfMonth}</span>
                <span className="flex h-1.5 items-center" aria-hidden="true">
                  <DayStatusDot
                    day={day}
                    hasReview={(day?.needsReviewCount ?? 0) > 0}
                    hasWork={(day?.totalWorkedSeconds ?? 0) > 0}
                  />
                </span>
              </button>
            )
          }),
        )}
      </div>
      <ul className="text-caption flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5">
        {legend.map(({ tone, label }) => (
          <li key={label} className="inline-flex items-center gap-1.5">
            <span
              className={cn('size-1.5 rounded-full', tone)}
              aria-hidden="true"
            />
            {label}
          </li>
        ))}
      </ul>
    </div>
  )
}
