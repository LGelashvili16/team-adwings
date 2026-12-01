import '@tanstack/react-start/server-only'
import { deviceRealtimeEvent } from './attendance-security.service.server'
import type { RealtimeHandler } from '#/lib/realtime/events-response.server'

export const deviceRealtimeHandler: RealtimeHandler = {
  topic: 'devices',
  snapshot: async (actor) => {
    const data = await deviceRealtimeEvent(actor, false)
    return data ? { event: 'devices', data } : null
  },
  changed: async (actor, signal) => {
    const data = await deviceRealtimeEvent(actor, true, signal)
    return data ? { event: 'devices', data } : null
  },
}
