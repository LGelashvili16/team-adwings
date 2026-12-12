import { queryOptions } from '@tanstack/react-query'
import { getGuide } from './guide.functions'

export const guideKey = (actorId: string) => ['guide', actorId] as const

/** The guide is static per deployment, so one read per session is enough. */
export const guideQuery = (actorId: string) =>
  queryOptions({
    queryKey: guideKey(actorId),
    queryFn: () => getGuide(),
    staleTime: Infinity,
    retry: false,
  })
