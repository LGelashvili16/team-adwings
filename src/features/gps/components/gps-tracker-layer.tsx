import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { useMap } from '#/components/ui/map'
import { spreadTrackerPins } from '../gps.rules'
import { useGpsNow } from '../hooks/use-gps-now'
import { GpsTrackerMarker } from './gps-tracker-marker'
import type { ListLinkState } from '#/hooks/use-list-return'
import type { GpsLocatedDevice } from '../gps.queries'

type MapPosition = { longitude: number; latitude: number }

/** Pin shifts at the given zoom, which may differ from the current one while the camera moves. */
function pinOffsets(
  map: ReturnType<typeof useMap>['map'],
  devices: Array<GpsLocatedDevice>,
  fixedPins: Array<MapPosition>,
  zoom = map.getZoom(),
) {
  const scale = 2 ** (zoom - map.getZoom())
  const project = ({ longitude, latitude }: MapPosition) => {
    const { x, y } = map.project([longitude, latitude])
    return { x: x * scale, y: y * scale }
  }
  return spreadTrackerPins(
    devices.map(({ position }) => project(position)),
    fixedPins.map(project),
  )
}

/**
 * Sideways pin shifts for the current zoom, bearing and pitch. Panning moves every pin equally,
 * so only those three camera values can change which pins overlap.
 */
function usePinOffsets(
  devices: Array<GpsLocatedDevice>,
  fixedPins: Array<MapPosition>,
) {
  const { map, loaded } = useMap()
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!loaded) return () => undefined
      const events = ['zoom', 'rotate', 'pitch'] as const
      for (const event of events) map.on(event, onChange)
      return () => {
        for (const event of events) map.off(event, onChange)
      }
    },
    [map, loaded],
  )
  // The snapshot is a string, so a camera change that moves no pin causes no render.
  const offsets = useSyncExternalStore(
    subscribe,
    () => (loaded ? pinOffsets(map, devices, fixedPins).join() : ''),
    () => '',
  )
  return offsets ? offsets.split(',').map(Number) : []
}

/** Tracker markers for any map. Selecting a tracker, from a pin or elsewhere, centers it below room for its popup. */
export function GpsTrackerLayer({
  devices,
  selectedId,
  onSelect,
  fixedPins = [],
  listState,
}: {
  devices: Array<GpsLocatedDevice>
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** Other pins of this map, which keep their place while trackers move aside for them. */
  fixedPins?: Array<MapPosition>
  /** Set only on the GPS device list, so other maps never become the list to return to. */
  listState?: ListLinkState
}) {
  const { map, loaded } = useMap()
  const target = useRef({ devices, fixedPins })
  target.current = { devices, fixedPins }
  // Moving the MapLibre camera synchronizes React selection with an external system.
  // Only a new selection moves it, so the periodic data refresh never recenters the map.
  useEffect(() => {
    const pins = target.current
    const index = pins.devices.findIndex(({ id }) => id === selectedId)
    if (!loaded || index < 0) return
    const { position } = pins.devices[index]
    const zoom = Math.max(map.getZoom(), 14)
    const shift = pinOffsets(map, pins.devices, pins.fixedPins, zoom)[index]
    map.easeTo({
      center: [position.longitude, position.latitude],
      zoom,
      // The popup opens above the shifted pin, so that pin is centered, not the real position.
      offset: [-shift, 90],
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 0
        : 500,
    })
  }, [map, loaded, selectedId])
  const now = useGpsNow()
  const offsets = usePinOffsets(devices, fixedPins)
  return devices.map((device, index) => (
    <GpsTrackerMarker
      key={device.id}
      device={device}
      selected={device.id === selectedId}
      onSelect={onSelect}
      now={now}
      offsetX={offsets[index]}
      listState={listState}
    />
  ))
}
