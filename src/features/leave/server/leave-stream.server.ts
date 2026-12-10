import '@tanstack/react-start/server-only'
import { leaveRealtimeState } from './leave.service.server'
import type { RealtimeHandler } from '#/lib/realtime/events-response.server'

export const leaveRealtimeHandler: RealtimeHandler = {
  topic: 'leave',
  snapshot: async (actor) => {
    const data = await leaveRealtimeState(actor)
    return data ? { event: 'leave', data } : null
  },
  changed: async (actor, signal) => {
    const data = await leaveRealtimeState(actor, signal)
    return data ? { event: 'leave', data } : null
  },
}
