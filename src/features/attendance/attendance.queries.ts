import { queryOptions } from '@tanstack/react-query'
import {
  isTransientRequestError,
  retryTransientRequest,
} from '#/lib/query/transient-request-error'
import { readMyAttendance } from './attendance.functions'

export const attendanceKey = (actorId: string) =>
  ['my-attendance', actorId] as const
export const attendanceOptions = (actorId: string) =>
  queryOptions({
    queryKey: attendanceKey(actorId),
    queryFn: () => readMyAttendance(),
    staleTime: 15_000,
    // Keep polling through transient network failures so a tab that was in the
    // background recovers by itself; stop only for permanent or business failures.
    refetchInterval: (query) => (keepsRefreshing(query.state) ? 60_000 : false),
    refetchOnWindowFocus: (query) => keepsRefreshing(query.state),
    retry: retryTransientRequest,
  })

function keepsRefreshing(state: {
  error: unknown
  data?: { ok: boolean } | undefined
}) {
  if (state.data?.ok === false) return false
  return !state.error || isTransientRequestError(state.error)
}
