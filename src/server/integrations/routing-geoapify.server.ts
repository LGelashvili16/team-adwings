import '@tanstack/react-start/server-only'
import { z } from 'zod'
import { fetchGeocodingJson } from './geocoding-http.server'
import type { TravelPoint, TravelRoute } from '#/features/gps/gps-travel.rules'

export { GeocodingUnavailableError as RoutingUnavailableError } from './geocoding-http.server'

const geoapifyOrigin = 'https://api.geoapify.com'
const apiKeySchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/)

const routeSchema = z.object({
  features: z
    .array(
      z.object({
        properties: z.object({
          /** Road distance in meters. */
          distance: z.number().finite().positive().max(2_000_000),
          /** Drive time in seconds. */
          time: z
            .number()
            .finite()
            .positive()
            .max(7 * 24 * 3600),
        }),
      }),
    )
    .min(1)
    .max(5),
})

/**
 * The Geoapify key the address search already uses, or null when none is configured (for example
 * in local development). Photon, the self-hosted geocoder, has no routing, so Geoapify is the only
 * routing provider today; without it payroll plans legs from the straight line and the speeds.
 */
export function geoapifyRoutingKey(): string | null {
  const parsed = apiKeySchema.safeParse(
    process.env.GEOAPIFY_API_KEY || undefined,
  )
  return parsed.success ? parsed.data : null
}

/**
 * Road distance and drive time by car between two points from the Geoapify Routing API. The
 * request is bounded (timeout, response size) by the shared provider helper, and failures are
 * reduced to `RoutingUnavailableError` without the URL, which carries the key.
 */
export async function requestGeoapifyRoute(
  apiKey: string,
  from: TravelPoint,
  to: TravelPoint,
): Promise<TravelRoute> {
  const url = new URL('/v1/routing', geoapifyOrigin)
  url.searchParams.set(
    'waypoints',
    `${from.latitude},${from.longitude}|${to.latitude},${to.longitude}`,
  )
  url.searchParams.set('mode', 'drive')
  url.searchParams.set('apiKey', apiKey)
  const body = await fetchGeocodingJson(url, routeSchema)
  const { distance, time } = body.features[0].properties
  return { meters: Math.round(distance), seconds: Math.round(time) }
}
