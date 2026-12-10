import { useEffect, useRef } from 'react'
import { IconParking, IconRoute, IconTimeline } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { cn } from '#/lib/utils'
import {
  formatGpsClock,
  formatGpsDistance,
  formatGpsDuration,
  formatGpsSpeed,
} from '../gps-history.format'
import type { GpsActivity } from '../gps-track'

function ActivityRow({
  activity,
  stopNumber,
  active,
  last,
  withDay,
  onSelect,
}: {
  activity: GpsActivity
  stopNumber: number | null
  active: boolean
  last: boolean
  withDay: boolean
  onSelect: () => void
}) {
  const isStop = activity.kind === 'stop'
  const Icon = isStop ? IconParking : IconRoute
  const title = isStop ? `გაჩერება ${stopNumber}` : 'მგზავრობა'
  const duration = formatGpsDuration(
    activity.endAt.getTime() - activity.startAt.getTime(),
  )
  const range = `${formatGpsClock(activity.startAt, { withDay })} - ${formatGpsClock(activity.endAt, { withDay })}`
  return (
    <li className="relative">
      {!last && (
        <span
          aria-hidden="true"
          className="absolute top-12 bottom-0 left-[1.6875rem] w-px bg-border"
        />
      )}
      <Button
        type="button"
        variant="ghost"
        aria-current={active ? 'step' : undefined}
        aria-label={`${title}, ${range}, ${duration}. დაკვრა ამ მომენტიდან`}
        className={cn(
          'h-auto w-full items-start justify-start gap-3 rounded-xl px-2 py-2.5 text-left whitespace-normal',
          active && 'bg-accent text-accent-foreground',
        )}
        onClick={onSelect}
      >
        <span
          aria-hidden="true"
          className={cn(
            'relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full ring-4 ring-card',
            isStop
              ? 'bg-muted text-muted-foreground'
              : 'bg-primary/12 text-primary',
            active && 'ring-accent',
          )}
        >
          <Icon className="size-icon-md" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <span className="text-label">{title}</span>
            <Badge
              variant={isStop ? 'secondary' : 'outline'}
              className="tabular-nums"
            >
              {duration}
            </Badge>
          </span>
          <span className="text-caption tabular-nums">{range}</span>
          {activity.kind === 'trip' && (
            <span className="text-caption tabular-nums">
              {formatGpsDistance(activity.distanceKm)} · მაქს.{' '}
              {formatGpsSpeed(activity.maxSpeedKmh)}
            </span>
          )}
        </span>
      </Button>
    </li>
  )
}

/** Chronological trips and stops. Selecting one moves the playback clock to its start. */
export function GpsActivityTimeline({
  activities,
  activeIndex,
  following,
  withDay,
  className,
  onSelect,
}: {
  activities: GpsActivity[]
  activeIndex: number
  /** While playback runs, keep the current entry visible inside the list. */
  following: boolean
  withDay: boolean
  className?: string
  onSelect: (activity: GpsActivity) => void
}) {
  const list = useRef<HTMLOListElement>(null)
  // Scrolling the list's own viewport is DOM synchronisation; scrollIntoView would also move the page.
  useEffect(() => {
    const container = list.current?.parentElement
    const item = list.current?.children.item(activeIndex)
    if (!following || !container || !(item instanceof HTMLElement)) return
    const top = item.offsetTop
    if (
      top < container.scrollTop ||
      top + item.offsetHeight > container.scrollTop + container.clientHeight
    )
      container.scrollTo({ top: Math.max(0, top - 8) })
  }, [activeIndex, following])

  let stops = 0
  const stopNumbers = activities.map((activity) =>
    activity.kind === 'stop' ? ++stops : null,
  )
  return (
    <Card className={cn('min-h-0 gap-0 rounded-2xl pb-0', className)}>
      <CardHeader className="border-b">
        <CardTitle>
          <h2 className="flex items-center gap-2 text-card-title">
            <IconTimeline
              className="size-icon-md text-muted-foreground"
              aria-hidden="true"
            />
            მოძრაობის ქრონოლოგია
          </h2>
        </CardTitle>
        {activities.length > 0 && (
          <CardAction>
            <Badge variant="secondary" className="tabular-nums">
              {activities.length.toLocaleString('ka-GE')}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
        {activities.length === 0 ? (
          <Empty className="h-full border-0 p-6">
            <EmptyHeader>
              <EmptyMedia aria-hidden="true">
                <IconTimeline />
              </EmptyMedia>
              <EmptyTitle>მგზავრობა და გაჩერება არ დაფიქსირებულა.</EmptyTitle>
              <p className="text-sm text-muted-foreground">
                აირჩიეთ სხვა პერიოდი ან გაჩერების უფრო მოკლე ხანგრძლივობა.
              </p>
            </EmptyHeader>
          </Empty>
        ) : (
          <ol ref={list} aria-label="მგზავრობები და გაჩერებები">
            {activities.map((activity, index) => (
              <ActivityRow
                key={activity.startAt.getTime()}
                activity={activity}
                stopNumber={stopNumbers[index]}
                active={index === activeIndex}
                last={index === activities.length - 1}
                withDay={withDay}
                onSelect={() => onSelect(activity)}
              />
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  )
}
