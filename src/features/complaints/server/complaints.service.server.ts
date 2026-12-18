import '@tanstack/react-start/server-only'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  currentAuthorization,
  hasPermission,
} from '#/lib/authorization/permissions'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import {
  acknowledgeComplaintNotifications,
  deliverComplaintNotifications,
} from '#/features/notifications/server/notifications.service.server'
import type { Actor } from '#/lib/authorization/actor'
import {
  complaintAssignSchema,
  complaintDetailSchema,
  complaintListSchema,
  complaintReadSchema,
  complaintReplySchema,
  complaintReviewersSchema,
  complaintStatusChangeSchema,
  createComplaintSchema,
} from '../complaints.schemas'
import {
  canAssignComplaint,
  canChangeComplaintStatus,
  canManageComplaint,
  canReadComplaint,
  canReviewComplaints,
} from '../complaints.rules'
import type { ScopedComplaint } from '../complaints.rules'
import * as repository from './complaints.repository.server'
import { preferDedicatedRecipients } from '#/features/notifications/notification-recipients'

export class ComplaintWorkflowError extends Error {}
async function authorize(
  tx: repository.ComplaintTransaction,
  actor: Pick<Actor, 'id'> | null,
  lock = false,
) {
  if (!actor) throw new AuthorizationError()
  const current = await repository.currentAccount(tx, actor.id, lock)
  if (
    !current ||
    current.state !== 'active' ||
    (current.employment && current.employment !== 'active')
  )
    throw new AuthorizationError()
  return { id: actor.id, authorization: currentAuthorization(current) }
}
async function accessible(
  tx: repository.ComplaintTransaction,
  actor: Awaited<ReturnType<typeof authorize>>,
  id: string,
  lock = false,
) {
  const item = await repository.byId(tx, id, lock)
  if (!item || !canReadComplaint(actor, item))
    throw new ComplaintWorkflowError(
      'საჩივარი ვერ მოიძებნა ან წვდომა შეზღუდულია.',
    )
  return item
}
/** Inbox titles name only the kind of change; complaint topics and names never enter the inbox. */
const complaintNoticeTitles = {
  created: 'ახალი საჩივარი',
  reply: 'საჩივარზე ახალი პასუხი',
  status: 'საჩივრის სტატუსი შეიცვალა',
  assigned: 'საჩივარი მოგენიჭათ',
} as const
async function publish(
  tx: repository.ComplaintTransaction,
  item: ScopedComplaint & { id: string },
  actorId: string,
  activityId: string,
  revision: number,
  change: keyof typeof complaintNoticeTitles,
) {
  await acknowledgeComplaintNotifications(tx, actorId, item.id)
  // The actor's own change is never unread for them. The complaint row lock taken by
  // the workflow makes this revision exact; everyone else's receipt stays behind it.
  await repository.advanceRead(tx, actorId, item.id, revision)
  const recipients = new Set<string>()
  if (change === 'assigned') {
    // A new handler is internal routing: only the person who now owns the complaint is told.
    // The requester and the other reviewers still see the history through the complaint itself.
    if (item.assigneeId) recipients.add(item.assigneeId)
  } else {
    recipients.add(item.requesterId)
    // The actor is left out first, so HR's own action falls back to other reviewers.
    const managers = (await repository.reviewerAccounts(tx)).filter(
      (account) =>
        account.id !== actorId &&
        canManageComplaint(
          { id: account.id, authorization: currentAuthorization(account) },
          item,
        ),
    )
    // Once someone handles the complaint, its updates go to them; before that, to the people
    // whose job is complaint review (HR), with administrators and owners only as a fallback.
    const handler = managers.find((account) => account.id === item.assigneeId)
    for (const account of handler
      ? [handler]
      : preferDedicatedRecipients(managers, 'complaints.review.all'))
      recipients.add(account.id)
  }
  // Durable inbox entries contain no complaint topic, description or employee name.
  recipients.delete(actorId)
  await deliverComplaintNotifications(tx, {
    complaintId: item.id,
    activityId,
    recipientIds: [...recipients],
    title: complaintNoticeTitles[change],
  })
  await signalRealtime(tx, { topic: 'complaints', subjectId: item.id })
}
export async function listComplaints(actor: Actor | null, input: unknown) {
  const { review, ...search } = complaintListSchema.parse(input)
  return repository.transact(
    async (tx) => {
      const current = await authorize(tx, actor)
      if (review && !canReviewComplaints(current))
        throw new AuthorizationError()
      return repository.list(tx, current, search, review)
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}
export async function complaintDetail(actor: Actor | null, input: unknown) {
  const data = complaintDetailSchema.parse(input)
  return repository.transact(
    async (tx) => {
      const current = await authorize(tx, actor)
      const item = await accessible(tx, current, data.id)
      const people = await repository.names(tx, item)
      return {
        id: item.id,
        title: item.title,
        description: item.description,
        category: item.category,
        visibility: item.visibility,
        status: item.status,
        revision: item.revision,
        assigneeId: item.assigneeId,
        ...people,
        createdAt: item.createdAt.toISOString(),
        canManage: canManageComplaint(current, item),
        canAssign: canAssignComplaint(current, item),
        activity: await repository.activity(tx, item.id, data.page ?? 1, {
          readerId: current.id,
          // Read before this request's acknowledgement, so entries stay marked on first load.
          seenRevision: Math.max(
            (await repository.receiptRevision(tx, current.id, item.id)) ?? -1,
            item.readBaselineRevision ?? -1,
          ),
        }),
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}
export async function createComplaint(actor: Actor | null, input: unknown) {
  const data = createComplaintSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, true)
    await repository.lockSubmission(tx, current.id, data.submissionId)
    const existing = await repository.submitted(
      tx,
      current.id,
      data.submissionId,
    )
    if (existing) {
      if (
        existing.title !== data.title ||
        existing.description !== data.description ||
        existing.category !== data.category ||
        existing.visibility !== 'standard'
      )
        throw new ComplaintWorkflowError(
          'წინა გაგზავნა უკვე შენახულია. გადაამოწმეთ საჩივრების სია ახალი გაგზავნის წინ.',
        )
      return { id: existing.id }
    }
    const item = await repository.insert(tx, {
      requesterId: current.id,
      submissionId: data.submissionId,
      title: data.title,
      description: data.description,
      category: data.category,
      visibility: 'standard',
    })
    const activity = await repository.append(tx, {
      complaintId: item.id,
      actorId: current.id,
      action: 'created',
      body: 'საჩივარი რეგისტრირებულია.',
      revision: 0,
    })
    await publish(tx, item, current.id, activity.id, item.revision, 'created')
    return { id: item.id }
  })
}
export async function replyToComplaint(actor: Actor | null, input: unknown) {
  const data = complaintReplySchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, true)
    const item = await accessible(tx, current, data.id, true)
    const previousReply = await repository.replied(
      tx,
      item.id,
      current.id,
      data.submissionId,
    )
    if (previousReply) {
      if (previousReply.body !== data.body)
        throw new ComplaintWorkflowError(
          'წინა პასუხი უკვე შენახულია. გადაამოწმეთ განხილვის ისტორია.',
        )
      return { id: item.id }
    }
    if (item.status === 'closed' || item.status === 'resolved')
      throw new ComplaintWorkflowError(
        'პასუხისთვის საჭიროა საჩივრის განხილვის განახლება.',
      )
    // A reviewer's first answer starts the review, so it must be saved as a status
    // change. Only the requester may comment while the complaint is still new.
    if (item.status === 'new' && canManageComplaint(current, item))
      throw new ComplaintWorkflowError(
        'ახალ საჩივარზე პასუხისთვის აირჩიეთ ახალი სტატუსი.',
      )
    const activity = await repository.append(tx, {
      complaintId: item.id,
      actorId: current.id,
      submissionId: data.submissionId,
      action: 'reply',
      revision: item.revision + 1,
      body: data.body,
    })
    const revision = await repository.update(tx, item.id, {})
    await publish(tx, item, current.id, activity.id, revision, 'reply')
    return { id: item.id }
  })
}
export async function changeComplaintStatus(
  actor: Actor | null,
  input: unknown,
) {
  const data = complaintStatusChangeSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, true)
    const item = await accessible(tx, current, data.id, true)
    if (!canManageComplaint(current, item)) throw new AuthorizationError()
    if (item.revision !== data.revision)
      throw new ComplaintWorkflowError(
        'საჩივარი შეიცვალა. განაახლეთ მონაცემები და სცადეთ ხელახლა.',
      )
    if (!canChangeComplaintStatus(item.status, data.status))
      throw new ComplaintWorkflowError('სტატუსის ეს ცვლილება დაუშვებელია.')
    const activity = await repository.append(tx, {
      complaintId: item.id,
      actorId: current.id,
      action: 'status_changed',
      body: data.reason,
      revision: item.revision + 1,
      previousStatus: item.status,
      nextStatus: data.status,
    })
    const revision = await repository.update(tx, item.id, {
      status: data.status,
    })
    await publish(tx, item, current.id, activity.id, revision, 'status')
    return { id: item.id }
  })
}
export async function assignComplaint(actor: Actor | null, input: unknown) {
  const data = complaintAssignSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, true)
    const item = await accessible(tx, current, data.id, true)
    if (!canAssignComplaint(current, item)) throw new AuthorizationError()
    if (item.revision !== data.revision)
      throw new ComplaintWorkflowError(
        'საჩივარი შეიცვალა. განაახლეთ მონაცემები და სცადეთ ხელახლა.',
      )
    const target = await authorize(tx, { id: data.assigneeId }, true)
    const updated = { ...item, assigneeId: target.id }
    if (!canManageComplaint(target, updated))
      throw new ComplaintWorkflowError(
        'ამ მომხმარებელზე საჩივრის მინიჭება დაუშვებელია.',
      )
    if (item.assigneeId === target.id)
      throw new ComplaintWorkflowError('პასუხისმგებელი უკვე მინიჭებულია.')
    const people = await repository.names(tx, updated)
    const activity = await repository.append(tx, {
      complaintId: item.id,
      actorId: current.id,
      action: 'assigned',
      body: `${people.assigneeName}: ${data.reason}`,
      revision: item.revision + 1,
      previousAssigneeId: item.assigneeId,
      nextAssigneeId: target.id,
    })
    const revision = await repository.update(tx, item.id, {
      assigneeId: target.id,
    })
    if (item.assigneeId && item.assigneeId !== target.id)
      await signalRealtime(tx, {
        topic: 'complaints',
        recipientId: item.assigneeId,
      })
    await publish(tx, updated, current.id, activity.id, revision, 'assigned')
    return { id: item.id }
  })
}
/**
 * Explicitly opening the detail acknowledges it for this account only. The client reports
 * the revision it displayed; the server clamps it to the stored revision, so a client can
 * only mark what exists and never another account's state. List queries, loaders and
 * prefetches never call this.
 */
export async function markComplaintRead(actor: Actor | null, input: unknown) {
  const data = complaintReadSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor)
    const item = await accessible(tx, current, data.id)
    const revision = Math.min(data.revision, item.revision)
    const changed = await repository.advanceRead(
      tx,
      current.id,
      item.id,
      revision,
    )
    // Bell entries are cleared only when the newest activity was on screen.
    if (revision === item.revision)
      await acknowledgeComplaintNotifications(tx, current.id, item.id)
    if (changed)
      await signalRealtime(tx, { topic: 'complaints', recipientId: current.id })
    return { id: item.id }
  })
}
export async function complaintReviewers(actor: Actor | null, input: unknown) {
  const data = complaintReviewersSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor)
    const item = await accessible(tx, current, data.id)
    if (!canAssignComplaint(current, item)) throw new AuthorizationError()
    return (await repository.reviewerAccounts(tx, data.q))
      .filter((account) =>
        canManageComplaint(
          { id: account.id, authorization: currentAuthorization(account) },
          { ...item, assigneeId: account.id },
        ),
      )
      .slice(0, 20)
      .map((account) => ({ id: account.id, name: account.name }))
  })
}
export async function complaintRealtimeState(actor: Actor, subjectId?: string) {
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor)
    const hasUnreadComplaints =
      canReviewComplaints(current) &&
      (await repository.hasUnreadReview(tx, current))
    const hasUnreadOwnComplaints = await repository.hasUnreadOwn(tx, current.id)
    if (!subjectId)
      return { changed: false, hasUnreadComplaints, hasUnreadOwnComplaints }
    const id = complaintDetailSchema.shape.id.parse(subjectId)
    const item = await repository.byId(tx, id)
    // An unassigned supervisor receives no signal revealing the record's existence.
    if (!item || !canReadComplaint(current, item)) return null
    const notification = await repository.latestNotification(tx, current.id, id)
    return {
      changed: true,
      id,
      hasUnreadComplaints,
      hasUnreadOwnComplaints,
      ...(notification
        ? {
            notification: {
              id: notification.id,
              review:
                hasPermission(current.authorization, 'manage.access') &&
                canReviewComplaints(current),
            },
          }
        : {}),
    }
  })
}
