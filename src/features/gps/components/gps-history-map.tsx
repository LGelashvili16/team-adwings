import { useEffect, useMemo, useRef, useState } from 'react'
import {
  IconBuildingSkyscraper,
  IconBuildingStore,
  IconFocus2,
  IconGps,
  IconMapPin,
  IconMaximize,
  IconMinimize,
  IconNavigationFilled,
  IconParking,
  IconPlayerPlay,
} from '@tabler/icons-react'
import { MapToolRail } from '#/components/common/map-tool-rail'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { Map, MapMarker, useMap } from '#/components/ui/map'
import { cn } from '#/lib/utils'
import { formatGpsClock } from '../gps-history.format'
import { buildGpsTrack } from '../gps-track'
import type { GpsHistory } from '../gps.queries'
import type { GpsPlaybackFrame } from '../gps-track'
import type { FeatureCollection, LineString, Point } from 'geojson'
import type { GeoJSONSource } from 'maplibre-gl'
import type { RefObject } from 'react'
import type { MapCamera } from '#/components/ui/map'

const sourceId = 'gps-history-track'
const casingId = 'gps-history-line-casing'
const lineId = 'gps-history-line'
const pointId = 'gps-history-point'
// Cartographic route stroke with a translucent halo keeps paths legible on both basemaps.
const routeColor = '#8250df'
const routeCasing = 'rgba(255, 255, 255, 0.55)'
const mapLabel = 'მარშრუტის რუკა'
// Leave room for the tool rail toggle at the top right and the floating playback bar below.
const fitPadding = { top: 72, right: 72, bottom: 160, left: 56 }

type Segments = ReturnType<typeof buildGpsTrack>

export type GpsMapStop = {
  number: number
  latitude: number
  longitude: number
  startAt: Date
  endAt: Date
  active: boolean
}

function fitSegments(
  map: ReturnType<typeof useMap>['map'],
  library: ReturnType<typeof useMap>['library'],
  segments: Segments,
  animate: boolean,
) {
  const coordinates = segments.flat()
  if (coordinates.length === 0) return
  const bounds = new library.LngLatBounds()
  for (const coordinate of coordinates) bounds.extend(coordinate)
  const duration =
    animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 450
      : 0
  if (
    bounds.getWest() !== bounds.getEast() ||
    bounds.getSouth() !== bounds.getNorth()
  ) {
    map.fitBounds(bounds, { padding: fitPadding, maxZoom: 16, duration })
    return
  }
  map.easeTo({ center: coordinates[0], zoom: 15, duration })
}

function TrackLayer({
  segments,
  restoreCamera,
}: {
  segments: Segments
  /** The map reopened with a saved camera (for example in the expanded dialog); keep it. */
  restoreCamera: boolean
}) {
  const { map, library, loaded } = useMap()
  const fittedMap = useRef<typeof map>(null)
  const data = useMemo<FeatureCollection<LineString | Point>>(
    () => ({
      type: 'FeatureCollection',
      features: segments.map((segment) => ({
        type: 'Feature',
        properties: {},
        geometry:
          segment.length === 1
            ? { type: 'Point', coordinates: segment[0] }
            : { type: 'LineString', coordinates: segment },
      })),
    }),
    [segments],
  )

  useEffect(() => {
    function draw() {
      const source = map.getSource<GeoJSONSource>(sourceId)
      if (source) {
        source.setData(data)
        return
      }
      map.addSource(sourceId, { type: 'geojson', data })
      map.addLayer({
        id: casingId,
        type: 'line',
        source: sourceId,
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': routeCasing, 'line-width': 7 },
      })
      map.addLayer({
        id: lineId,
        type: 'line',
        source: sourceId,
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': routeColor, 'line-width': 4 },
      })
      map.addLayer({
        id: pointId,
        type: 'circle',
        source: sourceId,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-color': routeColor,
          'circle-radius': 5,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      })
    }
    // The shared map replaces its style when the site theme changes.
    map.on('style.load', draw)
    if (map.getSource(sourceId) || map.isStyleLoaded()) draw()
    else map.once('idle', draw)
    // This overlay lives for the lifetime of its Map. Data changes update the source in place.
    return () => {
      map.off('style.load', draw)
      map.off('idle', draw)
    }
  }, [map, data])

  useEffect(() => {
    if (!loaded || fittedMap.current === map) return
    if (!restoreCamera) fitSegments(map, library, segments, false)
    fittedMap.current = map
  }, [map, library, loaded, segments, restoreCamera])

  return null
}

type LayerToggle = { visible: boolean; onChange: (visible: boolean) => void }

function RouteTools({
  segments,
  expanded,
  onExpand,
  places,
  buildings,
  stops,
}: {
  segments: Segments
  expanded: boolean
  onExpand: () => void
  places: LayerToggle
  buildings: LayerToggle
  stops: LayerToggle
}) {
  const { map, library } = useMap()
  const toggles = [
    {
      layer: places,
      icon: IconBuildingStore,
      label: 'ობიექტების ჩვენება',
      title: places.visible ? 'ობიექტების დამალვა' : 'ობიექტების ჩვენება',
    },
    {
      layer: buildings,
      icon: IconBuildingSkyscraper,
      label: 'სამგანზომილებიანი შენობები',
      title: buildings.visible
        ? 'სამგანზომილებიანი შენობების გამორთვა'
        : 'სამგანზომილებიანი შენობების ჩართვა',
    },
    {
      layer: stops,
      icon: IconParking,
      label: 'გაჩერებების ჩვენება',
      title: stops.visible ? 'გაჩერებების დამალვა' : 'გაჩერებების ჩვენება',
    },
  ]
  return (
    <MapToolRail id="gps-history-map-controls">
      <Button
        type="button"
        data-map-expand
        variant="outline-solid"
        depth="raised"
        size="icon"
        aria-label={expanded ? 'რუკის შემცირება' : 'რუკის გაშლა'}
        title={expanded ? 'რუკის შემცირება' : 'რუკის გაშლა'}
        onClick={onExpand}
      >
        {expanded ? (
          <IconMinimize aria-hidden="true" />
        ) : (
          <IconMaximize aria-hidden="true" />
        )}
      </Button>
      <Button
        type="button"
        variant="outline-solid"
        depth="raised"
        size="icon"
        aria-label="მარშრუტის სრულად ჩვენება"
        title="მარშრუტის სრულად ჩვენება"
        onClick={() => fitSegments(map, library, segments, true)}
      >
        <IconFocus2 aria-hidden="true" />
      </Button>
      {toggles.map(({ layer, icon: Icon, label, title }) => (
        <Button
          key={label}
          type="button"
          variant={layer.visible ? 'default' : 'outline-solid'}
          depth="raised"
          size="icon"
          aria-label={label}
          aria-pressed={layer.visible}
          title={title}
          onClick={() => layer.onChange(!layer.visible)}
        >
          <Icon aria-hidden="true" />
        </Button>
      ))}
    </MapToolRail>
  )
}

function RoutePin({
  label,
  variant,
  icon: Icon,
  pinClassName,
  tailClassName,
  haloClassName,
}: {
  label: string
  variant: 'green' | 'blue' | 'secondary' | 'purple'
  icon: typeof IconGps
  pinClassName: string
  tailClassName: string
  haloClassName?: string
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <Badge variant={variant} className="shadow-md">
        {label}
      </Badge>
      <div className="relative flex flex-col items-center">
        {haloClassName && (
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute -inset-1.5 rounded-full',
              haloClassName,
            )}
          />
        )}
        <span
          aria-hidden="true"
          className={cn(
            'relative z-10 flex size-9 items-center justify-center rounded-full border-2 border-white text-white shadow-md dark:border-white/90',
            pinClassName,
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span
          aria-hidden="true"
          className={cn(
            'relative z-0 -mt-2 size-3 rotate-45 rounded-[2px] border-r-2 border-b-2 border-white shadow-sm dark:border-white/90',
            tailClassName,
          )}
        />
      </div>
    </div>
  )
}

/** Keeps the playback puck inside the visible map while it moves or jumps. */
function PlaybackFollower({ frame }: { frame: GpsPlaybackFrame }) {
  const { map, loaded } = useMap()
  // The camera belongs to MapLibre; panning it in response to a new frame is external synchronisation.
  useEffect(() => {
    if (!loaded) return
    const point = map.project([frame.longitude, frame.latitude])
    const canvas = map.getCanvas()
    const marginX = canvas.clientWidth * 0.15
    const marginY = canvas.clientHeight * 0.15
    if (
      point.x >= marginX &&
      point.x <= canvas.clientWidth - marginX &&
      point.y >= marginY &&
      point.y <= canvas.clientHeight - marginY
    )
      return
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    map.easeTo({
      center: [frame.longitude, frame.latitude],
      zoom: Math.max(map.getZoom(), 14),
      duration: reduced ? 0 : 300,
    })
  }, [map, loaded, frame.longitude, frame.latitude])
  return null
}

function PlaybackPuck({ bearing }: { bearing: number | null }) {
  return (
    // The marker anchors its bottom edge; shifting by half the height centres the puck on the fix.
    <div className="pointer-events-none translate-y-1/2" aria-hidden="true">
      <span className="flex size-9 items-center justify-center rounded-full border-2 border-white bg-primary text-primary-foreground shadow-lg ring-6 ring-primary/25 dark:border-white/90">
        {bearing === null ? (
          <span className="size-2.5 rounded-full bg-primary-foreground" />
        ) : (
          <IconNavigationFilled
            className="size-4"
            style={{ transform: `rotate(${bearing}deg)` }}
          />
        )}
      </span>
    </div>
  )
}

function StopMarker({
  stop,
  withDay,
  onSelect,
}: {
  stop: GpsMapStop
  withDay: boolean
  onSelect: () => void
}) {
  const range = `${formatGpsClock(stop.startAt, { withDay })} - ${formatGpsClock(stop.endAt, { withDay })}`
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={`გაჩერება ${stop.number}, ${range}`}
      title={`გაჩერება ${stop.number}, ${range}`}
      aria-pressed={stop.active}
      className={cn(
        'flex size-7 translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-xs font-semibold tabular-nums shadow-md outline-none transition-transform duration-(--duration-normal) focus-visible:ring-4 focus-visible:ring-ring/60 dark:border-white/90',
        stop.active
          ? 'scale-115 bg-foreground text-background'
          : 'bg-zinc-700 text-white hover:scale-110',
      )}
    >
      {stop.number}
    </button>
  )
}

export function GpsHistoryMap({
  fixes,
  stops,
  frame,
  withDay,
  onSelectStop,
  camera,
  expanded,
  onExpand,
  places,
  buildings,
  showStops,
  className,
}: {
  fixes: GpsHistory['track']
  stops: GpsMapStop[]
  /** Current playback position; null until playback or scrubbing starts. */
  frame: GpsPlaybackFrame | null
  withDay: boolean
  onSelectStop: (stop: GpsMapStop) => void
  /** Shared between the inline and expanded maps so reopening keeps the view. */
  camera: RefObject<MapCamera | null>
  expanded: boolean
  onExpand: () => void
  places: LayerToggle
  buildings: LayerToggle
  showStops: LayerToggle
  className?: string
}) {
  const [restoreCamera] = useState(() => Boolean(camera.current))
  const segments = useMemo(() => buildGpsTrack(fixes), [fixes])
  const first = segments.at(0)?.at(0)
  const last = segments.at(-1)?.at(-1)

  if (!first || !last) {
    return (
      <div
        className={cn('flex h-full items-center justify-center p-6', className)}
      >
        <Empty className="border-0 p-0">
          <EmptyHeader>
            <EmptyMedia aria-hidden="true">
              <IconMapPin />
            </EmptyMedia>
            <EmptyTitle>
              ამ პერიოდში რუკაზე საჩვენებელი მდებარეობა არ არის.
            </EmptyTitle>
          </EmptyHeader>
        </Empty>
      </div>
    )
  }

  return (
    <div className={cn('relative h-full w-full', className)}>
      <Map
        center={last}
        zoom={15}
        camera={camera}
        className="absolute inset-0 h-full w-full"
        label={mapLabel}
        showPlaces={places.visible}
        showBuildings={buildings.visible}
      >
        <TrackLayer segments={segments} restoreCamera={restoreCamera} />
        <RouteTools
          segments={segments}
          expanded={expanded}
          onExpand={onExpand}
          places={places}
          buildings={buildings}
          stops={showStops}
        />
        {first.join() !== last.join() && (
          <MapMarker longitude={first[0]} latitude={first[1]}>
            <RoutePin
              label="დასაწყისი"
              variant="blue"
              icon={IconPlayerPlay}
              pinClassName="bg-blue-600"
              tailClassName="bg-blue-600"
              haloClassName="bg-blue-600/18"
            />
          </MapMarker>
        )}
        <MapMarker longitude={last[0]} latitude={last[1]}>
          <RoutePin
            label="ბოლო მდებარეობა"
            variant="green"
            icon={IconGps}
            pinClassName="bg-emerald-600"
            tailClassName="bg-emerald-600"
            haloClassName="bg-emerald-600/18"
          />
        </MapMarker>
        {(showStops.visible ? stops : []).map((stop) => (
          <MapMarker
            key={stop.startAt.getTime()}
            longitude={stop.longitude}
            latitude={stop.latitude}
            priority={stop.active ? 6 : 5}
          >
            <StopMarker
              stop={stop}
              withDay={withDay}
              onSelect={() => onSelectStop(stop)}
            />
          </MapMarker>
        ))}
        {frame && (
          <>
            <MapMarker
              longitude={frame.longitude}
              latitude={frame.latitude}
              elevated
            >
              <PlaybackPuck bearing={frame.bearing} />
            </MapMarker>
            <PlaybackFollower frame={frame} />
          </>
        )}
      </Map>
    </div>
  )
}
