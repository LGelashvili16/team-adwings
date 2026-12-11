import '@tanstack/react-start/server-only'
import { sql } from 'drizzle-orm'
import { db } from '#/db'
import { signalRealtimeBatch } from '#/lib/realtime/postgres-events.server'
import type { RealtimeSignal } from '#/lib/realtime/realtime.schemas'

/**
 * Permanently deletes up to `limit` notifications created before the cutoff, across every inbox,
 * in one short transaction, and returns how many rows were removed.
 *
 * SKIP LOCKED lets both deployment slots run the daily task at once without waiting on each other.
 * No created_at index is needed: retention keeps the table at about a month of rows, so the scan
 * stays small, and the existing recipient indexes serve every inbox read.
 */
export function deleteNotificationBatch(cutoff: Date, limit: number) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local statement_timeout = '30s'`)
    await tx.execute(sql`set local lock_timeout = '5s'`)
    const result = await tx.execute<{
      recipient_id: string
      deleted_count: number
      had_complaint: boolean
    }>(sql`
      with doomed as (
        select id from notification
        where created_at < ${cutoff.toISOString()}::timestamptz
        limit ${limit}
        for update skip locked
      ), deleted as (
        delete from notification n using doomed
        where n.id = doomed.id
        returning n.recipient_id, n.complaint_id
      )
      select recipient_id, count(*)::int as deleted_count, bool_or(complaint_id is not null) as had_complaint
      from deleted
      group by recipient_id
    `)
    // Open inboxes and complaint unread indicators refresh only for recipients who actually lost rows.
    const signals: Array<RealtimeSignal> = result.rows.flatMap((row) => [
      { topic: 'notifications', recipientId: row.recipient_id },
      ...(row.had_complaint
        ? [{ topic: 'complaints' as const, recipientId: row.recipient_id }]
        : []),
    ])
    await signalRealtimeBatch(tx, signals)
    return result.rows.reduce(
      (total, row) => total + Number(row.deleted_count),
      0,
    )
  })
}
