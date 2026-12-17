import { useEffect, useEffectEvent, useId, useMemo } from 'react'
import { IconBuilding, IconFlag } from '@tabler/icons-react'
import { useMap } from '#/components/ui/map'
import { cn } from '#/lib/utils'
import type { Feature, FeatureCollection, LineString } from 'geojson'
import type { GeoJSONSource, MapMouseEvent, MapTouchEvent } from 'maplibre-gl'

/** One drawn route: the road line, or a straight dashed line while only an estimate is known. */
export type TripMapLine = {
  coordinates: Array<[number, number]>
  /** True for a straight-line estimate; it is drawn dashed so it never reads as a road. */
  estimate: boolean
}

// A strong blue that reads on both the light and the dark map, distinct from the violet GPS history.
const lineColor = '#2563eb'
const casingColor = '#ffffff'

/**
 * Draws trip routes on the surrounding map. MapLibre is an external system: the effect adds the
 * source and layers, keeps them across theme changes (the map replaces its style then) and updates
 * the data in place when the lines change.
 */
export function TripRouteLayer({ lines }: { lines: readonly TripMapLine[] }) {
  const { map } = useMap()
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const data = useMemo<FeatureCollection<LineString>>(
    () => ({
      type: 'FeatureCollection',
      features: lines
        .filter((line) => line.coordinates.length >= 2)
        .map((line): Feature<LineString> => ({
          type: 'Feature',
          properties: { estimate: line.estimate },
          geometry: { type: 'LineString', coordinates: line.coordinates },
        })),
    }),
    [lines],
  )

  useEffect(() => {
    const source = `trip-route-${id}`
    function draw() {
      const existing = map.getSource<GeoJSONSource>(source)
      if (existing) {
        existing.setData(data)
        return
      }
      map.addSource(source, { type: 'geojson', data })
      map.addLayer({
        id: `${source}-casing`,
        type: 'line',
        source,
        filter: ['!', ['get', 'estimate']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': 7,
          'line-opacity': 0.85,
        },
      })
      map.addLayer({
        id: `${source}-road`,
        type: 'line',
        source,
        filter: ['!', ['get', 'estimate']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': lineColor, 'line-width': 4 },
      })
      map.addLayer({
        id: `${source}-estimate`,
        type: 'line',
        source,
        filter: ['get', 'estimate'],
        layout: { 'line-cap': 'round' },
        paint: {
          'line-color': lineColor,
          'line-width': 3,
          'line-dasharray': [1.5, 2],
          'line-opacity': 0.8,
        },
      })
    }
    map.on('style.load', draw)
    if (map.getSource(source) || map.isStyleLoaded()) draw()
    else map.once('idle', draw)
    return () => {
      map.off('style.load', draw)
      map.off('idle', draw)
    }
  }, [map, id, data])

  // A leg that goes away (a stop moved or removed, another start) takes its line with it; the
  // layers are removed only when this component unmounts, not on every data change.
  useEffect(() => {
    const source = `trip-route-${id}`
    return () => {
      // When the whole page unmounts the map may already be destroyed, and then there is
      // nothing left to clean.
      try {
        for (const layer of [
          `${source}-estimate`,
          `${source}-road`,
          `${source}-casing`,
        ])
          if (map.getLayer(layer)) map.removeLayer(layer)
        if (map.getSource(source)) map.removeSource(source)
      } catch {
        // Already gone with the map.
      }
    }
  }, [map, id])

  return null
}

/**
 * Moves the camera to show every given point when the set of points changes, for example after
 * a place is picked. MapLibre is an external system, hence the effect; reduced motion jumps.
 */
export function FitMapToPoints({
  points,
  padding = 56,
}: {
  points: ReadonlyArray<{ latitude: number; longitude: number }>
  padding?: number
}) {
  const { map, library, loaded } = useMap()
  const key = points
    .map(
      (point) => `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`,
    )
    .join('|')
  useEffect(() => {
    if (!loaded || key === '') return
    const coordinates = key.split('|').map((pair) => {
      const [latitude, longitude] = pair.split(',').map(Number)
      return [longitude, latitude] as [number, number]
    })
    const duration = window.matchMedia('(prefers-reduced-motion: reduce)')
      .matches
      ? 0
      : 450
    if (coordinates.length === 1) {
      map.easeTo({ center: coordinates[0], zoom: 12, duration })
      return
    }
    const bounds = new library.LngLatBounds()
    for (const coordinate of coordinates) bounds.extend(coordinate)
    map.fitBounds(bounds, { padding, maxZoom: 13, duration })
  }, [map, library, loaded, key, padding])
  return null
}

/** The trip's start (office or a custom place) on a map. */
export function TripStartMarker({ custom }: { custom: boolean }) {
  return (
    <span
      className="flex size-8 items-center justify-center rounded-full border-2 border-white bg-foreground text-background shadow-popover"
      role="img"
      aria-label={custom ? 'გასვლის ადგილი' : 'ოფისი'}
    >
      {custom ? (
        <IconFlag className="size-4" aria-hidden="true" />
      ) : (
        <IconBuilding className="size-4" aria-hidden="true" />
      )}
    </span>
  )
}

/** A numbered stop on a map; the one being picked is highlighted. */
export function TripStopMarker({
  number,
  active = false,
  label,
}: {
  number: number | null
  active?: boolean
  label: string
}) {
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        'flex size-8 items-center justify-center rounded-full border-2 border-white text-xs font-semibold shadow-popover',
        active ? 'bg-blue-600 text-white' : 'bg-background text-foreground',
      )}
    >
      {number ?? '•'}
    </span>
  )
}

/** How long a finger has to rest on the map before its menu opens. */
export const MAP_LONG_PRESS_MS = 2000

/** A place on the map with the screen point it was chosen at, for anchoring a menu there. */
export type MapPointerPoint = {
  latitude: number
  longitude: number
  clientX: number
  clientY: number
}

/**
 * Pointer actions on the map: a click or tap picks a place; a right click, or a finger held still
 * for two seconds, asks for the place menu. MapLibre has no long-press event, so a timer runs
 * between touchstart and touchend and stops as soon as the finger moves or the map pans or zooms.
 * The tap that ends a long press does not also pick a place.
 */
export function MapPointerPicker({
  onPick,
  onMenu,
  onHold,
}: {
  onPick: (point: { latitude: number; longitude: number }) => void
  onMenu: (point: MapPointerPoint) => void
  /** The screen point inside the map being held, or null when the hold ends. */
  onHold: (point: { x: number; y: number } | null) => void
}) {
  const { map, loaded } = useMap()
  const pick = useEffectEvent(onPick)
  const menu = useEffectEvent(onMenu)
  const hold = useEffectEvent(onHold)
  // Subscribes to MapLibre's own pointer events, an imperative third-party API.
  useEffect(() => {
    if (!loaded) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let start: { x: number; y: number } | null = null
    let skipClick = false
    function stopHold() {
      if (timer !== undefined) clearTimeout(timer)
      timer = undefined
      if (start) hold(null)
      start = null
    }
    const onClick = (event: MapMouseEvent) => {
      if (skipClick) {
        skipClick = false
        return
      }
      pick({ latitude: event.lngLat.lat, longitude: event.lngLat.lng })
    }
    const onContextMenu = (event: MapMouseEvent) => {
      event.originalEvent.preventDefault()
      menu({
        latitude: event.lngLat.lat,
        longitude: event.lngLat.lng,
        clientX: event.originalEvent.clientX,
        clientY: event.originalEvent.clientY,
      })
    }
    const onTouchStart = (event: MapTouchEvent) => {
      stopHold()
      const touch = event.originalEvent.touches.item(0)
      if (event.originalEvent.touches.length !== 1 || !touch) return
      skipClick = false
      start = { x: event.point.x, y: event.point.y }
      hold(start)
      const place = event.lngLat
      timer = setTimeout(() => {
        timer = undefined
        skipClick = true
        hold(null)
        start = null
        menu({
          latitude: place.lat,
          longitude: place.lng,
          clientX: touch.clientX,
          clientY: touch.clientY,
        })
      }, MAP_LONG_PRESS_MS)
    }
    const onTouchMove = (event: MapTouchEvent) => {
      if (!start) return
      const moved = Math.hypot(event.point.x - start.x, event.point.y - start.y)
      if (moved > 10 || event.originalEvent.touches.length !== 1) stopHold()
    }
    map.on('click', onClick)
    map.on('contextmenu', onContextMenu)
    map.on('touchstart', onTouchStart)
    map.on('touchmove', onTouchMove)
    map.on('touchend', stopHold)
    map.on('touchcancel', stopHold)
    map.on('movestart', stopHold)
    return () => {
      stopHold()
      map.off('click', onClick)
      map.off('contextmenu', onContextMenu)
      map.off('touchstart', onTouchStart)
      map.off('touchmove', onTouchMove)
      map.off('touchend', stopHold)
      map.off('touchcancel', stopHold)
      map.off('movestart', stopHold)
    }
  }, [map, loaded])
  return null
}
