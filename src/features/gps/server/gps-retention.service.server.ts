import '@tanstack/react-start/server-only'
import { subMonths } from 'date-fns'
import { gpsPositionRetentionMonths } from '../gps-retention'
import * as repository from './gps-retention.repository.server'

export const gpsRetentionBatchSize = 5000
/** Caps one run at one million rows across all trackers; the next daily run continues the rest. */
export const gpsRetentionMaxBatches = 200

/**
 * Trusted system workflow run by the daily scheduled task, never by a user request.
 * Deletes raw tracker points older than the retention period in small per-tracker batches.
 * Job visits and their crew rows are never touched: payroll and attendance read only those.
 */
export async function purgeExpiredGpsPositions(options?: { now?: Date }) {
  const now = options?.now ?? new Date()
  const cutoff = subMonths(now, gpsPositionRetentionMonths)
  const devices = await repository.listGpsDeviceIds()
  let deletedCount = 0
  let batches = 0
  for (const device of devices) {
    while (batches < gpsRetentionMaxBatches) {
      batches++
      const deleted = await repository.deleteGpsPositionBatch(
        device.id,
        cutoff,
        gpsRetentionBatchSize,
      )
      deletedCount += deleted
      if (deleted < gpsRetentionBatchSize) break
    }
  }
  return { cutoffAt: cutoff.toISOString(), deletedCount }
}
