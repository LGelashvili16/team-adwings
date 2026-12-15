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
    // A night clock-out lock ends by itself, so refetch right after it ends to enable the button.
    refetchInterval: (query) =>
      keepsRefreshing(query.state)
        ? untilNightLockEnds(query.state.data)
        : false,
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

function untilNightLockEnds(
  data:
    | { ok: boolean; value?: { nightLock: { endsAt: string } | null } }
    | undefined,
) {
  const endsAt = data?.ok ? data.value?.nightLock?.endsAt : undefined
  if (!endsAt) return 60_000
  return Math.min(
    60_000,
    Math.max(1_000, Date.parse(endsAt) - Date.now() + 1_000),
  )
}
