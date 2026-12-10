import { useRef, useState } from 'react'
import { ClientOnly } from '@tanstack/react-router'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Skeleton } from '#/components/ui/skeleton'
import { cn } from '#/lib/utils'
import { gpsPlaybackFrame } from '../gps-track'
import { useGpsPlayback } from '../hooks/use-gps-playback'
import { GpsActivityTimeline } from './gps-activity-timeline'
import { GpsHistoryMap } from './gps-history-map'
import { GpsRoutePlayer } from './gps-route-player'
import type { MapCamera } from '#/components/ui/map'
import type { GpsHistory } from '../gps.queries'
import type { GpsActivity, GpsActivityFix } from '../gps-track'
import type { GpsMapStop } from './gps-history-map'

/** Same proportions as the Jobs map: tall on desktop, bounded by the viewport. */
const mapHeight = 'h-[28rem] sm:h-[34rem] lg:h-[min(74dvh,54rem)]'

function MapSkeleton() {
  return (
    <div role="status" aria-busy="true" className="h-full">
      <span className="sr-only">რუკა იტვირთება</span>
      <Skeleton className="h-full rounded-none" aria-hidden="true" />
    </div>
  )
}

/**
 * The route map with its playback bar and tool rail beside the trips and stops timeline, laid
 * out like the Jobs map. The map can expand into a full-screen dialog; playback, layers and the
 * camera carry over. Remount with a new key when the period or stop threshold changes.
 */
export function GpsRouteWorkspace({
  track,
  activities,
  withDay,
  deviceName,
}: {
  track: GpsHistory['track']
  activities: GpsActivity[]
  withDay: boolean
  deviceName: string
}) {
  const [expanded, setExpanded] = useState(false)
  const [showPlaces, setShowPlaces] = useState(false)
  const [showBuildings, setShowBuildings] = useState(false)
  const [showStops, setShowStops] = useState(true)
  const camera = useRef<MapCamera | null>(null)
  const inline = useRef<HTMLDivElement>(null)

  const valid: GpsActivityFix[] = track.filter((fix) => fix.valid)
  const first = valid.at(0)
  const last = valid.at(-1)
  const period =
    first && last
      ? { startMs: first.fixAt.getTime(), endMs: last.fixAt.getTime() }
      : null
  const trips = activities
    .filter((activity) => activity.kind === 'trip')
    .map((trip) => ({
      startMs: trip.startAt.getTime(),
      endMs: trip.endAt.getTime(),
    }))
  const playback = useGpsPlayback({ period, trips })
  const time = playback.time
  const frame = time === null ? null : gpsPlaybackFrame(valid, time)
  const activeIndex =
    time === null
      ? -1
      : // Neighbouring activities share their boundary fix; the later one owns it.
        activities.findIndex(
          (activity, index) =>
            activity.startAt.getTime() <= time &&
            (time < activity.endAt.getTime() ||
              (index === activities.length - 1 &&
                time === activity.endAt.getTime())),
        )

  let stopNumber = 0
  const stops: GpsMapStop[] = []
  activities.forEach((activity, index) => {
    if (activity.kind !== 'stop') return
    stops.push({
      number: ++stopNumber,
      latitude: activity.latitude,
      longitude: activity.longitude,
      startAt: activity.startAt,
      endAt: activity.endAt,
      active: index === activeIndex,
    })
  })

  const content = (
    <div
      className={cn(
        'grid min-w-0 gap-group-gap lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_24rem]',
        expanded &&
          'min-h-0 flex-1 grid-rows-[minmax(22rem,1fr)_auto] overflow-y-auto lg:grid-rows-1',
      )}
    >
      <section
        aria-label="მარშრუტი"
        className={cn(
          'relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-card',
          expanded ? 'h-full min-h-88 lg:min-h-0' : mapHeight,
        )}
      >
        <div className="relative min-h-0 flex-1">
          <ClientOnly fallback={<MapSkeleton />}>
            <GpsHistoryMap
              fixes={track}
              stops={stops}
              frame={frame}
              withDay={withDay}
              camera={camera}
              expanded={expanded}
              onExpand={() => setExpanded(!expanded)}
              places={{ visible: showPlaces, onChange: setShowPlaces }}
              buildings={{ visible: showBuildings, onChange: setShowBuildings }}
              showStops={{ visible: showStops, onChange: setShowStops }}
              onSelectStop={(stop) => playback.seek(stop.startAt.getTime())}
            />
          </ClientOnly>
        </div>
        {period && (
          <GpsRoutePlayer
            period={period}
            trips={trips}
            playback={playback}
            frame={frame}
            withDay={withDay}
          />
        )}
      </section>
      <GpsActivityTimeline
        activities={activities}
        activeIndex={activeIndex}
        following={playback.playing}
        withDay={withDay}
        className={
          expanded
            ? 'max-h-[40dvh] lg:max-h-none lg:min-h-0'
            : 'max-h-[32rem] lg:h-[min(74dvh,54rem)] lg:max-h-none'
        }
        onSelect={(activity) => playback.seek(activity.startAt.getTime())}
      />
    </div>
  )

  return (
    <Dialog open={expanded} onOpenChange={setExpanded}>
      <div
        ref={inline}
        tabIndex={-1}
        className="min-w-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {expanded ? (
          <div className={cn('rounded-2xl border bg-muted', mapHeight)} />
        ) : (
          content
        )}
      </div>
      {expanded ? (
        <DialogContent
          className="flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-3 rounded-2xl p-3 sm:max-w-none"
          finalFocus={() =>
            inline.current?.querySelector<HTMLButtonElement>(
              '[aria-controls="gps-history-map-controls"]',
            ) ??
            inline.current ??
            false
          }
        >
          <DialogHeader className="pr-10">
            <DialogTitle className="text-card-title">
              მარშრუტის რუკა
            </DialogTitle>
            <DialogDescription className="sr-only">
              {deviceName}: გაშლილი რუკა, მარშრუტის დაკვრა და მოძრაობის
              ქრონოლოგია.
            </DialogDescription>
          </DialogHeader>
          {content}
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
