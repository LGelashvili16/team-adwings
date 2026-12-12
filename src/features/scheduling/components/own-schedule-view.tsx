import { useQuery } from '@tanstack/react-query'
import {
  IconBuilding,
  IconCalendarWeek,
  IconClock,
  IconHome,
  IconMoon,
  IconSunrise,
  IconSunset2,
} from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'
import { ownScheduleOptions } from '../scheduling.queries'
import {
  formatDuration,
  isoWeekday,
  shiftMinutes,
  weeklyMinutes,
  worksRemotely,
} from '../scheduling.rules'
import { workLocationLabel } from '../scheduling.content'
import { OwnWeekList } from './own-week-list'
import { OwnWeekTimeline } from './own-week-timeline'
import { WorkLocationOverrides } from './work-location-overrides'
import { formatAttendanceDate } from '#/features/attendance/attendance.presentation'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

export function OwnScheduleView({ actorId }: { actorId: string }) {
  const query = useQuery(ownScheduleOptions(actorId))
  const schedule = query.data?.ok ? query.data.value : null

  if (query.isPending)
    return (
      <div role="status" aria-busy="true" aria-label="განრიგი იტვირთება">
        <div
          aria-hidden="true"
          className="grid gap-group-gap xl:grid-cols-[16.5rem_minmax(0,1fr)]"
        >
          <Skeleton className="h-80 rounded-2xl xl:h-[32rem]" />
          <Skeleton className="h-[32rem] rounded-2xl" />
        </div>
      </div>
    )
  if (!schedule)
    return (
      <LoadErrorAlert
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
      >
        განრიგის ჩატვირთვა ვერ მოხერხდა. განაახლეთ გვერდი ან სცადეთ მოგვიანებით.
      </LoadErrorAlert>
    )
  if (!schedule.week)
    return (
      <Alert variant="info" role="note">
        <AlertDescription>
          თქვენი სამუშაო განრიგი ჯერ არ არის განსაზღვრული. მიმართეთ
          ადმინისტრატორს.
        </AlertDescription>
      </Alert>
    )

  const todayWeekday = isoWeekday(schedule.today)
  const todayHours = schedule.week.find(
    (day) => day.weekday === todayWeekday,
  )?.hours
  const workingDays = schedule.week.filter((day) => day.hours).length
  const { workLocations } = schedule
  const todayRemote =
    workLocations !== undefined && worksRemotely(schedule.today, workLocations)

  return (
    <div className="grid min-w-0 items-stretch gap-group-gap xl:grid-cols-[16.5rem_minmax(0,1fr)]">
      <Card className="relative flex h-full flex-col gap-0 overflow-hidden rounded-2xl py-0">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-12 size-56 rounded-full bg-emerald-500/10 blur-3xl dark:bg-emerald-400/12"
        />
        <CardHeader className="relative flex flex-1 flex-col justify-between gap-group-gap p-4 md:p-5">
          <div className="flex w-full flex-col gap-2">
            <div className="flex items-center justify-between gap-control-gap">
              <CardTitle className="text-card-title flex items-center gap-control-gap">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 ring-1 ring-inset ring-emerald-500/20 md:size-9 md:rounded-xl dark:bg-emerald-400/12 dark:text-emerald-400 dark:ring-emerald-400/20">
                  {todayHours ? (
                    <IconClock
                      className="size-icon-md md:size-icon-lg"
                      aria-hidden="true"
                    />
                  ) : (
                    <IconMoon
                      className="size-icon-md md:size-icon-lg"
                      aria-hidden="true"
                    />
                  )}
                </span>
                დღეს
              </CardTitle>
              <Badge variant={todayHours ? 'green' : 'secondary'}>
                {todayHours ? 'სამუშაო დღე' : 'დასვენება'}
              </Badge>
            </div>
            <time
              dateTime={schedule.today}
              className="text-caption tabular-nums md:text-sm"
            >
              {formatAttendanceDate(schedule.today)}
            </time>
          </div>

          {todayHours ? (
            <dl className="grid w-full grid-cols-1 gap-control-gap sm:grid-cols-2 xl:grid-cols-1">
              <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/25 p-3.5">
                <dt className="flex items-center gap-control-gap text-xs font-medium text-muted-foreground">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-emerald-500/12 text-emerald-600 ring-1 ring-inset ring-emerald-500/20 dark:bg-emerald-400/12 dark:text-emerald-400 dark:ring-emerald-400/20">
                    <IconSunrise className="size-icon-sm" aria-hidden="true" />
                  </span>
                  დაწყება
                </dt>
                <dd className="text-2xl font-semibold tracking-tight tabular-nums md:text-3xl">
                  {todayHours.start}
                </dd>
              </div>
              <div className="flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/25 p-3.5">
                <dt className="flex items-center gap-control-gap text-xs font-medium text-muted-foreground">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-sky-500/12 text-sky-600 ring-1 ring-inset ring-sky-500/20 dark:bg-sky-400/12 dark:text-sky-400 dark:ring-sky-400/20">
                    <IconSunset2 className="size-icon-sm" aria-hidden="true" />
                  </span>
                  დასრულება
                </dt>
                <dd className="text-2xl font-semibold tracking-tight tabular-nums md:text-3xl">
                  {todayHours.end}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="flex w-full flex-col items-center gap-2.5 rounded-xl border border-dashed bg-muted/20 px-4 py-7 text-center">
              <span className="flex size-10 items-center justify-center rounded-xl bg-muted/80 text-muted-foreground ring-1 ring-inset ring-border/70">
                <IconMoon className="size-icon-lg" aria-hidden="true" />
              </span>
              <p className="text-section-title">დღეს ისვენებთ</p>
            </div>
          )}

          {todayHours ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-control-gap rounded-xl border border-border/60 bg-muted/20 px-3 py-2.5 text-xs">
              <span className="text-muted-foreground tabular-nums">
                დაგეგმილია{' '}
                <strong className="font-semibold text-foreground">
                  {formatDuration(shiftMinutes(todayHours))}
                </strong>
              </span>
              {workLocations ? (
                <span
                  className={
                    todayRemote
                      ? 'inline-flex items-center gap-1 rounded-md bg-sky-500/12 px-2 py-0.5 font-medium text-sky-600 ring-1 ring-inset ring-sky-500/20 dark:bg-sky-400/12 dark:text-sky-400 dark:ring-sky-400/20'
                      : 'inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 font-medium text-muted-foreground'
                  }
                >
                  {todayRemote ? (
                    <IconHome className="size-icon-xs" aria-hidden="true" />
                  ) : (
                    <IconBuilding className="size-icon-xs" aria-hidden="true" />
                  )}
                  {workLocationLabel(todayRemote)}
                </span>
              ) : null}
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-3 border-t bg-muted/15 p-4 md:p-5">
          <h2 className="text-label text-muted-foreground">კვირის მიმოხილვა</h2>
          <dl className="grid grid-cols-2 gap-control-gap">
            <div className="flex flex-col gap-1 rounded-xl border border-border/70 bg-card p-3">
              <dt className="text-caption">სამუშაო დღე</dt>
              <dd className="text-xl font-semibold tracking-tight tabular-nums md:text-2xl">
                {workingDays}
              </dd>
            </div>
            <div className="flex flex-col gap-1 rounded-xl border border-border/70 bg-card p-3">
              <dt className="text-caption">სამუშაო დრო</dt>
              <dd className="text-lg font-semibold tracking-tight text-emerald-600 tabular-nums md:text-xl dark:text-emerald-400">
                {formatDuration(weeklyMinutes(schedule.week))}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card className="min-w-0 gap-0 overflow-hidden rounded-2xl py-0">
        <CardHeader className="flex flex-wrap items-center justify-between gap-control-gap border-b p-4 md:p-5">
          <CardTitle className="text-card-title flex items-center gap-control-gap">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground md:size-9 md:rounded-xl">
              <IconCalendarWeek
                className="size-icon-md md:size-icon-lg"
                aria-hidden="true"
              />
            </span>
            <h2>სამუშაო კვირა</h2>
          </CardTitle>
          <Badge variant="secondary">
            {schedule.source === 'individual'
              ? 'ინდივიდუალური განრიგი'
              : 'კომპანიის განრიგი'}
          </Badge>
        </CardHeader>
        <CardContent className="p-0">
          <OwnWeekTimeline
            week={schedule.week}
            todayWeekday={todayWeekday}
            remoteWeekdays={workLocations?.remoteWeekdays}
          />
          <div className="lg:sr-only">
            <OwnWeekList
              week={schedule.week}
              todayWeekday={todayWeekday}
              remoteWeekdays={workLocations?.remoteWeekdays}
            />
          </div>
        </CardContent>
        {workLocations?.overrides.length ? (
          <div className="border-t px-4 py-3.5 md:px-5">
            <WorkLocationOverrides overrides={workLocations.overrides} />
          </div>
        ) : null}
        <p className="text-caption border-t px-4 py-3 leading-5 md:px-5">
          ყოველკვირეული განრიგი. ცვლილებისთვის მიმართეთ ადმინისტრატორს.
        </p>
      </Card>
    </div>
  )
}
