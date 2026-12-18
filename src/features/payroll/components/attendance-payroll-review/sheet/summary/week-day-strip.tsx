import { cn } from 'cn'
import {
  GEORGIAN_WEEKDAYS_SHORT,
  formatGeorgianWeekdayDate,
} from '#/features/payroll/attendance-payroll.calendar'
import type {
  CalendarWeek,
  CalendarWeekDay,
} from '#/features/payroll/attendance-payroll.calendar'
import type { AttendancePayrollDailySummary } from '#/features/payroll/attendance-payroll.types'
import { formatSalary } from '#/features/payroll/salary.presentation'
import { formatCompactHoursMinutes } from '../review-sheet.summary'

/** Monday-Sunday day toggles for the selected week; pressing a day narrows the sheet to it. */
export function WeekDayStrip({
  week,
  dailyByDate,
  selectedDate,
  onToggleDate,
}: {
  week: CalendarWeek
  dailyByDate: ReadonlyMap<string, AttendancePayrollDailySummary>
  selectedDate: string | null
  onToggleDate: (date: string) => void
}) {
  return (
    <div
      role="group"
      aria-label="კვირის დღეების არჩევა"
      className="grid grid-cols-7 gap-1 pt-0.5"
    >
      {week.days.map((slot) =>
        slot.date ? (
          <WeekDayButton
            key={slot.date}
            slot={slot}
            date={slot.date}
            day={dailyByDate.get(slot.date)}
            selected={selectedDate === slot.date}
            onToggle={onToggleDate}
          />
        ) : (
          <OutsideMonthSlot key={slot.weekdayIndex} slot={slot} />
        ),
      )}
    </div>
  )
}

/** Placeholder for weekdays that fall in the previous or next month. */
function OutsideMonthSlot({ slot }: { slot: CalendarWeekDay }) {
  return (
    <div
      className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/50 px-1 py-1.5 text-center opacity-45"
      aria-hidden="true"
    >
      <span className="text-[10px] text-muted-foreground">
        {GEORGIAN_WEEKDAYS_SHORT[slot.weekdayIndex]}
      </span>
      <span className="text-xs text-muted-foreground">·</span>
    </div>
  )
}

/** Surface of a day toggle; shared with the month calendar. */
export function dayButtonTone({
  selected,
  hasReview,
  hasWork,
}: {
  selected: boolean
  hasReview: boolean
  hasWork: boolean
}): string {
  if (selected) {
    return 'border-primary bg-primary/15 ring-1 ring-primary/35 dark:bg-primary/20'
  }
  if (hasReview) {
    return 'border-badge-yellow-foreground/45 bg-card hover:border-primary/45 hover:bg-primary/10 dark:hover:bg-primary/15'
  }
  if (hasWork) {
    return 'border-border bg-card hover:border-primary/45 hover:bg-primary/10 dark:hover:bg-primary/15'
  }
  return 'border-border/50 bg-muted/20 text-muted-foreground hover:border-primary/35 hover:bg-primary/8 dark:hover:bg-primary/12'
}

/** Review takes precedence over a fulfilled shift, which takes precedence over paid rest-day work. */
export function DayStatusDot({
  day,
  hasReview,
  hasWork,
}: {
  day: AttendancePayrollDailySummary | undefined
  hasReview: boolean
  hasWork: boolean
}) {
  const tone = hasReview
    ? 'bg-badge-yellow-foreground'
    : day?.fulfilledShift
      ? 'bg-badge-green-foreground'
      : day?.scheduleKind === 'day_off' && hasWork
        ? 'bg-badge-blue-foreground'
        : null
  if (!tone) return null
  return (
    <span className={cn('size-1.5 rounded-full', tone)} aria-hidden="true" />
  )
}

function WeekDayButton({
  slot,
  date,
  day,
  selected,
  onToggle,
}: {
  slot: CalendarWeekDay
  date: string
  day: AttendancePayrollDailySummary | undefined
  selected: boolean
  onToggle: (date: string) => void
}) {
  const workedSeconds = day?.totalWorkedSeconds ?? 0
  const hasWork = workedSeconds > 0
  const hasReview = (day?.needsReviewCount ?? 0) > 0
  const isRest = day?.scheduleKind === 'day_off'

  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={formatGeorgianWeekdayDate(date)}
      onClick={() => onToggle(date)}
      className={cn(
        'flex cursor-pointer flex-col items-center gap-0.5 rounded-lg border px-1 py-1.5 text-center tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        dayButtonTone({ selected, hasReview, hasWork }),
      )}
    >
      <div className="flex items-center gap-1">
        <span className="text-[10px] font-medium text-muted-foreground">
          {GEORGIAN_WEEKDAYS_SHORT[slot.weekdayIndex]}
        </span>
        <span className="text-[11px] font-semibold text-foreground">
          {slot.dayOfMonth}
        </span>
        <DayStatusDot day={day} hasReview={hasReview} hasWork={hasWork} />
      </div>
      <span
        className={cn(
          'text-[11px] leading-tight',
          hasWork ? 'font-medium text-foreground' : 'text-muted-foreground',
        )}
      >
        {hasWork
          ? formatCompactHoursMinutes(workedSeconds)
          : isRest
            ? 'დასვ.'
            : '-'}
      </span>
      {day && day.earnedMinor > 0 ? (
        <span className="max-w-full truncate text-[10px] text-muted-foreground">
          {formatSalary({ amountMinor: day.earnedMinor })}
        </span>
      ) : null}
    </button>
  )
}
