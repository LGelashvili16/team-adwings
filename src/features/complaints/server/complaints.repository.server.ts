import '@tanstack/react-start/server-only'
import { and, asc, count, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '#/db'
import {
  complaint,
  complaintActivity,
  complaintRead,
  employee,
  notification,
  user,
} from '#/db/schema'
import { hasPermission } from '#/lib/authorization/permissions'
import type { ComplaintSearch } from '../complaints.schemas'
import { complaintUnreadState } from '../complaints.rules'
import type { ComplaintScope } from '../complaints.rules'

export type ComplaintTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]
export const transact = db.transaction.bind(db)
const requester = alias(user, 'complaint_requester')
const assignee = alias(user, 'complaint_assignee')
export async function currentAccount(
  tx: ComplaintTransaction,
  id: string,
  lock = false,
) {
  const query = tx
    .select({
      id: user.id,
      roles: user.roles,
      permissionOverrides: user.permissionOverrides,
      state: user.accessState,
    })
    .from(user)
    .where(eq(user.id, id))
  const account = (await (lock ? query.for('share') : query)).at(0)
  if (!account) return null
  const personQuery = tx
    .select({ status: employee.status })
    .from(employee)
    .where(eq(employee.userId, id))
  const person = (await (lock ? personQuery.for('share') : personQuery)).at(0)
  return { ...account, employment: person?.status ?? null }
}
export function visibleScope(actor: ComplaintScope, review: boolean) {
  const all = hasPermission(actor.authorization, 'complaints.review.all')
  const confidential =
    all && hasPermission(actor.authorization, 'complaints.read.confidential')
  const reviewScope = or(
    all ? eq(complaint.visibility, 'standard') : undefined,
    confidential ? eq(complaint.visibility, 'hr_only') : undefined,
    hasPermission(actor.authorization, 'complaints.review.assigned')
      ? and(
          eq(complaint.assigneeId, actor.id),
          eq(complaint.visibility, 'standard'),
        )
      : undefined,
  )
  return review
    ? (reviewScope ?? sql`false`)
    : eq(complaint.requesterId, actor.id)
}
/** Joins only the reading account's own receipt; other accounts' read state is never exposed. */
function ownReceipt(actorId: string) {
  return and(
    eq(complaintRead.complaintId, complaint.id),
    eq(complaintRead.userId, actorId),
  )
}
/**
 * SQL form of complaintUnreadState without the status rule: greatest() ignores nulls,
 * and a complaint with neither a receipt nor a baseline compares as -1, so it is unread.
 */
const unreadForReader = sql<boolean>`coalesce(greatest(${complaintRead.readRevision}, ${complaint.readBaselineRevision}), -1) < ${complaint.revision}`
const activeStatus = or(
  eq(complaint.status, 'new'),
  eq(complaint.status, 'in_review'),
)
export async function list(
  tx: ComplaintTransaction,
  actor: ComplaintScope,
  search: ComplaintSearch,
  review: boolean,
) {
  const q = search.q?.replace(/[\\%_]/g, '\\$&')
  const where = and(
    visibleScope(actor, review),
    search.status && search.status !== 'all'
      ? eq(complaint.status, search.status)
      : undefined,
    q
      ? or(ilike(complaint.title, `%${q}%`), ilike(requester.name, `%${q}%`))
      : undefined,
  )
  const direction = search.sort === 'oldest' ? asc : desc
  const items = await tx
    .select({
      id: complaint.id,
      title: complaint.title,
      category: complaint.category,
      visibility: complaint.visibility,
      status: complaint.status,
      createdAt: complaint.createdAt,
      requesterName: requester.name,
      requesterImage: requester.image,
      assigneeName: assignee.name,
      revision: complaint.revision,
      readRevision: complaintRead.readRevision,
      readBaselineRevision: complaint.readBaselineRevision,
    })
    .from(complaint)
    .innerJoin(requester, eq(requester.id, complaint.requesterId))
    .leftJoin(assignee, eq(assignee.id, complaint.assigneeId))
    .leftJoin(complaintRead, ownReceipt(actor.id))
    .where(where)
    .orderBy(direction(complaint.createdAt), direction(complaint.id))
    .limit(20)
    .offset(((search.page ?? 1) - 1) * 20)
  const [summary] = await tx
    .select({ total: count() })
    .from(complaint)
    .innerJoin(requester, eq(requester.id, complaint.requesterId))
    .where(where)
  return {
    items: items.map(
      ({ revision, readRevision, readBaselineRevision, ...item }) => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
        unread: complaintUnreadState({
          revision,
          readRevision,
          readBaselineRevision,
          status: item.status,
          review,
        }),
      }),
    ),
    total: summary.total,
    pageSize: 20,
  }
}
export async function byId(tx: ComplaintTransaction, id: string, lock = false) {
  const query = tx.select().from(complaint).where(eq(complaint.id, id))
  return (await (lock ? query.for('update') : query)).at(0)
}
export async function names(
  tx: ComplaintTransaction,
  item: typeof complaint.$inferSelect,
) {
  const people = await tx
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(
      or(
        eq(user.id, item.requesterId),
        item.assigneeId ? eq(user.id, item.assigneeId) : undefined,
      ),
    )
  return {
    requesterName:
      people.find((person) => person.id === item.requesterId)?.name ?? '',
    assigneeName:
      people.find((person) => person.id === item.assigneeId)?.name ?? null,
  }
}
/** The reading account's receipt revision, or null when it has never opened the complaint. */
export async function receiptRevision(
  tx: ComplaintTransaction,
  userId: string,
  complaintId: string,
) {
  const rows = await tx
    .select({ readRevision: complaintRead.readRevision })
    .from(complaintRead)
    .where(
      and(
        eq(complaintRead.userId, userId),
        eq(complaintRead.complaintId, complaintId),
      ),
    )
  return rows.at(0)?.readRevision ?? null
}
export async function activity(
  tx: ComplaintTransaction,
  id: string,
  page: number,
  reader: { readerId: string; seenRevision: number },
) {
  const items = await tx
    .select({
      id: complaintActivity.id,
      actorName: user.name,
      /** Whether the reading account wrote this entry; the actor ID itself is not exposed. */
      own: sql<boolean>`${complaintActivity.actorId} = ${reader.readerId}`,
      /** Written by someone else after the reader's last acknowledged revision. */
      unread: sql<boolean>`${complaintActivity.actorId} <> ${reader.readerId} and ${complaintActivity.revision} > ${reader.seenRevision}`,
      action: complaintActivity.action,
      body: complaintActivity.body,
      previousStatus: complaintActivity.previousStatus,
      nextStatus: complaintActivity.nextStatus,
      createdAt: complaintActivity.createdAt,
    })
    .from(complaintActivity)
    .innerJoin(user, eq(user.id, complaintActivity.actorId))
    .where(eq(complaintActivity.complaintId, id))
    .orderBy(desc(complaintActivity.createdAt), desc(complaintActivity.id))
    .limit(20)
    .offset((page - 1) * 20)
  const [summary] = await tx
    .select({ total: count() })
    .from(complaintActivity)
    .where(eq(complaintActivity.complaintId, id))
  return {
    items: items.map((item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
    })),
    total: summary.total,
    pageSize: 20,
  }
}
/** Narrow to potentially privileged accounts, then apply current grants and exceptions in policy. */
export async function reviewerAccounts(tx: ComplaintTransaction, q = '') {
  const escaped = q.replace(/[\\%_]/g, '\\$&')
  return tx
    .select({
      id: user.id,
      name: user.name,
      roles: user.roles,
      permissionOverrides: user.permissionOverrides,
    })
    .from(user)
    .leftJoin(employee, eq(employee.userId, user.id))
    .where(
      and(
        eq(user.accessState, 'active'),
        or(isNull(employee.id), eq(employee.status, 'active')),
        sql`(${user.roles} ~ '(^|,)[[:space:]]*(hr_manager|admin|owner)[[:space:]]*(,|$)' or (${user.permissionOverrides}->'allow') ?| array['complaints.review.all','complaints.review.assigned'])`,
        escaped ? ilike(user.name, `%${escaped}%`) : undefined,
      ),
    )
    .orderBy(asc(user.name), asc(user.id))
}
export async function insert(
  tx: ComplaintTransaction,
  value: typeof complaint.$inferInsert,
) {
  return (await tx.insert(complaint).values(value).returning())[0]
}
export async function submitted(
  tx: ComplaintTransaction,
  actorId: string,
  submissionId: string,
) {
  return (
    await tx
      .select()
      .from(complaint)
      .where(
        and(
          eq(complaint.requesterId, actorId),
          eq(complaint.submissionId, submissionId),
        ),
      )
  ).at(0)
}
export async function lockSubmission(
  tx: ComplaintTransaction,
  actorId: string,
  id: string,
) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`complaint:${actorId}:${id}`}, 0))`,
  )
}
export async function replied(
  tx: ComplaintTransaction,
  id: string,
  actorId: string,
  submissionId: string,
) {
  return (
    await tx
      .select({ id: complaintActivity.id, body: complaintActivity.body })
      .from(complaintActivity)
      .where(
        and(
          eq(complaintActivity.complaintId, id),
          eq(complaintActivity.actorId, actorId),
          eq(complaintActivity.submissionId, submissionId),
        ),
      )
  ).at(0)
}
export async function append(
  tx: ComplaintTransaction,
  value: typeof complaintActivity.$inferInsert,
) {
  return (
    await tx
      .insert(complaintActivity)
      .values(value)
      .returning({ id: complaintActivity.id })
  )[0]
}
export async function update(
  tx: ComplaintTransaction,
  id: string,
  value: Pick<Partial<typeof complaint.$inferInsert>, 'status' | 'assigneeId'>,
) {
  const [updated] = await tx
    .update(complaint)
    .set({
      ...value,
      revision: sql`${complaint.revision} + 1`,
      updatedAt: sql`now()`,
    })
    .where(eq(complaint.id, id))
    .returning({ revision: complaint.revision })
  return updated.revision
}
/**
 * Raises this account's receipt to the given revision; never lowers it, so a stale tab
 * cannot restore unread state. Returns whether the stored receipt changed.
 */
export async function advanceRead(
  tx: ComplaintTransaction,
  userId: string,
  complaintId: string,
  revision: number,
) {
  const rows = await tx
    .insert(complaintRead)
    .values({ userId, complaintId, readRevision: revision })
    .onConflictDoUpdate({
      target: [complaintRead.userId, complaintRead.complaintId],
      set: { readRevision: sql`excluded.read_revision`, updatedAt: sql`now()` },
      setWhere: sql`${complaintRead.readRevision} < excluded.read_revision`,
    })
    .returning({ userId: complaintRead.userId })
  return rows.length > 0
}

/**
 * The management dot follows the same per-account receipts as the review rows, across the
 * full authorized scope and independent of list filters. Completed complaints and the
 * reviewer's own complaints are excluded; the latter light the personal dot instead.
 */
export async function hasUnreadReview(
  tx: ComplaintTransaction,
  actor: ComplaintScope,
) {
  const rows = await tx
    .select({ id: complaint.id })
    .from(complaint)
    .leftJoin(complaintRead, ownReceipt(actor.id))
    .where(
      and(
        visibleScope(actor, true),
        activeStatus,
        sql`${complaint.requesterId} <> ${actor.id}`,
        unreadForReader,
      ),
    )
    .limit(1)
  return rows.length > 0
}
/** The personal dot shows reviewer activity on the requester's own complaints, in any status. */
export async function hasUnreadOwn(tx: ComplaintTransaction, actorId: string) {
  const rows = await tx
    .select({ id: complaint.id })
    .from(complaint)
    .leftJoin(complaintRead, ownReceipt(actorId))
    .where(and(eq(complaint.requesterId, actorId), unreadForReader))
    .limit(1)
  return rows.length > 0
}

/** Only the latest committed activity may produce a transient alert; actor-created changes have no self delivery. */
export async function latestNotification(
  tx: ComplaintTransaction,
  actorId: string,
  id: string,
) {
  const latest = tx
    .select({ id: complaintActivity.id })
    .from(complaintActivity)
    .where(eq(complaintActivity.complaintId, id))
    .orderBy(desc(complaintActivity.createdAt), desc(complaintActivity.id))
    .limit(1)
  return (
    await tx
      .select({ id: notification.id })
      .from(notification)
      .where(
        and(
          eq(notification.recipientId, actorId),
          eq(notification.complaintId, id),
          isNull(notification.deletedAt),
          isNull(notification.seenAt),
          eq(notification.complaintActivityId, latest),
        ),
      )
      .limit(1)
  ).at(0)
}
