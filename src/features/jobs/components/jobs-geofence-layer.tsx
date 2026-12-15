import { useEffect, useMemo } from 'react'
import { useMap } from '#/components/ui/map'
import {
  companyOfficeColor,
  jobGeofenceColor,
  jobGeofenceRing,
} from '../jobs.geofence'
import type {
  CompanyOffice,
  JobGeofenceDiameter,
  JobMarker,
} from '../jobs.types'
import type { FeatureCollection, Polygon } from 'geojson'
import type { GeoJSONSource } from 'maplibre-gl'

type ZoneFeatures = FeatureCollection<Polygon, { selected: boolean }>

/**
 * Keeps one set of circular zone layers (fill, white halo, outline) in sync with `data`. MapLibre
 * is an imperative external system, so an effect adds the source and layers, updates the data and
 * restores them after style changes, which discard custom sources.
 */
function useZoneLayers(prefix: string, color: string, data: ZoneFeatures) {
  const { map, loaded } = useMap()
  useEffect(() => {
    if (!loaded) return
    const sourceId = prefix
    const outlineId = `${prefix}-outline`

    function restoreLayers() {
      if (
        map.getLayer(outlineId) ||
        !map.isStyleLoaded() ||
        !data.features.length
      )
        return
      if (!map.getSource(sourceId))
        map.addSource(sourceId, { type: 'geojson', data })
      // Draw above all geometry, including 3D buildings, while keeping top labels readable.
      const layers = map.getStyle().layers
      let firstTopLabel = layers.length
      while (firstTopLabel > 0 && layers[firstTopLabel - 1].type === 'symbol')
        firstTopLabel--
      const labels = layers[firstTopLabel]?.id
      map.addLayer(
        {
          id: `${prefix}-fill`,
          source: sourceId,
          type: 'fill',
          paint: {
            'fill-color': color,
            'fill-opacity': ['case', ['get', 'selected'], 0.24, 0.13],
          },
        },
        labels,
      )
      map.addLayer(
        {
          id: `${prefix}-halo`,
          source: sourceId,
          type: 'line',
          paint: {
            'line-color': '#ffffff',
            'line-opacity': 0.55,
            'line-width': ['case', ['get', 'selected'], 5, 3.5],
          },
        },
        labels,
      )
      map.addLayer(
        {
          id: outlineId,
          source: sourceId,
          type: 'line',
          paint: {
            'line-color': color,
            'line-width': ['case', ['get', 'selected'], 2.5, 1.5],
          },
        },
        labels,
      )
    }

    map.getSource<GeoJSONSource>(sourceId)?.setData(data)
    restoreLayers()
    // Full and diffed style changes can both discard custom sources.
    map.on('style.load', restoreLayers)
    map.on('idle', restoreLayers)
    return () => {
      map.off('style.load', restoreLayers)
      map.off('idle', restoreLayers)
    }
  }, [map, loaded, data, prefix, color])
}

export function JobsGeofenceLayer({
  pins,
  selectedId,
  visible,
  diameter,
}: {
  pins: Array<JobMarker>
  selectedId?: string
  visible: boolean
  diameter: JobGeofenceDiameter
}) {
  const data = useMemo<ZoneFeatures>(
    () => ({
      type: 'FeatureCollection',
      features: visible
        ? pins.map((pin) => ({
            type: 'Feature',
            properties: { selected: pin.id === selectedId },
            geometry: {
              type: 'Polygon',
              coordinates: [jobGeofenceRing(pin, diameter)],
            },
          }))
        : [],
    }),
    [pins, selectedId, visible, diameter],
  )
  useZoneLayers('jobs-geofences', jobGeofenceColor, data)
  return null
}

/** The company office zone, in its own color; the geofence switch hides it with the job zones. */
export function OfficeZoneLayer({
  office,
  visible,
}: {
  office: CompanyOffice
  visible: boolean
}) {
  const data = useMemo<ZoneFeatures>(
    () => ({
      type: 'FeatureCollection',
      features: visible
        ? [
            {
              type: 'Feature',
              properties: { selected: true },
              geometry: {
                type: 'Polygon',
                coordinates: [jobGeofenceRing(office, office.diameter)],
              },
            },
          ]
        : [],
    }),
    [office, visible],
  )
  useZoneLayers('company-office-zone', companyOfficeColor, data)
  return null
}
