// @vitest-environment node
import { expect, it, vi } from 'vitest'
import {
  deleteAllOwnNotifications,
  deleteOwnNotification,
  listOwnNotifications,
  markOwnNotificationsSeen,
} from './notifications.service.server'
import type { Actor } from '#/lib/authorization/actor'

const deleteForRecipient = vi.fn((_recipientId: string, _id: string) =>
  Promise.resolve({ deletedCount: 1 }),
)
const deleteAllForRecipient = vi.fn((_recipientId: string) =>
  Promise.resolve({ deletedCount: 3 }),
)

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('./notifications.repository.server', () => ({
  listForRecipient: () =>
    Promise.resolve({
      unseenCount: 1,
      totalCount: 1,
      items: [
        {
          id: '019aac01-0000-7000-8000-000000000009',
          title: 'საჩივრის განახლება',
          body: 'საჩივართან დაკავშირებული ახალი ინფორმაცია ხელმისაწვდომია.',
          destination: null,
          announcementId: null,
          complaintId: '019aac01-0000-7000-8000-000000000001',
          subjectUserId: null,
          subjectName: null,
          subjectAssigned: false,
          createdAt: new Date('2026-11-11T00:00:00Z'),
          seenAt: null,
        },
      ],
    }),
  deleteForRecipient: (recipientId: string, id: string) =>
    deleteForRecipient(recipientId, id),
  deleteAllForRecipient: (recipientId: string) =>
    deleteAllForRecipient(recipientId),
  markSeenForRecipient: (recipientId: string, ids: Array<string>) =>
    markSeenForRecipient(recipientId, ids),
}))
const markSeenForRecipient = vi.fn((_recipientId: string, ids: Array<string>) =>
  Promise.resolve({ updatedCount: ids.length }),
)

it('marks only the authenticated reader inbox and rejects unauthenticated or malformed requests', async () => {
  const actor: Actor = {
    id: 'worker',
    name: 'ტესტი',
    email: null,
    emailVerified: false,
    roles: ['employee'],
  }
  const id = '019aac01-0000-7000-8000-000000000001'
  await expect(markOwnNotificationsSeen(null, { ids: [id] })).rejects.toThrow()
  await expect(
    markOwnNotificationsSeen(actor, { ids: ['not-a-uuid'] }),
  ).rejects.toThrow()
  await expect(
    markOwnNotificationsSeen(actor, { ids: [id], recipientId: 'other' }),
  ).resolves.toEqual({ updatedCount: 1 })
  // The recipient always comes from the session, never from client input.
  expect(markSeenForRecipient).toHaveBeenCalledWith('worker', [id])
})
it.each([false, true])(
  'uses a reachable complaint destination for partial grants: manage=%s',
  async (manage) => {
    const actor: Actor = {
      id: 'worker',
      name: 'ტესტი',
      email: null,
      emailVerified: false,
      roles: ['hr_manager'],
      permissionOverrides: {
        allow: [],
        deny: manage ? [] : ['manage.access'],
      },
    }
    const result = await listOwnNotifications(actor, { limit: 5, offset: 0 })
    expect(result.items[0]).toEqual({
      id: '019aac01-0000-7000-8000-000000000009',
      title: 'საჩივრის განახლება',
      body: 'საჩივართან დაკავშირებული ახალი ინფორმაცია ხელმისაწვდომია.',
      link: {
        to: manage ? '/manage/complaints' : '/complaints',
        search: { complaintId: '019aac01-0000-7000-8000-000000000001' },
      },
      subjectName: null,
      createdAt: '2026-11-11T00:00:00.000Z',
      seenAt: null,
    })
  },
)

it('validates actor and id before deleting own notification', async () => {
  const actor: Actor = {
    id: 'worker',
    name: 'ტესტი',
    email: null,
    emailVerified: false,
    roles: ['employee'],
  }
  const id = '019aac01-0000-7000-8000-000000000001'
  await expect(deleteOwnNotification(null, { id })).rejects.toThrow()
  await expect(
    deleteOwnNotification(actor, { id: 'not-a-uuid' }),
  ).rejects.toThrow()
  await expect(deleteOwnNotification(actor, { id })).resolves.toEqual({
    deletedCount: 1,
  })
  expect(deleteForRecipient).toHaveBeenCalledWith('worker', id)
})

it('validates actor before deleting all own notifications', async () => {
  const actor: Actor = {
    id: 'worker',
    name: 'ტესტი',
    email: null,
    emailVerified: false,
    roles: ['employee'],
  }
  await expect(deleteAllOwnNotifications(null)).rejects.toThrow()
  await expect(deleteAllOwnNotifications(actor)).resolves.toEqual({
    deletedCount: 3,
  })
  expect(deleteAllForRecipient).toHaveBeenCalledWith('worker')
})
