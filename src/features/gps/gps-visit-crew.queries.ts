import { queryOptions } from '@tanstack/react-query'
import { getGpsVisitCrew } from './gps-visit-crew.functions'

export const gpsVisitCrewKey = (actorId: string, visitId: string) =>
  ['gps-visit-crew', actorId, visitId] as const

export const gpsVisitCrewOptions = (actorId: string, visitId: string) =>
  queryOptions({
    queryKey: gpsVisitCrewKey(actorId, visitId),
    queryFn: () => getGpsVisitCrew({ data: { visitId } }),
    staleTime: 0,
  })
