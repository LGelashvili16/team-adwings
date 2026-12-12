// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import {
  gpsRetentionBatchSize,
  gpsRetentionMaxBatches,
  purgeExpiredGpsPositions,
} from './gps-retention.service.server'

const listGpsDeviceIds = vi.fn<() => Promise<Array<{ id: string }>>>()
const deleteGpsPositionBatch =
  vi.fn<(deviceId: string, cutoff: Date, limit: number) => Promise<number>>()

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('./gps-retention.repository.server', () => ({
  listGpsDeviceIds: () => listGpsDeviceIds(),
  deleteGpsPositionBatch: (deviceId: string, cutoff: Date, limit: number) =>
    deleteGpsPositionBatch(deviceId, cutoff, limit),
}))

beforeEach(() => {
  listGpsDeviceIds.mockReset()
  deleteGpsPositionBatch.mockReset()
})

it("deletes each tracker's points older than six calendar months until a partial batch", async () => {
  listGpsDeviceIds.mockResolvedValue([{ id: 'tracker-a' }, { id: 'tracker-b' }])
  deleteGpsPositionBatch
    .mockResolvedValueOnce(gpsRetentionBatchSize)
    .mockResolvedValueOnce(3)
    .mockResolvedValueOnce(0)
  const result = await purgeExpiredGpsPositions({
    now: new Date('2026-12-11T23:00:00.000Z'),
  })
  const cutoff = deleteGpsPositionBatch.mock.calls[0][1]
  // Six calendar months back, not 180 days.
  expect(cutoff.getUTCFullYear()).toBe(2026)
  expect(cutoff.getUTCMonth()).toBe(5)
  expect(result.deletedCount).toBe(gpsRetentionBatchSize + 3)
  expect(deleteGpsPositionBatch.mock.calls.map(([id]) => id)).toEqual([
    'tracker-a',
    'tracker-a',
    'tracker-b',
  ])
})

it('caps one run across all trackers so the next daily run continues the backlog', async () => {
  listGpsDeviceIds.mockResolvedValue([{ id: 'tracker-a' }, { id: 'tracker-b' }])
  deleteGpsPositionBatch.mockResolvedValue(gpsRetentionBatchSize)
  await purgeExpiredGpsPositions({ now: new Date('2026-12-11T23:00:00.000Z') })
  expect(deleteGpsPositionBatch).toHaveBeenCalledTimes(gpsRetentionMaxBatches)
})
