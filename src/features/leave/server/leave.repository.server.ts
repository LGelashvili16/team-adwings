import {
  currentAuthorization,
  hasPermission,
  roleSchema,
} from '#/lib/authorization/permissions'
import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  lte,
  gte,
  ne,
  or,
  sql,
  inArray,
  isNull,
  lt,
} from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '#/db'
import { employee, leaveAudit, leaveRequest, user } from '#/db/schema'
import type { LeaveSearch } from '../leave.schemas'
import type { AbsenceHistoryItem, ApprovedLeave } from '../leave.types'

export type LeaveTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]
export const transact = db.transaction.bind(db)
const reviewer = alias(user, 'leave_reviewer')
export async function currentAccount(
  tx: LeaveTransaction,
  id: string,
  lock = false,
) {
  const identityQuery = tx
    .select({
      state: user.accessState,
      roles: user.roles,
      permissionOverrides: user.permissionOverrides,
    })
    .from(user)
    .where(eq(user.id, id))
  const identity = (
    await (lock ? identityQuery.for('share') : identityQuery)
  ).at(0)
  if (!identity) return undefined
  const personQuery = tx
    .select({ status: employee.status })
    .from(employee)
    .where(eq(employee.userId, id))
  const person = (await (lock ? personQuery.for('share') : personQuery)).at(0)
  return { ...identity, employment: person?.status ?? null }
}
/** Transaction-scoped requester lock serializes overlap checks even when there are no requests. Hash collisions only serialize unrelated requests. */
export async function lockRequester(tx: LeaveTransaction, id: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`leave:${id}`}, 0))`,
  )
}
export async function requestById(tx: LeaveTransaction, id: string) {
  return (
    await tx.select().from(leaveRequest).where(eq(leaveRequest.id, id)).limit(1)
  ).at(0)
}
export async function approvedForDate(
  tx: LeaveTransaction,
  requesterId: string,
  date: string,
): Promise<ApprovedLeave | null> {
  const row = (
    await tx
      .select({
        kind: leaveRequest.kind,
        startDate: leaveRequest.startDate,
        endDate: leaveRequest.endDate,
      })
      .from(leaveRequest)
      .where(
        and(
          eq(leaveRequest.requesterId, requesterId),
          eq(leaveRequest.status, 'approved'),
          // An early leave is not an absence: the day stays a working day.
          ne(leaveRequest.kind, 'early_leave'),
          lte(leaveRequest.startDate, date),
          or(isNull(leaveRequest.endDate), gte(leaveRequest.endDate, date)),
        ),
      )
      .orderBy(desc(leaveRequest.createdAt), desc(leaveRequest.id))
      .limit(1)
  ).at(0)
  if (!row || row.kind === 'early_leave') return null
  return { ...row, kind: row.kind }
}
/**
 * Latest pending or approved whole-day absences of one account that share a day with the range.
 * They cannot overlap each other, so `limit` bounds the rows of any range.
 */
export async function absencesInRange(
  tx: LeaveTransaction,
  requesterId: string,
  range: { start?: string; end: string },
  limit: number,
): Promise<AbsenceHistoryItem[]> {
  const rows = await tx
    .select({
      id: leaveRequest.id,
      kind: leaveRequest.kind,
      startDate: leaveRequest.startDate,
      endDate: leaveRequest.endDate,
      status: leaveRequest.status,
    })
    .from(leaveRequest)
    .where(
      and(
        eq(leaveRequest.requesterId, requesterId),
        inArray(leaveRequest.status, ['pending', 'approved']),
        ne(leaveRequest.kind, 'early_leave'),
        lte(leaveRequest.startDate, range.end),
        range.start
          ? or(
              isNull(leaveRequest.endDate),
              gte(leaveRequest.endDate, range.start),
            )
          : undefined,
      ),
    )
    .orderBy(desc(leaveRequest.startDate), desc(leaveRequest.id))
    .limit(limit)
  // The query already leaves these out; the narrowing keeps the type honest.
  return rows.flatMap(({ kind, status, ...row }) =>
    kind === 'early_leave' || (status !== 'pending' && status !== 'approved')
      ? []
      : [{ ...row, kind, status }],
  )
}
/** Company-local HH:MM of an approved early leave on that date, or null. */
export async function approvedEarlyLeaveTime(
  tx: LeaveTransaction,
  requesterId: string,
  date: string,
) {
  const row = (
    await tx
      .select({ leaveTime: leaveRequest.leaveTime })
      .from(leaveRequest)
      .where(
        and(
          eq(leaveRequest.requesterId, requesterId),
          eq(leaveRequest.status, 'approved'),
          eq(leaveRequest.kind, 'early_leave'),
          eq(leaveRequest.startDate, date),
        ),
      )
      .limit(1)
  ).at(0)
  return row?.leaveTime ? row.leaveTime.slice(0, 5) : null
}
export async function overlaps(
  tx: LeaveTransaction,
  requesterId: string,
  start: string,
  end: string | null,
  excluding?: string,
) {
  return (
    (
      await tx
        .select({ id: leaveRequest.id })
        .from(leaveRequest)
        .where(
          and(
            eq(leaveRequest.requesterId, requesterId),
            inArray(leaveRequest.status, ['pending', 'approved']),
            end ? lte(leaveRequest.startDate, end) : undefined,
            or(isNull(leaveRequest.endDate), gte(leaveRequest.endDate, start)),
            excluding ? ne(leaveRequest.id, excluding) : undefined,
          ),
        )
        .limit(1)
    ).length > 0
  )
}
export async function insert(
  tx: LeaveTransaction,
  value: typeof leaveRequest.$inferInsert,
) {
  return (await tx.insert(leaveRequest).values(value).returning())[0]
}
export async function update(
  tx: LeaveTransaction,
  id: string,
  revision: number,
  value: Pick<
    typeof leaveRequest.$inferInsert,
    | 'startDate'
    | 'endDate'
    | 'status'
    | 'reviewerId'
    | 'reviewReason'
    | 'reviewedAt'
    | 'chargedVacationDays'
    | 'leaveTime'
  >,
) {
  return (
    await tx
      .update(leaveRequest)
      .set({ ...value, revision: revision + 1 })
      .where(
        and(
          eq(leaveRequest.id, id),
          eq(leaveRequest.revision, revision),
          eq(leaveRequest.status, 'pending'),
        ),
      )
      .returning()
  ).at(0)
}
export async function audit(
  tx: LeaveTransaction,
  value: typeof leaveAudit.$inferInsert,
) {
  await tx.insert(leaveAudit).values(value)
}
/** Ownership and the unreviewed state are repeated in the write to fail closed if the workflow changes. */
export async function cancel(
  tx: LeaveTransaction,
  id: string,
  requesterId: string,
  revision: number,
) {
  return (
    await tx
      .update(leaveRequest)
      .set({ status: 'cancelled', revision: revision + 1 })
      .where(
        and(
          eq(leaveRequest.id, id),
          eq(leaveRequest.requesterId, requesterId),
          eq(leaveRequest.revision, revision),
          eq(leaveRequest.status, 'pending'),
          isNull(leaveRequest.reviewedAt),
        ),
      )
      .returning()
  ).at(0)
}
/**
 * Moves an approved request's dates. The approval facts (reviewer, time, description) stay with
 * the original decision; the audit row names who corrected it. The approved state and revision
 * are repeated in the write so a competing change wins at most once.
 */
export async function correct(
  tx: LeaveTransaction,
  id: string,
  revision: number,
  value: Pick<
    typeof leaveRequest.$inferInsert,
    'startDate' | 'endDate' | 'chargedVacationDays'
  >,
  seenByRequester: boolean,
) {
  return (
    await tx
      .update(leaveRequest)
      .set({
        ...value,
        revision: revision + 1,
        ...(seenByRequester ? { requesterSeenRevision: revision + 1 } : {}),
      })
      .where(
        and(
          eq(leaveRequest.id, id),
          eq(leaveRequest.revision, revision),
          eq(leaveRequest.status, 'approved'),
        ),
      )
      .returning()
  ).at(0)
}
/**
 * Cancels an approved request. The review fields then name who cancelled it and why; the audit
 * keeps the approval. The charge goes back to zero because the balance got its days back in the
 * same transaction. The approved state and revision are repeated so a competing change wins once.
 */
export async function cancelApproved(
  tx: LeaveTransaction,
  id: string,
  revision: number,
  value: { actorId: string; reason: string; seenByRequester: boolean },
) {
  return (
    await tx
      .update(leaveRequest)
      .set({
        status: 'cancelled',
        chargedVacationDays: 0,
        reviewerId: value.actorId,
        reviewReason: value.reason,
        reviewedAt: new Date(),
        revision: revision + 1,
        ...(value.seenByRequester
          ? { requesterSeenRevision: revision + 1 }
          : {}),
      })
      .where(
        and(
          eq(leaveRequest.id, id),
          eq(leaveRequest.revision, revision),
          eq(leaveRequest.status, 'approved'),
        ),
      )
      .returning()
  ).at(0)
}
/** A request is waiting on reviewers while pending; reviewers never review their own. */
function pendingForReviewer(viewerId: string) {
  return sql<boolean>`(${leaveRequest.status} = 'pending' and ${leaveRequest.requesterId} <> ${viewerId})`
}
/** A reviewer changed the requester's request after the revision the requester last saw. */
const unseenByRequester = sql<boolean>`(${leaveRequest.reviewedAt} is not null and ${leaveRequest.requesterSeenRevision} < ${leaveRequest.revision})`

export async function hasPendingReview(tx: LeaveTransaction, viewerId: string) {
  const rows = await tx
    .select({ id: leaveRequest.id })
    .from(leaveRequest)
    .where(pendingForReviewer(viewerId))
    .limit(1)
  return rows.length > 0
}

export async function hasUnreadOwn(tx: LeaveTransaction, requesterId: string) {
  const rows = await tx
    .select({ id: leaveRequest.id })
    .from(leaveRequest)
    .where(and(eq(leaveRequest.requesterId, requesterId), unseenByRequester))
    .limit(1)
  return rows.length > 0
}

export async function requesterOf(tx: LeaveTransaction, id: string) {
  return (
    await tx
      .select({ requesterId: leaveRequest.requesterId })
      .from(leaveRequest)
      .where(eq(leaveRequest.id, id))
      .limit(1)
  ).at(0)?.requesterId
}

/**
 * Raises the requester's seen revision to what their list displayed. Ownership is part of the
 * write, a receipt never moves backwards, and it never exceeds the request's current revision.
 */
export async function acknowledgeOwn(
  tx: LeaveTransaction,
  requesterId: string,
  items: ReadonlyArray<{ id: string; revision: number }>,
) {
  let changed = false
  for (const item of items) {
    const saved = await tx
      .update(leaveRequest)
      .set({
        requesterSeenRevision: item.revision,
        // Display state only; keep the request's own modification time unchanged.
        updatedAt: sql`${leaveRequest.updatedAt}`,
      })
      .where(
        and(
          eq(leaveRequest.id, item.id),
          eq(leaveRequest.requesterId, requesterId),
          lt(leaveRequest.requesterSeenRevision, item.revision),
          gte(leaveRequest.revision, item.revision),
        ),
      )
      .returning({ id: leaveRequest.id })
    if (saved.length) changed = true
  }
  return changed
}

export async function list(
  tx: LeaveTransaction,
  requesterId: string | null,
  input: LeaveSearch,
  viewerId: string,
  canCorrectOwn = false,
) {
  const escaped = input.q?.replace(/[\\%_]/g, '\\$&')
  const where = and(
    input.requestId ? eq(leaveRequest.id, input.requestId) : undefined,
    requesterId ? eq(leaveRequest.requesterId, requesterId) : undefined,
    input.status && input.status !== 'all'
      ? eq(leaveRequest.status, input.status)
      : undefined,
    escaped
      ? or(
          ilike(user.name, `%${escaped}%`),
          ilike(employee.fullName, `%${escaped}%`),
          ilike(leaveRequest.note, `%${escaped}%`),
        )
      : undefined,
  )
  const order =
    input.sort === 'oldest'
      ? asc(leaveRequest.createdAt)
      : input.sort === 'date-asc'
        ? asc(leaveRequest.startDate)
        : input.sort === 'date-desc'
          ? desc(leaveRequest.startDate)
          : desc(leaveRequest.createdAt)
  const items = await tx
    .select({
      id: leaveRequest.id,
      requesterId: leaveRequest.requesterId,
      name: sql<string>`coalesce(${employee.fullName}, ${user.name})`,
      image: user.image,
      kind: leaveRequest.kind,
      startDate: leaveRequest.startDate,
      endDate: leaveRequest.endDate,
      leaveTime: leaveRequest.leaveTime,
      note: leaveRequest.note,
      status: leaveRequest.status,
      canCancel: requesterId
        ? sql<boolean>`${leaveRequest.status} = 'pending' and ${leaveRequest.reviewedAt} is null`
        : // Mirrors isCancellableApprovedLeave; one's own needs the same grant as shortening it.
          sql<boolean>`(${leaveRequest.status} = 'approved' and ${leaveRequest.kind} <> 'early_leave' and ${leaveRequest.startDate} is not distinct from ${leaveRequest.endDate} and (${leaveRequest.requesterId} <> ${viewerId} or ${canCorrectOwn}::boolean))`,
      // An early leave is already applied to that day's attendance, so it is not moved afterwards.
      // One's own leave can only be shortened, which a single day cannot.
      canCorrect: requesterId
        ? sql<boolean>`false`
        : sql<boolean>`(${leaveRequest.status} = 'approved' and ${leaveRequest.kind} <> 'early_leave' and (${leaveRequest.requesterId} <> ${viewerId} or (${canCorrectOwn}::boolean and ${leaveRequest.endDate} is distinct from ${leaveRequest.startDate})))`,
      revision: leaveRequest.revision,
      reviewReason: leaveRequest.reviewReason,
      reviewerName: reviewer.name,
      // Reviewers: still awaiting a decision. Requesters: a review they have not seen yet.
      unread: requesterId ? unseenByRequester : pendingForReviewer(viewerId),
      createdAt: leaveRequest.createdAt,
    })
    .from(leaveRequest)
    .innerJoin(user, eq(user.id, leaveRequest.requesterId))
    .leftJoin(employee, eq(employee.userId, user.id))
    .leftJoin(reviewer, eq(reviewer.id, leaveRequest.reviewerId))
    .where(where)
    .orderBy(order, desc(leaveRequest.id))
    .limit(20)
    .offset(((input.page ?? 1) - 1) * 20)
  const [count] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(leaveRequest)
    .innerJoin(user, eq(user.id, leaveRequest.requesterId))
    .leftJoin(employee, eq(employee.userId, user.id))
    .where(where)
  return {
    items: items.map((item) => ({
      ...item,
      leaveTime: item.leaveTime?.slice(0, 5) ?? null,
      createdAt: item.createdAt.toISOString(),
    })),
    total: count.total,
    pageSize: 20,
  }
}

/** Closure only reduces an open sick-leave interval; requester locking and current authorization are established by the workflow. */
export async function closeSick(
  tx: LeaveTransaction,
  id: string,
  revision: number,
  endDate: string,
  seenByRequester: boolean,
) {
  return (
    await tx
      .update(leaveRequest)
      .set({
        endDate,
        revision: revision + 1,
        // The requester's own closure is not news to them; an HR closure stays unread.
        ...(seenByRequester ? { requesterSeenRevision: revision + 1 } : {}),
      })
      .where(
        and(
          eq(leaveRequest.id, id),
          eq(leaveRequest.revision, revision),
          eq(leaveRequest.kind, 'sick_leave'),
          isNull(leaveRequest.endDate),
          inArray(leaveRequest.status, ['pending', 'approved']),
        ),
      )
      .returning()
  ).at(0)
}

/** Prefilter by current role grants or explicit allows, then apply the authoritative permission parser. */
export async function* notificationReviewerPages(tx: LeaveTransaction) {
  const roleCandidates = roleSchema.options.filter((role) =>
    hasPermission([role], 'leave.review'),
  )
  let cursor = ''
  for (;;) {
    const accounts = await tx
      .select({
        id: user.id,
        roles: user.roles,
        permissionOverrides: user.permissionOverrides,
      })
      .from(user)
      .leftJoin(employee, eq(employee.userId, user.id))
      .where(
        and(
          sql`${user.id} > ${cursor}`,
          eq(user.accessState, 'active'),
          or(isNull(employee.id), eq(employee.status, 'active')),
          or(
            sql`string_to_array(regexp_replace(${user.roles}, '[[:space:]]', '', 'g'), ',') && string_to_array(${roleCandidates.join(',')}, ',')`,
            sql`${user.permissionOverrides}->'allow' ? 'leave.review'`,
          ),
        ),
      )
      .orderBy(asc(user.id))
      .limit(500)
    if (!accounts.length) return
    yield accounts.filter(
      (account) =>
        hasPermission(currentAuthorization(account), 'leave.review') &&
        hasPermission(currentAuthorization(account), 'manage.access'),
    )
    cursor = accounts[accounts.length - 1].id
  }
}
