import { cn } from '#/lib/utils'
import { formatAttendanceDuration } from '../attendance.rules'
import { formatAttendanceDate } from '../attendance.presentation'

type WeeklyChartDay = { date: string; label: string; seconds: number }

/** Deterministic one-decimal hours, so SSR and the browser never disagree on ICU separators. */
function formatDayHours(seconds: number) {
  return String(Math.round(seconds / 360) / 10)
}

/**
 * Capsule bars inspired by the 21st.dev Capsule Bars chart: every day has a
 * full-height track, recorded days are hatched and today is the solid accent.
 */
export function AttendanceWeeklyChart({
  days,
  today,
  running,
}: {
  days: WeeklyChartDay[]
  today: string
  running: boolean
}) {
  const maximum = Math.max(1, ...days.map((day) => day.seconds))
  // The busiest day fills its track; any recorded time keeps a visible capsule.
  const fillHeight = (seconds: number) =>
    seconds > 0 ? Math.max(12, (seconds / maximum) * 100) : 0
  return (
    <figure
      aria-label="კვირის განმავლობაში აღრიცხული დრო"
      className="flex min-h-0 flex-1 flex-col"
    >
      <figcaption className="sr-only">კვირის ყოველდღიური განაწილება</figcaption>
      <ol className="grid flex-1 grid-cols-7 gap-1.5 @min-[20rem]/weekly:gap-2.5">
        {days.map((day) => {
          const isToday = day.date === today
          const future = day.date > today
          const description = `${formatAttendanceDate(day.date)}, ${future ? 'მომავალი დღე' : `აღრიცხულია ${formatAttendanceDuration(day.seconds)}`}`
          return (
            <li
              key={day.date}
              aria-label={description}
              title={description}
              className="group/day flex min-w-0 flex-col items-center gap-1.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'h-4 text-xs font-medium tabular-nums',
                  isToday ? 'text-foreground' : 'text-muted-foreground',
                  day.seconds === 0 && 'invisible',
                )}
              >
                {formatDayHours(day.seconds)}
              </span>
              <div
                aria-hidden="true"
                className={cn(
                  // Tracks keep a readable minimum and grow when the dashboard row is taller than the chart.
                  'flex min-h-16 w-full max-w-10 flex-1 items-end overflow-hidden rounded-full @min-[28rem]/weekly:min-h-20',
                  isToday ? 'bg-primary/15' : 'bg-muted/70',
                  future && 'opacity-50',
                )}
              >
                <span
                  className={cn(
                    'w-full rounded-full transition-[height,background-color] duration-500 ease-out motion-reduce:transition-none',
                    isToday
                      ? 'bg-linear-to-t from-primary to-primary/80'
                      : 'bg-primary/20 bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--primary)_45%,transparent)_0_2px,transparent_2px_6px)] group-hover/day:bg-primary/35',
                  )}
                  style={{ height: `${fillHeight(day.seconds)}%` }}
                />
              </div>
              <span
                className={cn(
                  'flex items-center gap-1 text-xs whitespace-nowrap',
                  isToday
                    ? 'font-medium text-primary'
                    : 'text-muted-foreground',
                )}
              >
                {isToday && running ? (
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-primary motion-safe:animate-pulse"
                  />
                ) : null}
                {day.label}
              </span>
            </li>
          )
        })}
      </ol>
    </figure>
  )
}
