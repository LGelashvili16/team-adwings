// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import {
  notificationRetentionBatchSize,
  notificationRetentionMaxBatches,
  purgeExpiredNotifications,
} from './notification-retention.service.server'

const deleteNotificationBatch =
  vi.fn<(cutoff: Date, limit: number) => Promise<number>>()

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('./notification-retention.repository.server', () => ({
  deleteNotificationBatch: (cutoff: Date, limit: number) =>
    deleteNotificationBatch(cutoff, limit),
}))

beforeEach(() => deleteNotificationBatch.mockReset())

it('deletes notifications older than exactly 30 days and stops after a partial batch', async () => {
  deleteNotificationBatch
    .mockResolvedValueOnce(notificationRetentionBatchSize)
    .mockResolvedValueOnce(12)
  const result = await purgeExpiredNotifications({
    now: new Date('2026-12-11T23:00:00.000Z'),
  })
  expect(result).toEqual({
    cutoffAt: '2026-11-11T23:00:00.000Z',
    deletedCount: notificationRetentionBatchSize + 12,
  })
  expect(deleteNotificationBatch).toHaveBeenCalledTimes(2)
  expect(deleteNotificationBatch).toHaveBeenCalledWith(
    new Date('2026-11-11T23:00:00.000Z'),
    notificationRetentionBatchSize,
  )
})

it('leaves a very large backlog for the next daily run instead of running unbounded', async () => {
  deleteNotificationBatch.mockResolvedValue(notificationRetentionBatchSize)
  const result = await purgeExpiredNotifications({
    now: new Date('2026-12-11T23:00:00.000Z'),
  })
  expect(deleteNotificationBatch).toHaveBeenCalledTimes(
    notificationRetentionMaxBatches,
  )
  expect(result.deletedCount).toBe(
    notificationRetentionBatchSize * notificationRetentionMaxBatches,
  )
})
