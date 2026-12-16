import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm'
import { db } from '#/db'
import {
  announcement,
  announcementRecipient,
  employee,
  user,
} from '#/db/schema'
import {
  ANNOUNCEMENT_TIMEZONE,
  BANNER_EXCERPT_LENGTH,
} from '../announcements.banner'
import type {
  AnnouncementSearch,
  publishAnnouncementSchema,
} from '../announcements.schemas'
import type { AnnouncementBanner } from '../announcements.types'
import type { z } from 'zod'

export type AnnouncementTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]
export const transact = db.transaction.bind(db)

export async function insertPublication(
  tx: AnnouncementTransaction,
  actorId: string,
  data: z.infer<typeof publishAnnouncementSchema>,
) {
  return (
    await tx
      .insert(announcement)
      .values({
        authorId: actorId,
        requestId: data.requestId,
        title: data.title,
        body: data.body,
        showOnLogin: data.showOnLogin,
        bannerTone: data.banner?.tone ?? null,
        bannerIcon: data.banner?.icon ?? null,
        bannerExpiresOn: data.banner?.expiresOn ?? null,
      })
      .onConflictDoNothing({
        target: [announcement.authorId, announcement.requestId],
      })
      .returning({ id: announcement.id })
  ).at(0)
}
export async function publicationForRequest(
  tx: AnnouncementTransaction,
  actorId: string,
  requestId: string,
) {
  return (
    await tx
      .select({
        id: announcement.id,
        title: announcement.title,
        body: announcement.body,
        showOnLogin: announcement.showOnLogin,
        bannerTone: announcement.bannerTone,
        bannerIcon: announcement.bannerIcon,
        bannerExpiresOn: announcement.bannerExpiresOn,
      })
      .from(announcement)
      .where(
        and(
          eq(announcement.authorId, actorId),
          eq(announcement.requestId, requestId),
        ),
      )
  ).at(0)
}

export async function currentAccount(
  tx: AnnouncementTransaction,
  userId: string,
) {
  return (
    await tx
      .select({
        roles: user.roles,
        permissionOverrides: user.permissionOverrides,
        accessState: user.accessState,
        employmentStatus: employee.status,
      })
      .from(user)
      .leftJoin(employee, eq(employee.userId, user.id))
      .where(eq(user.id, userId))
      .for('share', { of: user })
  ).at(0)
}
// Deleted announcements disappear for every reader, including the author and managers.
const visible = isNull(announcement.deletedAt)
/** Banner days are company-local; a banner is shown through its last day inclusive. */
const companyToday = sql`(now() at time zone ${ANNOUNCEMENT_TIMEZONE})::date`
const bannerUnexpired = or(
  isNull(announcement.bannerExpiresOn),
  gte(announcement.bannerExpiresOn, companyToday),
)
const summary = {
  id: announcement.id,
  title: announcement.title,
  publishedAt: announcement.publishedAt,
  showOnLogin: announcement.showOnLogin,
  bannerTone: announcement.bannerTone,
  bannerIcon: announcement.bannerIcon,
  bannerExpiresOn: announcement.bannerExpiresOn,
  remindedAt: announcement.remindedAt,
  editedAt: announcement.editedAt,
  // Login modals and unexpired banners can be shown again; bell-only delivery cannot.
  remindable: sql<boolean>`(${announcement.showOnLogin} or (${announcement.bannerTone} is not null and ${bannerUnexpired}))`,
}
/**
 * The recipient acknowledged the announcement before the latest manager reminder. Reading and
 * closing both set dismissed_at, while read_at keeps the first reading for accountability.
 */
const acknowledgedBeforeReminder = lt(
  sql`coalesce(${announcementRecipient.dismissedAt}, ${announcementRecipient.readAt})`,
  announcement.remindedAt,
)
// Authors already know their publication; keep it visible with read status, without delivery.
const reading = (actorId: string) =>
  sql<Date | null>`case when ${announcement.authorId} = ${actorId} then ${announcement.publishedAt} else ${announcementRecipient.readAt} end`.mapWith(
    announcement.publishedAt,
  )
const recipientJoin = (actorId: string) =>
  and(
    eq(announcementRecipient.announcementId, announcement.id),
    eq(announcementRecipient.userId, actorId),
  )

export async function list(
  tx: AnnouncementTransaction,
  actorId: string,
  input: AnnouncementSearch,
) {
  const term = `%${input.q.replace(/[\\%_]/g, '\\$&')}%`
  const where = and(
    visible,
    input.q
      ? or(ilike(announcement.title, term), ilike(announcement.body, term))
      : undefined,
    input.status === 'unread'
      ? isNull(reading(actorId))
      : input.status === 'read'
        ? isNotNull(reading(actorId))
        : undefined,
  )
  const order = input.sort === 'newest' ? desc : asc
  const items = await tx
    .select({
      ...summary,
      readAt: reading(actorId),
      authorName: user.name,
      body: announcement.body,
    })
    .from(announcement)
    .innerJoin(user, eq(user.id, announcement.authorId))
    .leftJoin(announcementRecipient, recipientJoin(actorId))
    .where(where)
    .orderBy(order(announcement.publishedAt), order(announcement.id))
    .limit(20)
    .offset((input.page - 1) * 20)
  const [total] = await tx
    .select({ value: count() })
    .from(announcement)
    .leftJoin(announcementRecipient, recipientJoin(actorId))
    .where(where)
  return { items, total: total.value }
}
export async function detail(
  tx: AnnouncementTransaction,
  actorId: string,
  id: string,
) {
  return (
    (
      await tx
        .select({
          ...summary,
          readAt: reading(actorId),
          body: announcement.body,
          isRecipient: sql<boolean>`${announcementRecipient.userId} is not null`,
        })
        .from(announcement)
        .leftJoin(announcementRecipient, recipientJoin(actorId))
        .where(and(eq(announcement.id, id), visible))
        .limit(1)
    ).at(0) ?? null
  )
}
export async function nextLogin(
  tx: AnnouncementTransaction,
  actorId: string,
  loginAt: Date,
) {
  const where = and(
    visible,
    eq(announcement.showOnLogin, true),
    ne(announcement.authorId, actorId),
    or(
      // Unread modals return at every sign-in until read.
      and(
        isNull(announcementRecipient.readAt),
        or(
          isNull(announcementRecipient.dismissedAt),
          lt(announcementRecipient.dismissedAt, loginAt),
        ),
      ),
      // A reminder shows it once more, even to readers, until they close or read it again.
      acknowledgedBeforeReminder,
    ),
  )
  const items = await tx
    .select({ ...summary, readAt: reading(actorId), body: announcement.body })
    .from(announcement)
    .innerJoin(announcementRecipient, recipientJoin(actorId))
    .where(where)
    .orderBy(asc(announcement.publishedAt), asc(announcement.id))
    .limit(1)
  const [total] = await tx
    .select({ value: count() })
    .from(announcement)
    .innerJoin(announcementRecipient, recipientJoin(actorId))
    .where(where)
  return { item: items.at(0) ?? null, remaining: total.value }
}
/** Upper bound of simultaneously shown banners; older ones surface as newer ones are read. */
const ACTIVE_BANNER_LIMIT = 20
/**
 * Unread banners that have not passed their company-local last day, for their recipients and
 * for the author, who sees their own banner on top of the app like everyone else. The author
 * gets no recipient row at publication; confirming the banner creates one with read_at, which
 * then hides it the same way as for recipients, and a later reminder shows it again.
 * Critical banners come first, then warnings, then newest. Only a bounded excerpt of the body
 * is returned; the reader loads the full text on demand.
 */
export async function activeBanners(
  tx: AnnouncementTransaction,
  actorId: string,
) {
  return tx
    .select({
      id: announcement.id,
      title: announcement.title,
      excerpt: sql<string>`left(${announcement.body}, ${BANNER_EXCERPT_LENGTH})`,
      publishedAt: announcement.publishedAt,
      bannerTone: announcement.bannerTone,
      bannerIcon: announcement.bannerIcon,
      bannerExpiresOn: announcement.bannerExpiresOn,
    })
    .from(announcement)
    .leftJoin(announcementRecipient, recipientJoin(actorId))
    .where(
      and(
        visible,
        isNotNull(announcement.bannerTone),
        or(
          isNotNull(announcementRecipient.userId),
          eq(announcement.authorId, actorId),
        ),
        or(isNull(announcementRecipient.readAt), acknowledgedBeforeReminder),
        bannerUnexpired,
      ),
    )
    .orderBy(
      sql`case ${announcement.bannerTone} when 'critical' then 0 when 'warning' then 1 else 2 end`,
      desc(announcement.publishedAt),
      desc(announcement.id),
    )
    .limit(ACTIVE_BANNER_LIMIT)
}
export async function snapshotRecipients(
  tx: AnnouncementTransaction,
  id: string,
  authorId: string,
) {
  await tx.execute(sql`insert into ${announcementRecipient} (announcement_id, user_id)
    select ${id}::uuid, ${user.id} from ${user} inner join ${employee} on ${employee.userId} = ${user.id}
    where ${employee.status} = 'active' and ${user.accessState} in ('active', 'invited') and ${user.id} <> ${authorId}`)
}
export async function acknowledge(
  tx: AnnouncementTransaction,
  actorId: string,
  id: string,
  action: 'dismiss' | 'read',
) {
  if (action === 'dismiss') {
    // Closing historical content must not enroll a later employee in old modal delivery.
    await tx
      .update(announcementRecipient)
      .set({ dismissedAt: sql`now()` })
      .where(
        and(
          eq(announcementRecipient.announcementId, id),
          eq(announcementRecipient.userId, actorId),
        ),
      )
    return
  }
  await tx
    .insert(announcementRecipient)
    .values({
      announcementId: id,
      userId: actorId,
      dismissedAt: sql`now()`,
      readAt: sql`now()`,
    })
    .onConflictDoUpdate({
      target: [
        announcementRecipient.announcementId,
        announcementRecipient.userId,
      ],
      set: {
        dismissedAt: sql`now()`,
        readAt: sql`coalesce(${announcementRecipient.readAt}, now())`,
      },
    })
}

export async function unreadCount(
  tx: AnnouncementTransaction,
  actorId: string,
) {
  const [result] = await tx
    .select({ value: count() })
    .from(announcementRecipient)
    .innerJoin(
      announcement,
      eq(announcement.id, announcementRecipient.announcementId),
    )
    .where(
      and(
        eq(announcementRecipient.userId, actorId),
        isNull(announcementRecipient.readAt),
        ne(announcement.authorId, actorId),
        visible,
      ),
    )
  return result.value
}

export async function deliveredPublication(
  tx: AnnouncementTransaction,
  actorId: string,
  id: string,
) {
  return (
    await tx
      .select({
        id: announcement.id,
        title: announcement.title,
        authorId: announcement.authorId,
        showOnLogin: announcement.showOnLogin,
        bannerTone: announcement.bannerTone,
      })
      .from(announcement)
      .innerJoin(announcementRecipient, recipientJoin(actorId))
      .where(
        and(
          eq(announcement.id, id),
          isNull(announcementRecipient.readAt),
          visible,
        ),
      )
  ).at(0)
}

/** Locks a visible announcement for editing, so concurrent edits and deletion apply in order. */
export async function editable(tx: AnnouncementTransaction, id: string) {
  return (
    await tx
      .select({
        id: announcement.id,
        title: announcement.title,
        showOnLogin: announcement.showOnLogin,
        bannerTone: announcement.bannerTone,
        bannerExpiresOn: announcement.bannerExpiresOn,
      })
      .from(announcement)
      .where(and(eq(announcement.id, id), visible))
      .for('update')
  ).at(0)
}
/** Replaces the editable content; delivery type, author and recipients never change here. */
export async function updateContent(
  tx: AnnouncementTransaction,
  actorId: string,
  id: string,
  content: {
    title: string
    body: string
    banner: AnnouncementBanner | null
  },
) {
  return (
    await tx
      .update(announcement)
      .set({
        title: content.title,
        body: content.body,
        bannerTone: content.banner?.tone ?? null,
        bannerIcon: content.banner?.icon ?? null,
        bannerExpiresOn: content.banner?.expiresOn ?? null,
        editedAt: sql`now()`,
        editedById: actorId,
      })
      .where(and(eq(announcement.id, id), visible))
      .returning({ id: announcement.id })
  ).at(0)
}
/**
 * Asks recipients to see a login modal or unexpired banner again. Conditional on the announcement
 * still qualifying, so a concurrent deletion or a passed banner day leaves nothing to remind.
 */
export async function markReminded(
  tx: AnnouncementTransaction,
  actorId: string,
  id: string,
) {
  return (
    await tx
      .update(announcement)
      .set({ remindedAt: sql`now()`, remindedById: actorId })
      .where(
        and(
          eq(announcement.id, id),
          visible,
          or(
            eq(announcement.showOnLogin, true),
            and(isNotNull(announcement.bannerTone), bannerUnexpired),
          ),
        ),
      )
      .returning({ id: announcement.id })
  ).at(0)
}

/** Conditional write: concurrent deletions of the same announcement succeed only once. */
export async function markDeleted(
  tx: AnnouncementTransaction,
  actorId: string,
  id: string,
) {
  return (
    await tx
      .update(announcement)
      .set({ deletedAt: sql`now()`, deletedById: actorId })
      .where(and(eq(announcement.id, id), visible))
      .returning({ id: announcement.id })
  ).at(0)
}
