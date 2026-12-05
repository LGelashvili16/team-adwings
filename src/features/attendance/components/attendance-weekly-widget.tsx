import { IconCalendarCheck, IconChartBar, IconClock } from '@tabler/icons-react'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { ChartStatFlow } from '#/components/charts/chart-stat-flow'
import { cn } from '#/lib/utils'
import { formatAttendanceDuration, startOfWorkWeek } from '../attendance.rules'
import { formatAttendanceDate } from '../attendance.presentation'
import { useElapsedSeconds } from '../hooks/use-elapsed-seconds'
import type { AttendanceOverview } from '../attendance.types'

const weekdayLabels = ['ორ', 'სა', 'ოთ', 'ხუ', 'პა', 'შა', 'კვ']

export function AttendanceWeeklyWidget({
  overview,
  compact,
}: {
  overview: AttendanceOverview
  compact: boolean
}) {
  const monday = startOfWorkWeek(overview.workday.date)
  const running =
    overview.openSession !== null &&
    overview.openSession.workDate >= monday &&
    overview.openSession.workDate <= overview.workday.date
  const elapsed = useElapsedSeconds(
    running,
    undefined,
    undefined,
    `${overview.serverNow}:${overview.openSession?.id ?? 'stopped'}`,
  )
  const seconds = overview.week.seconds + elapsed
  // An existing private query cache may predate this projection. Keep totals visible without inventing daily data.
  const daily = Array.isArray(overview.week.daily) ? overview.week.daily : null
  const days = weekdayLabels.map((label, index) => {
    const value = new Date(`${monday}T12:00:00Z`)
    value.setUTCDate(value.getUTCDate() + index)
    const date = value.toISOString().slice(0, 10)
    return {
      date,
      label,
      seconds:
        (daily?.find((day) => day.date === date)?.seconds ?? 0) +
        (running && overview.openSession?.workDate === date ? elapsed : 0),
    }
  })
  const maximum = Math.max(1, ...days.map((day) => day.seconds))
  // The busiest day fills the bar; any recorded time keeps a visible sliver.
  const barHeight = (daySeconds: number) =>
    daySeconds > 0 ? Math.max(8, (daySeconds / maximum) * 100) : 0
  const late = overview.week.lateSeconds > 0
  return (
    <Card
      size={compact ? 'sm' : 'default'}
      className={cn(
        '@container/weekly h-full rounded-2xl bg-gradient-to-br from-primary/5 via-card to-card',
        !compact && '[--card-spacing:--spacing(5)]',
      )}
    >
      <CardHeader>
        <CardTitle className="text-card-title flex items-center gap-control-gap">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary md:size-9 md:rounded-xl">
            <IconChartBar
              className="size-icon-md md:size-icon-lg"
              aria-hidden="true"
            />
          </span>
          ამ კვირაში
        </CardTitle>
      </CardHeader>
      <CardContent
        className={cn(
          compact
            ? 'grid flex-1 content-between gap-3 @min-[20rem]/weekly:grid-cols-2 @min-[20rem]/weekly:items-center'
            : 'flex flex-1 flex-col gap-4',
        )}
      >
        <div className="flex flex-col">
          <ChartStatFlow
            value={Math.floor(seconds / 60) / 60}
            formatOptions={{ maximumFractionDigits: 1 }}
            suffix=" სთ"
            label="ნამუშევარი დრო"
            valueClassName="text-metric"
          />
        </div>
        {daily ? (
          <figure
            aria-label="კვირის განმავლობაში აღრიცხული დრო"
            className="flex flex-col gap-2"
          >
            <figcaption className="sr-only">
              კვირის ყოველდღიური განაწილება
            </figcaption>
            <ol className="grid grid-cols-7 gap-2">
              {days.map((day) => {
                const today = day.date === overview.workday.date
                const future = day.date > overview.workday.date
                const description = `${formatAttendanceDate(day.date)}, ${future ? 'მომავალი დღე' : `აღრიცხულია ${formatAttendanceDuration(day.seconds)}`}`
                return (
                  <li
                    key={day.date}
                    aria-label={description}
                    title={description}
                    className="flex min-w-0 flex-col items-center gap-2"
                  >
                    <div
                      aria-hidden="true"
                      className={cn(
                        'relative flex w-full max-w-9 items-end overflow-hidden rounded-lg',
                        compact ? 'h-20' : 'h-28',
                        today ? 'bg-badge-green/40' : 'bg-muted/60',
                        future && 'opacity-40',
                      )}
                    >
                      <span
                        className={cn(
                          'w-full rounded-lg transition-[height] duration-500 ease-out motion-reduce:transition-none',
                          today
                            ? 'bg-badge-green-foreground/80'
                            : 'bg-primary/70',
                        )}
                        style={{ height: `${barHeight(day.seconds)}%` }}
                      />
                      {day.seconds === 0 ? (
                        <span className="absolute inset-x-0 bottom-0 h-px bg-border" />
                      ) : null}
                    </div>
                    <span
                      className={cn(
                        'text-xs whitespace-nowrap',
                        today
                          ? 'font-medium text-badge-green-foreground'
                          : 'text-muted-foreground',
                      )}
                    >
                      {day.label}
                    </span>
                  </li>
                )
              })}
            </ol>
          </figure>
        ) : null}
        <dl
          className={cn(
            'grid grid-cols-1 gap-2 @min-[16rem]/weekly:grid-cols-2 @min-[16rem]/weekly:gap-3',
            compact ? '@min-[20rem]/weekly:col-span-2' : 'mt-auto',
          )}
        >
          <div className="flex min-w-0 flex-row items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/40 px-3 py-2 @min-[16rem]/weekly:flex-col @min-[16rem]/weekly:items-stretch @min-[16rem]/weekly:gap-1.5 @min-[16rem]/weekly:p-3">
            <dt className="flex items-center gap-1.5 text-xs leading-snug text-muted-foreground">
              <IconCalendarCheck
                className="size-icon-sm shrink-0"
                aria-hidden="true"
              />
              <span>სამუშაო დღეები</span>
            </dt>
            <dd className="text-base font-semibold whitespace-nowrap tabular-nums @min-[16rem]/weekly:pl-5 @min-[16rem]/weekly:text-lg md:@min-[16rem]/weekly:text-xl">
              {overview.week.days}
            </dd>
          </div>
          <div
            className={cn(
              'flex min-w-0 flex-row items-center justify-between gap-2 rounded-xl border px-3 py-2 @min-[16rem]/weekly:flex-col @min-[16rem]/weekly:items-stretch @min-[16rem]/weekly:gap-1.5 @min-[16rem]/weekly:p-3',
              late
                ? 'border-badge-orange-foreground/10 bg-badge-orange/20'
                : 'border-badge-green-foreground/10 bg-badge-green/20',
            )}
          >
            <dt className="flex items-center gap-1.5 text-xs leading-snug text-muted-foreground">
              <IconClock
                className={cn(
                  'size-icon-sm shrink-0',
                  late
                    ? 'text-badge-orange-foreground'
                    : 'text-badge-green-foreground',
                )}
                aria-hidden="true"
              />
              <span>დაგვიანება</span>
            </dt>
            <dd
              className={cn(
                'text-base font-semibold whitespace-nowrap tabular-nums @min-[16rem]/weekly:pl-5 @min-[16rem]/weekly:text-lg md:@min-[16rem]/weekly:text-xl',
                late
                  ? 'text-badge-orange-foreground'
                  : 'text-badge-green-foreground',
              )}
            >
              {formatAttendanceDuration(overview.week.lateSeconds)}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  )
}
