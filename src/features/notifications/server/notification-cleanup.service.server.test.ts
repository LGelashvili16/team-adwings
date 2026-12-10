// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import {
  readNotificationCleanupPreview,
  runNotificationCleanup,
} from './notification-cleanup.service.server'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import type { Actor } from '#/lib/authorization/actor'
import type { Role } from '#/lib/authorization/permissions'

const previewNotificationCleanup = vi.fn((_period: string) =>
  Promise.resolve({
    cutoffAt: '2026-11-11T00:00:00.000000Z',
    totalCount: 340,
    deletableCount: 120,
  }),
)
const purgeNotificationsBefore = vi.fn((_actorId: string, _period: string) =>
  Promise.resolve({
    cutoffAt: '2026-11-11T00:00:00.000000Z',
    deletedCount: 120,
  }),
)

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('./notification-cleanup.repository.server', () => ({
  previewNotificationCleanup: (period: string) =>
    previewNotificationCleanup(period),
  purgeNotificationsBefore: (actorId: string, period: string) =>
    purgeNotificationsBefore(actorId, period),
}))

function actor(roles: Array<Role>, overrides?: Actor['permissionOverrides']) {
  return {
    id: `user-${roles.join('-')}`,
    name: 'ტესტი',
    email: null,
    emailVerified: false,
    roles,
    ...(overrides ? { permissionOverrides: overrides } : {}),
  } satisfies Actor
}

beforeEach(() => {
  previewNotificationCleanup.mockClear()
  purgeNotificationsBefore.mockClear()
})

it('lets administrators preview and run a company-wide cleanup with the chosen retention', async () => {
  const admin = actor(['admin'])
  await expect(
    readNotificationCleanupPreview(admin, { retentionPeriod: '2w' }),
  ).resolves.toMatchObject({ deletableCount: 120 })
  expect(previewNotificationCleanup).toHaveBeenCalledWith('2w')

  await expect(
    runNotificationCleanup(admin, { retentionPeriod: '1m' }),
  ).resolves.toEqual({
    cutoffAt: '2026-11-11T00:00:00.000000Z',
    deletedCount: 120,
  })
  // The audit actor comes from the trusted session, never from the request body.
  expect(purgeNotificationsBefore).toHaveBeenCalledWith(admin.id, '1m')
})

it('refuses accounts without notification administration, including managers and denied admins', async () => {
  for (const subject of [
    actor(['employee']),
    actor(['hr_manager']),
    actor(['supervisor']),
    actor(['accountant']),
    actor(['admin'], { allow: [], deny: ['notifications.configure'] }),
  ]) {
    await expect(
      readNotificationCleanupPreview(subject, { retentionPeriod: '1w' }),
    ).rejects.toBeInstanceOf(AuthorizationError)
    await expect(
      runNotificationCleanup(subject, { retentionPeriod: '1w' }),
    ).rejects.toBeInstanceOf(AuthorizationError)
  }
  expect(previewNotificationCleanup).not.toHaveBeenCalled()
  expect(purgeNotificationsBefore).not.toHaveBeenCalled()
})

it('rejects retention choices outside the allowed list before touching the database', async () => {
  const admin = actor(['owner'])
  for (const input of [
    { retentionPeriod: '1d' },
    { retentionPeriod: 0 },
    { retentionPeriod: '1w', actorId: 'someone-else' },
    {},
    null,
  ]) {
    await expect(runNotificationCleanup(admin, input)).rejects.toThrow()
  }
  expect(purgeNotificationsBefore).not.toHaveBeenCalled()
})
