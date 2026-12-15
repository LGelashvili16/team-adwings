// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { gpsPresenceRealtimeHandler } from './gps-presence-stream.server'
import type { Actor } from '#/lib/authorization/actor'

vi.mock('@tanstack/react-start/server-only', () => ({}))

const actor: Actor = {
  id: 'crew',
  name: 'დათო',
  roles: ['employee'],
  email: null,
  emailVerified: false,
}

it('wakes only the addressed crew member and sends no snapshot', async () => {
  expect(await gpsPresenceRealtimeHandler.snapshot(actor)).toBeNull()
  expect(
    await gpsPresenceRealtimeHandler.changed(actor, {
      topic: 'gps-presence',
      recipientId: 'other',
    }),
  ).toBeNull()
  expect(
    await gpsPresenceRealtimeHandler.changed(actor, { topic: 'gps-presence' }),
  ).toBeNull()
  expect(
    await gpsPresenceRealtimeHandler.changed(actor, {
      topic: 'gps-presence',
      recipientId: 'crew',
    }),
  ).toEqual({ event: 'gps-presence', data: { recipientId: 'crew' } })
})
