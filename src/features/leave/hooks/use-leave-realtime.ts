import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useRealtimeEvents } from '#/hooks/use-realtime-events'
import { leaveKey } from '../leave.queries'
import { leaveRealtimeSchema } from '../leave.schemas'

/** Sidebar indicator flags; the server recomputes them for this account on every leave event. */
export function useLeaveRealtime(actorId: string) {
  const client = useQueryClient()
  const [hasPendingLeaveRequests, setHasPendingLeaveRequests] = useState(false)
  const [hasUnreadOwnLeave, setHasUnreadOwnLeave] = useState(false)
  useRealtimeEvents('leave', (input) => {
    const parsed = leaveRealtimeSchema.safeParse(input)
    if (!parsed.success) return
    setHasPendingLeaveRequests(parsed.data.hasPendingLeaveRequests)
    setHasUnreadOwnLeave(parsed.data.hasUnreadOwnLeave)
    // Seen receipts arrive unchanged, so an open list keeps its row dots until the next visit.
    if (parsed.data.changed)
      void client.invalidateQueries({ queryKey: [...leaveKey, actorId] })
  })
  return { hasPendingLeaveRequests, hasUnreadOwnLeave }
}
