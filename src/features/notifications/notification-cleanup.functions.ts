import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { permissionsMiddleware } from '#/lib/auth/auth.middleware'
import { notificationCleanupSchema } from './notification-cleanup.schemas'
import {
  readNotificationCleanupPreview,
  runNotificationCleanup,
} from './server/notification-cleanup.service.server'

export const getNotificationCleanupPreview = createServerFn({ method: 'GET' })
  .middleware([permissionsMiddleware('notifications.configure')])
  .validator(notificationCleanupSchema)
  .handler(async ({ context, data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return readNotificationCleanupPreview(context.actor, data)
  })

export const cleanUpOldNotifications = createServerFn({ method: 'POST' })
  .middleware([permissionsMiddleware('notifications.configure')])
  .validator(notificationCleanupSchema)
  .handler(async ({ context, data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    try {
      return {
        ok: true as const,
        value: await runNotificationCleanup(context.actor, data),
      }
    } catch {
      // Lock timeouts and database failures stay server-side; the admin gets a safe Georgian retry message.
      return {
        ok: false as const,
        message: 'ძველი შეტყობინებები ვერ წაიშალა. სცადეთ ხელახლა.',
      }
    }
  })
