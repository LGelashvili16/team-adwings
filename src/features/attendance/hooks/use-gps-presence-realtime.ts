import { useQueryClient } from '@tanstack/react-query'
import { useRealtimeEvents } from '#/hooks/use-realtime-events'
import { gpsPresenceRealtimeSchema } from '#/features/gps/gps.schemas'
import { attendanceKey } from '../attendance.queries'

/** Refreshes the signed-in employee's attendance overview when their GPS zone presence changes. */
export function useGpsPresenceRealtime(actorId: string) {
  const client = useQueryClient()
  useRealtimeEvents('gps-presence', (input) => {
    const parsed = gpsPresenceRealtimeSchema.safeParse(input)
    if (parsed.success && parsed.data.recipientId === actorId)
      void client.invalidateQueries({ queryKey: attendanceKey(actorId) })
  })
}
