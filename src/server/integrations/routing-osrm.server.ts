import '@tanstack/react-start/server-only'
import { z } from 'zod'
import { fetchGeocodingJson } from './geocoding-http.server'
import type { TravelPoint, TravelRoute } from '#/features/gps/gps-travel.rules'

/**
 * Address of our own OSRM server (docs/operations/osrm-routing.md): `http://osrm:5000` on the VPS's private
 * network, `http://127.0.0.1:15000` for a local test (docs/operations/osrm-routing-local.md; Windows often
 * keeps port 5000 for itself). An origin only: no credentials, path, query or fragment, so the
 * request URL below is always built from known parts.
 */
const baseUrlSchema = z.url().refine((value) => {
  const url = new URL(value)
  return (
    ['https:', 'http:'].includes(url.protocol) &&
    !url.username &&
    !url.password &&
    (url.pathname === '/' || url.pathname === '') &&
    !url.search &&
    !url.hash
  )
})

let reportedInvalidUrl = false

/**
 * The configured OSRM origin, or null when `ROUTING_OSRM_URL` is empty (OSRM off). An invalid
 * value also turns OSRM off; the log names the setting once, never its value.
 */
export function osrmRoutingBaseUrl(): string | null {
  const value = process.env.ROUTING_OSRM_URL?.trim()
  if (!value) return null
  const parsed = baseUrlSchema.safeParse(value)
  if (parsed.success) return new URL(parsed.data).origin
  if (!reportedInvalidUrl) {
    reportedInvalidUrl = true
    console.error('ROUTING_OSRM_URL is invalid; OSRM routing is off.')
  }
  return null
}

/** OSRM's answer for one route; `code` is `Ok` on success. */
const routeSchema = z.object({
  code: z.literal('Ok'),
  routes: z
    .array(
      z.object({
        /** Road distance in meters. */
        distance: z.number().finite().positive().max(2_000_000),
        /** Drive time in seconds, on roads without traffic. */
        duration: z
          .number()
          .finite()
          .positive()
          .max(7 * 24 * 3600),
      }),
    )
    .min(1)
    .max(5),
})

/** Coordinates in the `lon,lat` order OSRM expects, at about 1 cm precision. */
function osrmCoordinate(point: TravelPoint) {
  return `${point.longitude.toFixed(7)},${point.latitude.toFixed(7)}`
}

/**
 * Road distance and drive time by car between two points from our OSRM server. The request is
 * bounded (timeout, response size) by the shared provider helper, and every failure, including
 * OSRM's "no route" answer, is reduced to `RoutingUnavailableError`.
 */
export async function requestOsrmRoute(
  baseUrl: string,
  from: TravelPoint,
  to: TravelPoint,
): Promise<TravelRoute> {
  const url = new URL(
    `/route/v1/driving/${osrmCoordinate(from)};${osrmCoordinate(to)}`,
    baseUrl,
  )
  // Only the distance and time are read. The server has the route shape, steps and street names
  // switched off, and it refuses a request that would need them, so waypoints are skipped too.
  url.searchParams.set('overview', 'false')
  url.searchParams.set('steps', 'false')
  url.searchParams.set('alternatives', 'false')
  url.searchParams.set('skip_waypoints', 'true')
  const body = await fetchGeocodingJson(url, routeSchema)
  const { distance, duration } = body.routes[0]
  return { meters: Math.round(distance), seconds: Math.round(duration) }
}
