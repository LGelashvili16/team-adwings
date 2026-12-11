import { defineTask } from 'nitro/task'
import { purgeExpiredNotifications } from '#/features/notifications/server/notification-retention.service.server'

export default defineTask({
  async run() {
    try {
      return { result: await purgeExpiredNotifications() }
    } catch {
      // Nitro logs task errors; never leak database internals or notification content.
      throw new Error('Notification retention task failed')
    }
  },
})
