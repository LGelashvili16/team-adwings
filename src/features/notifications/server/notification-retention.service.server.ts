import '@tanstack/react-start/server-only'
import { notificationRetentionDays } from '../notification-retention'
import * as repository from './notification-retention.repository.server'

const dayMs = 24 * 60 * 60 * 1000
export const notificationRetentionBatchSize = 5000
/** Caps one run at one million rows; anything left over is picked up by the next daily run. */
export const notificationRetentionMaxBatches = 200

/**
 * Trusted system workflow run by the daily scheduled task, never by a user request.
 * Deletes every account's notifications older than the retention period in small batches,
 * so a large backlog never holds long locks on the inbox table.
 */
export async function purgeExpiredNotifications(options?: { now?: Date }) {
  const now = options?.now ?? new Date()
  const cutoff = new Date(now.getTime() - notificationRetentionDays * dayMs)
  let deletedCount = 0
  for (let batch = 0; batch < notificationRetentionMaxBatches; batch++) {
    const deleted = await repository.deleteNotificationBatch(
      cutoff,
      notificationRetentionBatchSize,
    )
    deletedCount += deleted
    if (deleted < notificationRetentionBatchSize) break
  }
  return { cutoffAt: cutoff.toISOString(), deletedCount }
}
