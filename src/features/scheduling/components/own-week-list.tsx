import { IconBuilding, IconHome, IconMoon } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { cn } from '#/lib/utils'
import { formatDuration, shiftMinutes } from '../scheduling.rules'
import { weekdayLabels } from './schedule-week-editor'
import { workLocationLabel } from '../scheduling.content'
import type { WorkingWeek } from '../scheduling.types'

/** One row per weekday; today's row is highlighted and days off stay readable but muted. */
export function OwnWeekList({
  week,
  todayWeekday,
  remoteWeekdays,
}: {
  week: WorkingWeek
  todayWeekday: number
  remoteWeekdays?: Array<number>
}) {
  const ordered = [...week].sort(
    (first, second) => first.weekday - second.weekday,
  )
  return (
    <ul className="divide-y">
      {ordered.map(({ weekday, hours }) => {
        const today = weekday === todayWeekday
        const remote = Boolean(hours && remoteWeekdays?.includes(weekday))
        return (
          <li
            key={weekday}
            aria-current={today ? 'date' : undefined}
            className={cn(
              'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-group-gap px-4 py-3.5',
              today && 'bg-emerald-500/[0.06] dark:bg-emerald-400/[0.06]',
              !hours && !today && 'bg-muted/15 text-muted-foreground',
            )}
          >
            <span className="flex flex-wrap items-center gap-control-gap text-sm font-medium">
              {weekdayLabels[weekday - 1]}
              {today ? <Badge variant="green">დღეს</Badge> : null}
              {hours && remoteWeekdays ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs',
                    remote
                      ? 'bg-sky-500/12 font-medium text-sky-600 ring-1 ring-inset ring-sky-500/20 dark:bg-sky-400/12 dark:text-sky-400 dark:ring-sky-400/20'
                      : 'text-muted-foreground',
                  )}
                >
                  {remote ? (
                    <IconHome className="size-icon-xs" aria-hidden="true" />
                  ) : (
                    <IconBuilding className="size-icon-xs" aria-hidden="true" />
                  )}
                  {workLocationLabel(remote)}
                </span>
              ) : null}
            </span>
            {hours ? (
              <span className="flex flex-col items-end gap-0.5 text-sm font-semibold tabular-nums">
                <span
                  className={cn(
                    today && 'text-emerald-600 dark:text-emerald-400',
                  )}
                >
                  {hours.start} - {hours.end}
                </span>
                <span className="text-caption font-normal">
                  {formatDuration(shiftMinutes(hours))}
                </span>
              </span>
            ) : (
              <span className="text-caption inline-flex items-center gap-1.5">
                <IconMoon className="size-icon-sm" aria-hidden="true" />
                დასვენების დღე
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
