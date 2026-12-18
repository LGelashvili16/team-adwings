import { queryOptions } from '@tanstack/react-query'
import {
  readAttendanceAttentionSummary,
  readCompanyAttendanceUsers,
  readCompanyUserAttendance,
} from './attendance.functions'
import {
  companyAttendanceListSchema,
  companyAttendanceUserSchema,
} from './company-attendance.schemas'
import { untilClockInUnlocks } from './attendance.queries'
import type { z } from 'zod'

export const companyAttendanceUsersQuery = (
  actorId: string,
  input: z.input<typeof companyAttendanceListSchema>,
) => {
  const data = companyAttendanceListSchema.parse(input)
  return queryOptions({
    queryKey: ['company-attendance-users', actorId, data],
    queryFn: async () => {
      const result = await readCompanyAttendanceUsers({ data })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  })
}
export const companyAttendanceUserQuery = (
  actorId: string,
  input: z.input<typeof companyAttendanceUserSchema>,
) => {
  const data = companyAttendanceUserSchema.parse(input)
  return queryOptions({
    queryKey: ['company-attendance-user', actorId, data],
    queryFn: async () => {
      const result = await readCompanyUserAttendance({ data })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    retry: false,
    // Also refetch right after the employee's rest period or night lock ends, so the notices clear on time.
    refetchInterval: (query) =>
      untilClockInUnlocks(
        query.state.data ?? undefined,
        query.state.dataUpdatedAt,
      ),
    refetchIntervalInBackground: false,
  })
}
/** HR dashboard summary; useAttendanceRealtime invalidates it on live attendance changes. */
export const attendanceAttentionQuery = (actorId: string) =>
  queryOptions({
    queryKey: ['company-attendance-attention', actorId],
    queryFn: async () => {
      const result = await readAttendanceAttentionSummary()
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  })
