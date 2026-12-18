import '@tanstack/react-start/server-only'
import {
  and,
  count,
  gt,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  sql,
  notExists,
} from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '#/db'
import {
  signalRealtime,
  signalRealtimeBatch,
} from '#/lib/realtime/postgres-events.server'
import {
  announcement,
  announcementRecipient,
  attendanceReviewer,
  notification,
  employee,
  user,
} from '#/db/schema'
import type { DeliverNotificationsInput } from '../notifications.schemas'

export type NotificationTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]

type LegacyDelivery = {
  complaintId?: string
  complaintActivityId?: string
  announcementId?: string
  allowInvited?: boolean
}
export async function insertDelivery(
  tx: NotificationTransaction,
  value: DeliverNotificationsInput,
  legacy?: LegacyDelivery,
) {
  const rows = await insertDeliveries(tx, [value], legacy)
  return rows.map(({ id, recipientId }) => ({ id, recipientId }))
}
export async function insertDeliveries(
  tx: NotificationTransaction,
  values: Array<DeliverNotificationsInput>,
  legacy?: LegacyDelivery,
) {
  const candidates = values.flatMap((value) =>
    [...new Set(value.recipientIds)]
      .filter((id) => id !== value.actorId)
      .map((recipientId) => ({
        recipientId,
        eventKey: value.eventKey,
        title: value.title,
        body: value.body,
        destination: value.destination ?? null,
        // A recipient never needs their own name repeated back to them.
        subjectUserId:
          value.subjectUserId && value.subjectUserId !== recipientId
            ? value.subjectUserId
            : null,
        liveToast: value.liveToast ?? true,
        complaintId: legacy?.complaintId,
        complaintActivityId: legacy?.complaintActivityId,
        announcementId: legacy?.announcementId,
      })),
  )
  const ids = [...new Set(candidates.map((row) => row.recipientId))]
  if (!ids.length) return []
  const recipients = await tx
    .select({ id: user.id })
    .from(user)
    .leftJoin(employee, eq(employee.userId, user.id))
    .where(
      and(
        inArray(user.id, ids),
        legacy?.allowInvited
          ? inArray(user.accessState, ['active', 'invited'])
          : eq(user.accessState, 'active'),
        sql`(${employee.id} is null or ${employee.status} = 'active')`,
      ),
    )
  if (!recipients.length) return []
  const eligible = new Set(recipients.map((row) => row.id))
  const rows = candidates.filter((row) => eligible.has(row.recipientId))
  const inserted: Array<{
    id: string
    recipientId: string
    eventKey: string | null
  }> = []
  for (let offset = 0; offset < rows.length; offset += 1000) {
    const batch = await tx
      .insert(notification)
      .values(rows.slice(offset, offset + 1000))
      .onConflictDoNothing()
      .returning({
        id: notification.id,
        recipientId: notification.recipientId,
        eventKey: notification.eventKey,
      })
    inserted.push(...batch)
  }
  await signalRealtimeBatch(
    tx,
    inserted.map((item) => ({
      topic: 'notifications',
      recipientId: item.recipientId,
      subjectId: item.id,
    })),
  )
  return inserted
}

/** Keeps every inbox alert's title in step with an edited announcement and refreshes those bells. */
export async function renameAnnouncement(
  tx: NotificationTransaction,
  announcementId: string,
  title: string,
) {
  const renamed = await tx
    .update(notification)
    .set({ title })
    .where(
      and(
        eq(notification.announcementId, announcementId),
        isNull(notification.deletedAt),
      ),
    )
    .returning({ recipientId: notification.recipientId })
  await signalRealtimeBatch(
    tx,
    renamed.map(({ recipientId }) => ({
      topic: 'notifications',
      recipientId,
    })),
  )
}

/** Removes a deleted announcement's alert from every inbox and refreshes each affected bell. */
export async function withdrawAnnouncement(
  tx: NotificationTransaction,
  announcementId: string,
) {
  const withdrawn = await tx
    .update(notification)
    .set({ deletedAt: sql`now()` })
    .where(
      and(
        eq(notification.announcementId, announcementId),
        isNull(notification.deletedAt),
      ),
    )
    .returning({ recipientId: notification.recipientId })
  await signalRealtimeBatch(
    tx,
    withdrawn.map(({ recipientId }) => ({
      topic: 'notifications',
      recipientId,
    })),
  )
}

export function announcementRecipients(
  tx: NotificationTransaction,
  id: string,
  afterId?: string,
) {
  return tx
    .select({ id: announcementRecipient.userId })
    .from(announcementRecipient)
    .where(
      and(
        eq(announcementRecipient.announcementId, id),
        afterId ? gt(announcementRecipient.userId, afterId) : undefined,
      ),
    )
    .orderBy(announcementRecipient.userId)
    .limit(1000)
}

export async function acknowledgeRelated(
  tx: NotificationTransaction,
  actorId: string,
  related: { complaintId: string } | { announcementId: string },
) {
  const updated = await tx
    .update(notification)
    .set({ seenAt: sql`now()` })
    .where(
      and(
        eq(notification.recipientId, actorId),
        isNull(notification.deletedAt),
        isNull(notification.seenAt),
        'complaintId' in related
          ? eq(notification.complaintId, related.complaintId)
          : eq(notification.announcementId, related.announcementId),
      ),
    )
    .returning({ id: notification.id })
  if (updated.length)
    await signalRealtime(tx, { topic: 'notifications', recipientId: actorId })
}

/**
 * Marks every still-unread entry of one business item as seen once someone has handled it, such
 * as the other reviewers' copies of a leave request that was just decided. Event keys of one item
 * share a prefix. The 30-day retention keeps this scan small; it uses no index on purpose.
 */
export async function settleEvents(
  tx: NotificationTransaction,
  eventKeyPrefix: string,
  exceptRecipientId?: string,
) {
  const settled = await tx
    .update(notification)
    .set({ seenAt: sql`now()` })
    .where(
      and(
        sql`starts_with(${notification.eventKey}, ${eventKeyPrefix})`,
        isNull(notification.deletedAt),
        isNull(notification.seenAt),
        exceptRecipientId
          ? sql`${notification.recipientId} <> ${exceptRecipientId}`
          : undefined,
      ),
    )
    .returning({ recipientId: notification.recipientId })
  await signalRealtimeBatch(
    tx,
    [...new Set(settled.map((row) => row.recipientId))].map((recipientId) => ({
      topic: 'notifications' as const,
      recipientId,
    })),
  )
}

export async function liveNotification(recipientId: string, id: string) {
  const subjectUser = alias(user, 'notification_subject_user')
  const subjectEmployee = alias(employee, 'notification_subject_employee')
  const [item] = await db
    .select({
      id: notification.id,
      title: notification.title,
      liveToast: notification.liveToast,
      destination: notification.destination,
      announcementId: notification.announcementId,
      complaintId: notification.complaintId,
      subjectUserId: notification.subjectUserId,
      // Same fields as the inbox list, so the toast and inbox apply one visibility rule.
      subjectName: sql<
        string | null
      >`coalesce(${subjectEmployee.fullName}, ${subjectUser.name})`,
      subjectAssigned: sql<boolean>`exists (
        select 1 from ${attendanceReviewer}
        where ${attendanceReviewer.reviewerId} = ${recipientId}
          and ${attendanceReviewer.employeeId} = ${subjectEmployee.id}
      )`,
    })
    .from(notification)
    .innerJoin(user, eq(user.id, notification.recipientId))
    .leftJoin(employee, eq(employee.userId, user.id))
    .leftJoin(subjectUser, eq(subjectUser.id, notification.subjectUserId))
    .leftJoin(subjectEmployee, eq(subjectEmployee.userId, subjectUser.id))
    .where(
      and(
        eq(notification.id, id),
        eq(notification.recipientId, recipientId),
        isNull(notification.deletedAt),
        sql`(${notification.liveToast} or ${notification.destination} is not null)`,
        isNull(notification.seenAt),
        eq(user.accessState, 'active'),
        sql`(${employee.id} is null or ${employee.status} = 'active')`,
      ),
    )
  return item
}

export async function listForRecipient(
  recipientId: string,
  limit: number,
  offset: number,
  options?: { scope?: 'all' | 'popup'; unreadOnly?: boolean },
) {
  const scope = options?.scope ?? 'all'
  const unreadOnly = options?.unreadOnly ?? false
  return db.transaction(
    async (tx) => {
      // Also hides self-delivery rows from publications created before author exclusion.
      const baseVisible = and(
        eq(notification.recipientId, recipientId),
        isNull(notification.deletedAt),
        scope === 'popup' ? isNull(notification.popupDismissedAt) : undefined,
        notExists(
          tx
            .select({ id: announcement.id })
            .from(announcement)
            .where(
              and(
                eq(announcement.id, notification.announcementId),
                eq(announcement.authorId, recipientId),
              ),
            ),
        ),
      )
      const subjectUser = alias(user, 'notification_subject_user')
      const subjectEmployee = alias(employee, 'notification_subject_employee')
      const listFilter = unreadOnly
        ? and(baseVisible, isNull(notification.seenAt))
        : baseVisible
      const items = await tx
        .select({
          id: notification.id,
          title: notification.title,
          body: notification.body,
          destination: notification.destination,
          announcementId: notification.announcementId,
          complaintId: notification.complaintId,
          createdAt: notification.createdAt,
          seenAt: notification.seenAt,
          subjectUserId: notification.subjectUserId,
          // Same display name the attendance directory uses. The service decides whether the reader may see it.
          subjectName: sql<
            string | null
          >`coalesce(${subjectEmployee.fullName}, ${subjectUser.name})`,
          // Current direct reviewer assignment; team-scoped readers see only assigned employees.
          subjectAssigned: sql<boolean>`exists (
            select 1 from ${attendanceReviewer}
            where ${attendanceReviewer.reviewerId} = ${recipientId}
              and ${attendanceReviewer.employeeId} = ${subjectEmployee.id}
          )`,
        })
        .from(notification)
        .leftJoin(subjectUser, eq(subjectUser.id, notification.subjectUserId))
        .leftJoin(subjectEmployee, eq(subjectEmployee.userId, subjectUser.id))
        .where(listFilter)
        .orderBy(desc(notification.createdAt), desc(notification.id))
        .limit(limit + 1)
        .offset(offset)
      const [summary] = await tx
        .select({
          unseenCount: sql<number>`count(*) filter (where ${isNull(notification.seenAt)})::int`,
          totalCount: count(),
        })
        .from(notification)
        .where(baseVisible)
      return {
        items,
        unseenCount: summary.unseenCount,
        totalCount: unreadOnly ? summary.unseenCount : summary.totalCount,
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

export async function dismissPopupForRecipient(recipientId: string) {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(notification)
      .set({ popupDismissedAt: sql`now()` })
      .where(
        and(
          eq(notification.recipientId, recipientId),
          isNull(notification.deletedAt),
          isNull(notification.popupDismissedAt),
        ),
      )
      .returning({ id: notification.id })
    if (updated.length)
      await signalRealtime(tx, { topic: 'notifications', recipientId })
    return { clearedCount: updated.length }
  })
}

export function markSeenForRecipient(recipientId: string, ids: Array<string>) {
  return setSeenForRecipient(recipientId, ids, true)
}
export function markAllSeenForRecipient(recipientId: string) {
  return setSeenForRecipient(recipientId, undefined, true)
}
export function markUnseenForRecipient(
  recipientId: string,
  ids: Array<string>,
) {
  return setSeenForRecipient(recipientId, ids, false)
}
async function setSeenForRecipient(
  recipientId: string,
  ids: Array<string> | undefined,
  seen: boolean,
) {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(notification)
      .set({ seenAt: seen ? sql`now()` : null })
      .where(
        and(
          eq(notification.recipientId, recipientId),
          isNull(notification.deletedAt),
          ids ? inArray(notification.id, ids) : undefined,
          seen ? isNull(notification.seenAt) : isNotNull(notification.seenAt),
        ),
      )
      .returning({ id: notification.id, complaintId: notification.complaintId })
    // Reading on any device reconciles the recipient's complaint dot after commit.
    if (updated.length)
      await signalRealtime(tx, { topic: 'notifications', recipientId })
    if (updated.some((item) => item.complaintId !== null))
      await signalRealtime(tx, { topic: 'complaints', recipientId })
    return { updatedCount: updated.length }
  })
}

export async function deleteForRecipient(recipientId: string, id: string) {
  return db.transaction(async (tx) => {
    const deleted = await tx
      .update(notification)
      .set({
        deletedAt: sql`now()`,
        seenAt: sql`coalesce(${notification.seenAt}, now())`,
      })
      .where(
        and(
          eq(notification.recipientId, recipientId),
          eq(notification.id, id),
          isNull(notification.deletedAt),
        ),
      )
      .returning({ id: notification.id, complaintId: notification.complaintId })
    if (deleted.length)
      await signalRealtime(tx, { topic: 'notifications', recipientId })
    if (deleted.some((item) => item.complaintId !== null))
      await signalRealtime(tx, { topic: 'complaints', recipientId })
    return { deletedCount: deleted.length }
  })
}

export async function deleteAllForRecipient(recipientId: string) {
  return db.transaction(async (tx) => {
    const deleted = await tx
      .update(notification)
      .set({
        deletedAt: sql`now()`,
        seenAt: sql`coalesce(${notification.seenAt}, now())`,
      })
      .where(
        and(
          eq(notification.recipientId, recipientId),
          isNull(notification.deletedAt),
        ),
      )
      .returning({ id: notification.id, complaintId: notification.complaintId })
    if (deleted.length)
      await signalRealtime(tx, { topic: 'notifications', recipientId })
    if (deleted.some((item) => item.complaintId !== null))
      await signalRealtime(tx, { topic: 'complaints', recipientId })
    return { deletedCount: deleted.length }
  })
}
