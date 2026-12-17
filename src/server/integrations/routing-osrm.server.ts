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
  // Only the distance and time are read, so the route shape, steps and waypoints are skipped.
  url.searchParams.set('overview', 'false')
  url.searchParams.set('steps', 'false')
  url.searchParams.set('alternatives', 'false')
  url.searchParams.set('skip_waypoints', 'true')
  const body = await fetchGeocodingJson(url, routeSchema)
  const { distance, duration } = body.routes[0]
  return { meters: Math.round(distance), seconds: Math.round(duration) }
}

/** `[longitude, latitude]` pairs inside the valid coordinate range. */
const lineSchema = z
  .array(
    z.tuple([
      z.number().finite().min(-180).max(180),
      z.number().finite().min(-85).max(85),
    ]),
  )
  .min(2)
  .max(50_000)

const routeLineSchema = z.object({
  code: z.literal('Ok'),
  routes: z
    .array(
      z.object({
        distance: routeSchema.shape.routes.element.shape.distance,
        duration: routeSchema.shape.routes.element.shape.duration,
        geometry: z.object({
          type: z.literal('LineString'),
          coordinates: lineSchema,
        }),
      }),
    )
    .min(1)
    .max(5),
})

/** Distance in meters of `point` from the segment `start`-`end`, on a flat local projection. */
function offsetMeters(
  point: readonly [number, number],
  start: readonly [number, number],
  end: readonly [number, number],
) {
  // Over a few hundred kilometres a flat projection at the segment's latitude is accurate to well
  // under a meter for this purpose.
  const metersPerLongitude = 111_320 * Math.cos((start[1] * Math.PI) / 180)
  const metersPerLatitude = 110_540
  const px = (point[0] - start[0]) * metersPerLongitude
  const py = (point[1] - start[1]) * metersPerLatitude
  const ex = (end[0] - start[0]) * metersPerLongitude
  const ey = (end[1] - start[1]) * metersPerLatitude
  const lengthSquared = ex * ex + ey * ey
  if (lengthSquared === 0) return Math.hypot(px, py)
  const along = Math.max(0, Math.min(1, (px * ex + py * ey) / lengthSquared))
  return Math.hypot(px - along * ex, py - along * ey)
}

/** Douglas-Peucker: the points that keep the line within `toleranceMeters` of the original. */
function simplifyLine(
  line: ReadonlyArray<[number, number]>,
  toleranceMeters: number,
): Array<[number, number]> {
  const keep = new Uint8Array(line.length)
  keep[0] = 1
  keep[line.length - 1] = 1
  // An explicit stack instead of recursion: a full route can have ten thousand points.
  const stack: Array<[number, number]> = [[0, line.length - 1]]
  while (stack.length > 0) {
    const [first, last] = stack.pop() ?? [0, 0]
    let farthest = -1
    let farthestOffset = toleranceMeters
    for (let index = first + 1; index < last; index++) {
      const offset = offsetMeters(line[index], line[first], line[last])
      if (offset > farthestOffset) {
        farthest = index
        farthestOffset = offset
      }
    }
    if (farthest === -1) continue
    keep[farthest] = 1
    stack.push([first, farthest], [farthest, last])
  }
  return line.filter((_, index) => keep[index] === 1)
}

/**
 * Keeps at most `limit` points of a road line, always with both ends, so a map draws it cheaply.
 * Points are dropped only where the road runs nearly straight, so corners and bends stay where
 * the road is: picking every n-th point instead cuts corners through places with no road. The
 * allowed offset starts at one meter and doubles until the line fits.
 */
export function thinRouteLine(
  line: ReadonlyArray<[number, number]>,
  limit = 2000,
): Array<[number, number]> {
  if (line.length <= limit) return [...line]
  let tolerance = 1
  let thinned = simplifyLine(line, tolerance)
  while (thinned.length > limit) {
    tolerance *= 2
    thinned = simplifyLine(line, tolerance)
  }
  return thinned
}

/**
 * The road route with its full line, for the business trip map. The full shape follows every
 * bend; OSRM's `simplified` overview keeps a few dozen points for a whole trip, and the drawn line
 * then crosses fields and rivers between them. `thinRouteLine` reduces it without leaving the road. Needs the server's route
 * geometry, switched on in compose.osrm.yaml since 2026-12-17; a server still running without it
 * refuses the request, and the caller falls back to the next provider or a straight line.
 */
export async function requestOsrmRouteLine(
  baseUrl: string,
  from: TravelPoint,
  to: TravelPoint,
): Promise<{ route: TravelRoute; line: Array<[number, number]> }> {
  const url = new URL(
    `/route/v1/driving/${osrmCoordinate(from)};${osrmCoordinate(to)}`,
    baseUrl,
  )
  url.searchParams.set('overview', 'full')
  url.searchParams.set('geometries', 'geojson')
  url.searchParams.set('steps', 'false')
  url.searchParams.set('alternatives', 'false')
  url.searchParams.set('skip_waypoints', 'true')
  const body = await fetchGeocodingJson(url, routeLineSchema)
  const { distance, duration, geometry } = body.routes[0]
  return {
    route: { meters: Math.round(distance), seconds: Math.round(duration) },
    line: thinRouteLine(geometry.coordinates),
  }
}
