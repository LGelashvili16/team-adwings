import { queryOptions } from '@tanstack/react-query'
import {
  getBusinessTripDefaultsFn,
  getBusinessTripFn,
  getBusinessTripsFn,
  getOwnCurrentBusinessTripFn,
  previewBusinessTripRouteFn,
  searchBusinessTripCandidatesFn,
} from './business-trips.functions'
import type {
  BusinessTripSearch,
  TripCandidateSearch,
  TripRoutePreviewInput,
} from './business-trips.schemas'

export const businessTripsKey = ['business-trips'] as const

function unwrap<T>(
  result: { ok: true; value: T } | { ok: false; message: string },
) {
  if (!result.ok) throw new Error(result.message)
  return result.value
}

export function businessTripListQuery(
  actorId: string,
  search: BusinessTripSearch,
) {
  return queryOptions({
    queryKey: [...businessTripsKey, actorId, 'list', search],
    queryFn: async () => unwrap(await getBusinessTripsFn({ data: search })),
    retry: false,
    staleTime: 15_000,
  })
}

export function businessTripQuery(actorId: string, tripId: string) {
  return queryOptions({
    queryKey: [...businessTripsKey, actorId, 'detail', tripId],
    queryFn: async () => unwrap(await getBusinessTripFn({ data: { tripId } })),
    retry: false,
    staleTime: 15_000,
  })
}

export function businessTripDefaultsQuery(actorId: string) {
  return queryOptions({
    queryKey: [...businessTripsKey, actorId, 'defaults'],
    queryFn: async () => unwrap(await getBusinessTripDefaultsFn()),
    retry: false,
    staleTime: 60_000,
  })
}

export function businessTripCandidatesQuery(
  actorId: string,
  search: TripCandidateSearch,
) {
  return queryOptions({
    queryKey: [...businessTripsKey, actorId, 'candidates', search],
    queryFn: async () =>
      unwrap(await searchBusinessTripCandidatesFn({ data: search })),
    retry: false,
    staleTime: 30_000,
  })
}

/** About 1 m precision, so tiny pin moves share one cached route. */
const roundPoint = (point: { latitude: number; longitude: number }) => ({
  latitude: Math.round(point.latitude * 1e5) / 1e5,
  longitude: Math.round(point.longitude * 1e5) / 1e5,
})

/** Road route and line between two points for the stop picker and the trip map. */
export function businessTripRoutePreviewQuery(
  actorId: string,
  input: TripRoutePreviewInput,
) {
  const data = { from: roundPoint(input.from), to: roundPoint(input.to) }
  return queryOptions({
    queryKey: [...businessTripsKey, actorId, 'route-preview', data],
    queryFn: async ({ signal }) =>
      unwrap(await previewBusinessTripRouteFn({ data, signal })),
    retry: false,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnWindowFocus: false,
  })
}

/** The signed-in person's trip today; the clock card shows a banner instead of the buttons. */
export function ownCurrentBusinessTripQuery(actorId: string) {
  return queryOptions({
    queryKey: [...businessTripsKey, actorId, 'own-current'],
    queryFn: async () => unwrap(await getOwnCurrentBusinessTripFn()),
    retry: false,
    staleTime: 5 * 60_000,
  })
}
