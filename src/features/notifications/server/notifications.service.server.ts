import '@tanstack/react-start/server-only'
import type { DeliverNotificationsInput } from '../notifications.schemas'
import type { NotificationTransaction } from './notifications.repository.server'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  hasAnyPermission,
  hasPermission,
} from '#/lib/authorization/permissions'
import {
  deleteNotificationSchema,
  deliverNotificationsSchema,
  markNotificationsSeenSchema,
  notificationListSchema,
} from '../notifications.schemas'
import * as repository from './notifications.repository.server'
import type { Actor } from '#/lib/authorization/actor'
import type { NotificationList } from '../notifications.types'
import { presentNotification } from '../notification-destination'
import type { NotificationViewer } from '../notification-destination'

/** Caller owns recipient authorization and transaction; signals arrive after commit. */
export function deliverNotifications(
  tx: NotificationTransaction,
  input: DeliverNotificationsInput,
) {
  return repository.insertDelivery(tx, deliverNotificationsSchema.parse(input))
}

/** A single tick may deliver many distinct events; validate each before any writes. */
export function deliverNotificationBatch(
  tx: NotificationTransaction,
  values: Array<DeliverNotificationsInput>,
) {
  return repository.insertDeliveries(
    tx,
    values.map((value) => deliverNotificationsSchema.parse(value)),
  )
}

/**
 * Clears the remaining unread copies of a handled item for everyone else, so a request one
 * reviewer decided does not stay unread for every other reviewer. The prefix must end with the
 * separator after the item identity (for example `leave:<id>:`).
 */
export function settleNotifications(
  tx: NotificationTransaction,
  eventKeyPrefix: string,
  exceptRecipientId?: string,
) {
  if (!eventKeyPrefix.endsWith(':'))
    throw new Error('Notification event prefix must end with a separator.')
  return repository.settleEvents(tx, eventKeyPrefix, exceptRecipientId)
}

/** Complaint workflow owns authorization, recipient selection and the transaction. */
export async function deliverComplaintNotifications(
  tx: NotificationTransaction,
  value: {
    complaintId: string
    activityId: string
    recipientIds: Array<string>
    /** Kind of change, such as a new reply; never the complaint's topic or a name. */
    title?: string
  },
) {
  const inserted: Array<{ id: string; recipientId: string }> = []
  for (let offset = 0; offset < value.recipientIds.length; offset += 1000) {
    inserted.push(
      ...(await repository.insertDelivery(
        tx,
        deliverNotificationsSchema.parse({
          eventKey: `complaint:${value.activityId}`,
          recipientIds: value.recipientIds.slice(offset, offset + 1000),
          title: value.title ?? 'საჩივრის განახლება',
          body: 'საჩივართან დაკავშირებული ახალი ინფორმაცია ხელმისაწვდომია.',
          liveToast: false,
        }),
        {
          complaintId: value.complaintId,
          complaintActivityId: value.activityId,
        },
      )),
    )
  }
  return inserted
}

/** The complaint workflow owns the transaction and signals the resulting inbox state after commit. */
export async function acknowledgeComplaintNotifications(
  tx: NotificationTransaction,
  actorId: string,
  complaintId: string,
) {
  return repository.acknowledgeRelated(tx, actorId, { complaintId })
}

/** Announcement publication owns the transaction; inbox delivery must succeed or roll back with it. */
export async function deliverAnnouncementNotifications(
  tx: NotificationTransaction,
  value: { id: string; title: string },
) {
  const inserted: Array<{ id: string; recipientId: string }> = []
  let afterId: string | undefined
  for (;;) {
    const recipients = await repository.announcementRecipients(
      tx,
      value.id,
      afterId,
    )
    if (!recipients.length) break
    inserted.push(
      ...(await repository.insertDelivery(
        tx,
        deliverNotificationsSchema.parse({
          eventKey: `announcement:${value.id}`,
          recipientIds: recipients.map((item) => item.id),
          title: value.title,
          body: 'ახალი განცხადება გამოქვეყნდა. გახსენით სრულად სანახავად.',
          liveToast: false,
        }),
        { announcementId: value.id, allowInvited: true },
      )),
    )
    afterId = recipients.at(-1)!.id
  }
  return inserted
}
/** Announcement deletion owns the transaction; inbox alerts disappear together with the announcement. */
export function withdrawAnnouncementNotifications(
  tx: NotificationTransaction,
  id: string,
) {
  return repository.withdrawAnnouncement(tx, id)
}
/** Announcement edits own the transaction; inbox alerts show the edited title. */
export function renameAnnouncementNotifications(
  tx: NotificationTransaction,
  id: string,
  title: string,
) {
  return repository.renameAnnouncement(tx, id, title)
}
/** Explicit announcement reading also clears that recipient's corresponding inbox alert. */
export async function acknowledgeAnnouncementNotification(
  tx: NotificationTransaction,
  actorId: string,
  id: string,
) {
  return repository.acknowledgeRelated(tx, actorId, { announcementId: id })
}

export async function listOwnNotifications(
  actor: Actor | null,
  input: unknown,
): Promise<NotificationList> {
  if (!actor) throw new AuthorizationError()
  const { limit, offset, scope, unreadOnly } =
    notificationListSchema.parse(input)
  const result = await repository.listForRecipient(actor.id, limit, offset, {
    scope,
    unreadOnly,
  })
  const viewer = notificationViewer(actor)
  return {
    unseenCount: result.unseenCount,
    totalCount: result.totalCount,
    hasMore: result.items.length > limit,
    items: result.items.slice(0, limit).map((item) => ({
      id: item.id,
      title: item.title,
      body: item.body,
      ...presentNotification(item, viewer),
      createdAt: item.createdAt.toISOString(),
      seenAt: item.seenAt?.toISOString() ?? null,
    })),
  }
}

/** Reader capabilities used to gate notification links and subject names. */
export function notificationViewer(actor: Actor): NotificationViewer {
  return {
    id: actor.id,
    manage: hasPermission(actor, 'manage.access'),
    attendanceCompany: hasPermission(actor, 'attendance.read.all'),
    attendanceTeam: hasAnyPermission(actor, [
      'attendance.read.team',
      'timesheets.review.team',
    ]),
    devices: hasPermission(actor, 'attendance.devices.manage'),
    leaveReview: hasPermission(actor, 'leave.review'),
    complaintReview: hasAnyPermission(actor, [
      'complaints.review.all',
      'complaints.review.assigned',
    ]),
  }
}

export async function clearOwnNotificationPopup(actor: Actor | null) {
  if (!actor) throw new AuthorizationError()
  return repository.dismissPopupForRecipient(actor.id)
}

export async function markOwnNotificationsSeen(
  actor: Actor | null,
  input: unknown,
) {
  if (!actor) throw new AuthorizationError()
  const { ids } = markNotificationsSeenSchema.parse(input)
  return repository.markSeenForRecipient(actor.id, ids)
}

export async function markAllOwnNotificationsSeen(actor: Actor | null) {
  if (!actor) throw new AuthorizationError()
  return repository.markAllSeenForRecipient(actor.id)
}

export async function markOwnNotificationsUnseen(
  actor: Actor | null,
  input: unknown,
) {
  if (!actor) throw new AuthorizationError()
  const { ids } = markNotificationsSeenSchema.parse(input)
  return repository.markUnseenForRecipient(actor.id, ids)
}

export async function deleteOwnNotification(
  actor: Actor | null,
  input: unknown,
) {
  if (!actor) throw new AuthorizationError()
  const { id } = deleteNotificationSchema.parse(input)
  return repository.deleteForRecipient(actor.id, id)
}

export async function deleteAllOwnNotifications(actor: Actor | null) {
  if (!actor) throw new AuthorizationError()
  return repository.deleteAllForRecipient(actor.id)
}
