import { useQueryClient } from '@tanstack/react-query'
import { useRealtimeEvents } from '#/hooks/use-realtime-events'
import { attendanceRealtimeSchema } from '../company-attendance.schemas'

export function useAttendanceRealtime(actorId: string) {
  const client = useQueryClient()
  useRealtimeEvents('attendance', (input) => {
    const parsed = attendanceRealtimeSchema.safeParse(input)
    if (!parsed.success || parsed.data.recipientId !== actorId) return
    void client.invalidateQueries({
      queryKey: ['company-attendance-users', actorId],
    })
    void client.invalidateQueries({
      queryKey: ['company-attendance-user', actorId],
    })
    void client.invalidateQueries({
      queryKey: ['company-attendance-attention', actorId],
    })
  })
}
