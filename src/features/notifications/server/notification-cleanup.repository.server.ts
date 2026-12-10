import '@tanstack/react-start/server-only'
import { count, sql } from 'drizzle-orm'
import { db } from '#/db'
import { notification, notificationCleanupAudit } from '#/db/schema'
import { signalRealtimeBatch } from '#/lib/realtime/postgres-events.server'
import type { RealtimeSignal } from '#/lib/realtime/realtime.schemas'
import { notificationRetentionIntervals } from '../notification-cleanup.schemas'
import type { NotificationRetentionPeriod } from '../notification-cleanup.schemas'
import type { NotificationCleanupPreview } from '../notifications.types'
import type { NotificationTransaction } from './notifications.repository.server'

type Executor = NotificationTransaction | typeof db

/**
 * Resolves the cutoff on the database clock, the same clock that stamps notification.created_at,
 * so the preview and the deletion agree regardless of the application server's clock.
 * Calendar months and years follow PostgreSQL interval rules, matching the Georgian labels.
 */
async function readCutoff(
  executor: Executor,
  period: NotificationRetentionPeriod,
) {
  const { weeks, months, years } = notificationRetentionIntervals[period]
  const result = await executor.execute<{ cutoff_at: string }>(
    sql`select to_char((now() - make_interval(years => ${years}::int, months => ${months}::int, weeks => ${weeks}::int)) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cutoff_at`,
  )
  const cutoffAt = result.rows[0]?.cutoff_at
  if (!cutoffAt) throw new Error('Notification cleanup cutoff is unavailable.')
  return cutoffAt
}

/** Read-only estimate shown before confirmation; the deletion recounts inside its own transaction. */
export async function previewNotificationCleanup(
  period: NotificationRetentionPeriod,
): Promise<NotificationCleanupPreview> {
  const cutoffAt = await readCutoff(db, period)
  // An aggregate without grouping always returns exactly one row, even for an empty table.
  const [{ totalCount, deletableCount }] = await db
    .select({
      totalCount: count(),
      deletableCount: count(
        sql`case when ${notification.createdAt} < ${cutoffAt}::timestamptz then 1 end`,
      ),
    })
    .from(notification)
  return { cutoffAt, totalCount, deletableCount }
}

/**
 * Permanently removes every recipient's notifications created before the cutoff and records the audit row atomically.
 * Rows are summarized per recipient in SQL so a large cleanup never loads deleted notifications into memory.
 */
export function purgeNotificationsBefore(
  actorId: string,
  period: NotificationRetentionPeriod,
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local statement_timeout = '60s'`)
    await tx.execute(sql`set local lock_timeout = '5s'`)
    // Concurrent cleanups queue behind each other so each audit row reports its own deletions.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('team-adwings-notification-cleanup'))`,
    )
    const cutoffAt = await readCutoff(tx, period)
    const result = await tx.execute<{
      recipient_id: string
      deleted_count: number
      had_complaint: boolean
    }>(sql`
      with deleted as (
        delete from ${notification}
        where ${notification.createdAt} < ${cutoffAt}::timestamptz
        returning ${notification.recipientId} as recipient_id, ${notification.complaintId} as complaint_id
      )
      select recipient_id, count(*)::int as deleted_count, bool_or(complaint_id is not null) as had_complaint
      from deleted
      group by recipient_id
    `)
    const deletedCount = result.rows.reduce(
      (total, row) => total + Number(row.deleted_count),
      0,
    )
    await tx.insert(notificationCleanupAudit).values({
      actorId,
      retentionPeriod: period,
      cutoffAt: new Date(cutoffAt),
      deletedCount,
    })
    // Open inboxes and complaint unread indicators refresh only for recipients who actually lost rows.
    const signals: Array<RealtimeSignal> = result.rows.flatMap((row) => [
      { topic: 'notifications', recipientId: row.recipient_id },
      ...(row.had_complaint
        ? [{ topic: 'complaints' as const, recipientId: row.recipient_id }]
        : []),
    ])
    await signalRealtimeBatch(tx, signals)
    return { cutoffAt, deletedCount }
  })
}
