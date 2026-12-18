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
    // A night clock-out lock and the evening rest period end by themselves, so refetch right
    // after the earlier one ends: the clock button then returns without a page refresh.
    refetchInterval: (query) =>
      keepsRefreshing(query.state)
        ? untilClockInUnlocks(
            query.state.data?.ok ? query.state.data.value : undefined,
            query.state.dataUpdatedAt,
          )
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

type ClockInLocks = {
  serverNow: string
  nightLock?: { endsAt: string } | null
  restPeriod?: { endsAt: string } | null
}

/**
 * Delay until a minute passes or the earliest clock-in lock still ahead ends. It is measured
 * against the server time of the last response plus the time elapsed since then, so a device
 * clock that runs fast or slow neither refetches too early nor misses the unlock. A lock that
 * already ended by the server's time is ignored, so a past window never causes rapid polling.
 */
export function untilClockInUnlocks(
  value: ClockInLocks | undefined,
  receivedAt: number,
  now = Date.now(),
) {
  if (!value) return 60_000
  const serverNow = Date.parse(value.serverNow)
  const ends = [value.nightLock?.endsAt, value.restPeriod?.endsAt]
    .filter((endsAt) => endsAt !== undefined)
    .map(Date.parse)
    .filter((endsAt) => endsAt > serverNow)
  if (ends.length === 0) return 60_000
  const remaining = Math.min(...ends) - (serverNow + (now - receivedAt))
  return Math.min(60_000, Math.max(1_000, remaining + 1_000))
}
