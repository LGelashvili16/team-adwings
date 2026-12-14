import '@tanstack/react-start/server-only'
import type { RealtimeHandler } from '#/lib/realtime/events-response.server'

/**
 * Personal wake-up when the actor's crew tracker enters or leaves a job zone. Only the
 * addressed account receives it and it carries no content; the dashboard refetches its
 * own overview, which the server scopes to the signed-in employee. There is no snapshot:
 * the overview already polls, which also covers signals missed while reconnecting.
 */
export const gpsPresenceRealtimeHandler: RealtimeHandler = {
  topic: 'gps-presence',
  snapshot: () => Promise.resolve(null),
  changed: (actor, signal) =>
    Promise.resolve(
      signal.recipientId === actor.id
        ? { event: 'gps-presence', data: { recipientId: actor.id } }
        : null,
    ),
}
