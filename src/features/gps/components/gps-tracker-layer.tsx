import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { useMap } from '#/components/ui/map'
import { spreadTrackerPins } from '../gps.rules'
import { useGpsNow } from '../hooks/use-gps-now'
import { GpsTrackerMarker } from './gps-tracker-marker'
import type { ListLinkState } from '#/hooks/use-list-return'
import type { GpsLocatedDevice } from '../gps.queries'

/**
 * Sideways pin shifts for the current zoom, bearing and pitch. Panning moves every pin equally,
 * so only those three camera values can change which pins overlap.
 */
function usePinOffsets(devices: Array<GpsLocatedDevice>) {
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
    () =>
      loaded
        ? spreadTrackerPins(
            devices.map(({ position }) =>
              map.project([position.longitude, position.latitude]),
            ),
          ).join()
        : '',
    () => '',
  )
  return offsets ? offsets.split(',').map(Number) : []
}

/** Tracker markers for any map. Selecting a tracker, from a pin or elsewhere, centers it below room for its popup. */
export function GpsTrackerLayer({
  devices,
  selectedId,
  onSelect,
  listState,
}: {
  devices: Array<GpsLocatedDevice>
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** Set only on the GPS device list, so other maps never become the list to return to. */
  listState?: ListLinkState
}) {
  const { map, loaded } = useMap()
  const selected = devices.find((device) => device.id === selectedId)
  const target = useRef(selected?.position)
  target.current = selected?.position
  // Moving the MapLibre camera synchronizes React selection with an external system.
  // Only a new selection moves it, so the periodic data refresh never recenters the map.
  useEffect(() => {
    const position = target.current
    if (!loaded || !selectedId || !position) return
    map.easeTo({
      center: [position.longitude, position.latitude],
      zoom: Math.max(map.getZoom(), 14),
      offset: [0, 90],
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 0
        : 500,
    })
  }, [map, loaded, selectedId])
  const now = useGpsNow()
  const offsets = usePinOffsets(devices)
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
