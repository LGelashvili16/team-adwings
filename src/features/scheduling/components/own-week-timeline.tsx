import { IconBuilding, IconHome, IconMoon } from '@tabler/icons-react'
import { cn } from '#/lib/utils'
import {
  formatDuration,
  shiftMinutes,
  weeklyTimeline,
} from '../scheduling.rules'
import type { WorkingWeek } from '../scheduling.types'
import { workLocationLabel } from '../scheduling.content'

const shortDays = ['ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ', 'კვი']

/** The agenda supplies the accessible text; this companion visual compares shift positions. */
export function OwnWeekTimeline({
  week,
  todayWeekday,
  remoteWeekdays,
}: {
  week: WorkingWeek
  todayWeekday: number
  remoteWeekdays?: Array<number>
}) {
  const scale = weeklyTimeline(week)
  const ordered = [...week].sort(
    (first, second) => first.weekday - second.weekday,
  )
  return (
    <div aria-hidden="true" className="hidden overflow-x-auto lg:block">
      <div className="min-w-[38rem]">
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b bg-muted/25">
          <span />
          {ordered.map(({ weekday }) => {
            const today = weekday === todayWeekday
            return (
              <div
                key={weekday}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 border-l border-border/60 px-1.5 py-2 text-xs font-medium md:text-sm',
                  today && 'bg-emerald-500/[0.06] dark:bg-emerald-400/[0.06]',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 min-w-10 items-center justify-center rounded-lg px-2 text-xs font-semibold',
                    today
                      ? 'bg-emerald-500/18 text-emerald-700 ring-1 ring-inset ring-emerald-500/35 dark:bg-emerald-400/18 dark:text-emerald-300 dark:ring-emerald-400/35'
                      : 'text-foreground',
                  )}
                >
                  {shortDays[weekday - 1]}
                </span>
                {today ? (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    დღეს
                  </span>
                ) : null}
              </div>
            )
          })}
        </div>
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
          <div className="relative my-4 h-80">
            {scale.ticks.map((tick) => (
              <span
                key={tick}
                style={{
                  top: `${((tick - scale.start) / (scale.end - scale.start)) * 100}%`,
                }}
                className="text-caption absolute right-2.5 -translate-y-1/2 tabular-nums"
              >
                {String(tick / 60).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          {ordered.map(({ weekday, hours }) => {
            const today = weekday === todayWeekday
            const remote = Boolean(
              hours && remoteWeekdays?.includes(weekday),
            )
            const shortShift =
              hours !== null &&
              shiftMinutes(hours) / (scale.end - scale.start) < 0.3
            return (
              <div
                key={weekday}
                className={cn(
                  'border-l border-border/60 px-1.5',
                  today && 'bg-emerald-500/[0.04] dark:bg-emerald-400/[0.04]',
                  !hours && !today && 'bg-muted/15',
                )}
              >
                <div className="relative my-4 h-80">
                  {scale.ticks.map((tick) => (
                    <div
                      key={tick}
                      className="absolute -right-1.5 -left-1.5 border-t border-dashed border-border/50"
                      style={{
                        top: `${((tick - scale.start) / (scale.end - scale.start)) * 100}%`,
                      }}
                    />
                  ))}
                  {hours ? (
                    <div
                      className={cn(
                        'absolute inset-x-0 flex flex-col justify-between rounded-xl border tabular-nums transition-colors',
                        shortShift ? 'p-0' : 'overflow-hidden px-2 py-2.5',
                        today
                          ? 'border-emerald-500/35 bg-emerald-500/12 text-foreground shadow-sm dark:border-emerald-400/35 dark:bg-emerald-400/12'
                          : remote
                            ? 'border-sky-500/30 bg-sky-500/10 text-foreground dark:border-sky-400/30 dark:bg-sky-400/10'
                            : 'border-border/80 bg-muted/45 text-foreground dark:bg-muted/35',
                      )}
                      data-compact={shortShift}
                      style={{
                        top: `${scale.position(hours.start)}%`,
                        height: `${scale.position(hours.end) - scale.position(hours.start)}%`,
                      }}
                    >
                      <div
                        className={cn(
                          'flex flex-col items-start gap-1.5',
                          shortShift &&
                            'absolute inset-x-0 top-full pt-2 text-foreground',
                          shortShift &&
                            scale.position(hours.start) > 50 &&
                            'top-auto bottom-full pt-0 pb-2',
                        )}
                      >
                        <span className="text-sm font-semibold whitespace-nowrap">
                          {hours.start}
                        </span>
                        {shortShift ? (
                          <span className="text-caption whitespace-nowrap">
                            {hours.end}
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            'rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
                            today
                              ? 'bg-emerald-500/18 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                              : remote
                                ? 'bg-sky-500/15 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300'
                                : 'bg-background/80 text-muted-foreground',
                          )}
                        >
                          {formatDuration(shiftMinutes(hours))}
                        </span>
                      </div>
                      {!shortShift ? (
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-caption font-medium whitespace-nowrap">
                            {hours.end}
                          </span>
                          {remoteWeekdays ? (
                            <span
                              title={workLocationLabel(remote)}
                              className={cn(
                                'flex size-5 shrink-0 items-center justify-center rounded-md',
                                remote
                                  ? 'bg-sky-500/15 text-sky-600 dark:bg-sky-400/15 dark:text-sky-400'
                                  : 'text-muted-foreground/70',
                              )}
                            >
                              {remote ? (
                                <IconHome className="size-icon-xs" />
                              ) : (
                                <IconBuilding className="size-icon-xs" />
                              )}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                      <span className="flex size-9 items-center justify-center rounded-xl border border-border/60 bg-card/80 text-muted-foreground">
                        <IconMoon className="size-icon-md" />
                      </span>
                      <span className="text-caption">დასვენება</span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        {remoteWeekdays ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t bg-muted/15 px-4 py-2.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-emerald-500 dark:bg-emerald-400" />
              დღეს
            </span>
            <span className="inline-flex items-center gap-1.5">
              <IconBuilding className="size-icon-xs opacity-75" />
              {workLocationLabel(false)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-sky-600 dark:text-sky-400">
              <IconHome className="size-icon-xs" />
              {workLocationLabel(true)}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  )
}
