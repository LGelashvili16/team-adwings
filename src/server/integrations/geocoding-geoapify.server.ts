import '@tanstack/react-start/server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import {
  fetchGeocodingJson,
  georgiaSearchBounds,
} from './geocoding-http.server'
import type {
  GeocodingRequest,
  LocationFeature,
} from '#/features/jobs/job-locations.types'

const geoapifyOrigin = 'https://api.geoapify.com'
const text = z.string().max(300).optional().default('')
const responseSchema = z.object({
  results: z
    .array(
      z.object({
        place_id: z.string().min(1).max(1000),
        lon: z.number().finite().min(-180).max(180),
        lat: z.number().finite().min(-85).max(85),
        name: text,
        street: text,
        city: text,
        housenumber: z.string().max(40).optional().default(''),
        country_code: z.string().length(2),
        result_type: z.string().max(40).optional(),
      }),
    )
    .max(10),
})

/**
 * Geoapify adapter, the hosted fallback for when Photon is down. It uses
 * the `json` format, whose results carry a stable `place_id`. That identifier
 * can be several hundred characters long, so it is hashed into a short source
 * identity that pairs the Georgian and English answers for the same place.
 */
export async function requestGeoapify(
  apiKey: string,
  request: GeocodingRequest,
  language: 'default' | 'en',
): Promise<Array<LocationFeature>> {
  const url = new URL(
    `/v1/geocode/${request.kind === 'search' ? 'search' : 'reverse'}`,
    geoapifyOrigin,
  )
  url.searchParams.set('apiKey', apiKey)
  url.searchParams.set('format', 'json')
  url.searchParams.set('limit', '5')
  // Geoapify has no "local name" mode; Georgian is the local language here.
  url.searchParams.set('lang', language === 'en' ? 'en' : 'ka')
  if (request.kind === 'search') {
    const { west, south, east, north } = georgiaSearchBounds
    url.searchParams.set('text', request.q)
    url.searchParams.set(
      'filter',
      `countrycode:ge|rect:${[west, south, east, north].join(',')}`,
    )
    url.searchParams.set('bias', 'countrycode:ge')
  } else {
    url.searchParams.set('lon', String(request.longitude))
    url.searchParams.set('lat', String(request.latitude))
  }
  const data = await fetchGeocodingJson(url, responseSchema)
  return data.results.map((item) => {
    const isStreet = item.result_type === 'street'
    return {
      sourceId: `G:${createHash('sha256').update(item.place_id).digest('hex').slice(0, 32)}`,
      longitude: item.lon,
      latitude: item.lat,
      // A street result may name the street only in `street`.
      name: isStreet ? item.name || item.street : item.name,
      street: item.street,
      city: item.city,
      houseNumber: item.housenumber,
      countryCode: item.country_code.toUpperCase(),
      isStreet,
    }
  })
}
