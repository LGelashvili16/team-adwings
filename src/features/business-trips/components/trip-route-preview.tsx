import { useQuery } from '@tanstack/react-query'
import { businessTripRoutePreviewQuery } from '../business-trips.queries'

/** A place a previewed route can start from: the trip's start or an earlier stop. */
export type TripRouteStart = {
  id: string
  label: string
  latitude: number
  longitude: number
  /** `office` and `custom` are the trip's own start; `stop` is an earlier stop. */
  kind: 'office' | 'custom' | 'stop'
  /** Order of an earlier stop, from 1; null for the trip's start. */
  number: number | null
}

type Point = { latitude: number; longitude: number }

/** The road route between two points from the server, cached by rounded coordinates. */
export function useTripRoute(
  actorId: string,
  from: Point | null,
  to: Point | null,
) {
  return useQuery({
    ...businessTripRoutePreviewQuery(actorId, {
      from: from ?? { latitude: 0, longitude: 0 },
      to: to ?? { latitude: 0, longitude: 0 },
    }),
    enabled: from !== null && to !== null,
  })
}
