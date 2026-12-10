import '@tanstack/react-start/server-only'
import { currentAuthorization } from '#/lib/authorization/permissions'
import { assertPermission } from '#/lib/authorization/access'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import {
  acknowledgeAnnouncementNotification,
  deliverAnnouncementNotifications,
  withdrawAnnouncementNotifications,
} from '#/features/notifications/server/notifications.service.server'
import {
  acknowledgeAnnouncementSchema,
  announcementLookupSchema,
  announcementSearchSchema,
  deleteAnnouncementSchema,
  publishAnnouncementSchema,
} from '../announcements.schemas'
import * as repository from './announcements.repository.server'
import { companyLocalDate } from '#/features/scheduling/scheduling.rules'
import { ANNOUNCEMENT_TIMEZONE } from '../announcements.banner'
import type {
  AnnouncementBannerIcon,
  AnnouncementBannerTone,
} from '../announcements.banner'
import type {
  ActiveAnnouncementBanner,
  AnnouncementBanner,
} from '../announcements.types'
import type { Actor } from '#/lib/authorization/actor'

export class AnnouncementError extends Error {}
async function authorized(
  tx: repository.AnnouncementTransaction,
  actor: Actor | null,
  manage = false,
) {
  if (!actor) throw new AuthorizationError()
  const record = await repository.currentAccount(tx, actor.id)
  if (
    !record ||
    record.accessState !== 'active' ||
    record.employmentStatus === 'inactive'
  )
    throw new AuthorizationError()
  if (manage)
    assertPermission(
      { ...actor, ...currentAuthorization(record) },
      'announcements.manage',
    )
  return actor.id
}
type BannerColumns = {
  bannerTone: AnnouncementBannerTone | null
  bannerIcon: AnnouncementBannerIcon | null
  bannerExpiresOn: string | null
}
function bannerOf(row: BannerColumns): AnnouncementBanner | null {
  return row.bannerTone
    ? {
        tone: row.bannerTone,
        icon: row.bannerIcon,
        expiresOn: row.bannerExpiresOn,
      }
    : null
}
function serialize<
  T extends { publishedAt: Date; readAt: Date | null } & BannerColumns,
>({ bannerTone, bannerIcon, bannerExpiresOn, ...row }: T) {
  return {
    ...row,
    publishedAt: row.publishedAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
    banner: bannerOf({ bannerTone, bannerIcon, bannerExpiresOn }),
  }
}
function sameBanner(
  stored: BannerColumns,
  requested: AnnouncementBanner | null,
) {
  const banner = bannerOf(stored)
  return (
    banner?.tone === requested?.tone &&
    banner?.icon === requested?.icon &&
    banner?.expiresOn === requested?.expiresOn
  )
}
export async function listAnnouncements(actor: Actor | null, input: unknown) {
  const data = announcementSearchSchema.parse(input)
  return repository.transact(
    async (tx) => {
      const actorId = await authorized(tx, actor)
      const result = await repository.list(tx, actorId, data)
      return { ...result, items: result.items.map(serialize) }
    },
    { isolationLevel: 'repeatable read' },
  )
}
export async function getAnnouncement(actor: Actor | null, input: unknown) {
  const { id } = announcementLookupSchema.parse(input)
  return repository.transact(async (tx) => {
    const actorId = await authorized(tx, actor)
    const result = await repository.detail(tx, actorId, id)
    if (!result) throw new AnnouncementError('განცხადება ვერ მოიძებნა.')
    return serialize(result)
  })
}
export async function getLoginAnnouncement(actor: Actor | null, loginAt: Date) {
  return repository.transact(
    async (tx) => {
      const actorId = await authorized(tx, actor)
      const result = await repository.nextLogin(tx, actorId, loginAt)
      return {
        item: result.item ? serialize(result.item) : null,
        remaining: result.remaining,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}
export async function getActiveBanners(
  actor: Actor | null,
): Promise<Array<ActiveAnnouncementBanner>> {
  return repository.transact(async (tx) => {
    const actorId = await authorized(tx, actor)
    const rows = await repository.activeBanners(tx, actorId)
    return rows.flatMap(
      ({ bannerTone, bannerIcon, bannerExpiresOn, publishedAt, ...row }) => {
        const banner = bannerOf({ bannerTone, bannerIcon, bannerExpiresOn })
        return banner
          ? [{ ...row, publishedAt: publishedAt.toISOString(), banner }]
          : []
      },
    )
  })
}
export async function publishAnnouncement(actor: Actor | null, input: unknown) {
  const data = publishAnnouncementSchema.parse(input)
  // The client cannot know the company day reliably, so the past-expiry rule lives here.
  if (
    data.banner?.expiresOn &&
    data.banner.expiresOn < companyLocalDate(new Date(), ANNOUNCEMENT_TIMEZONE)
  )
    throw new AnnouncementError('ჩვენების ბოლო დღე წარსულში ვერ იქნება.')
  return repository.transact(async (tx) => {
    const actorId = await authorized(tx, actor, true)
    // Serialize retries from the same publisher; publication and delivery commit together.
    const created = await repository.insertPublication(tx, actorId, data)
    if (!created) {
      const existing = await repository.publicationForRequest(
        tx,
        actorId,
        data.requestId,
      )
      if (
        !existing ||
        existing.title !== data.title ||
        existing.body !== data.body ||
        existing.showOnLogin !== data.showOnLogin ||
        !sameBanner(existing, data.banner)
      )
        throw new AnnouncementError(
          'მოთხოვნა შეიცვალა. განაახლეთ გვერდი და სცადეთ ხელახლა.',
        )
      return { id: existing.id }
    }
    await repository.snapshotRecipients(tx, created.id, actorId)
    // Modal and banner deliveries announce themselves; only inbox delivery uses the bell.
    if (!data.showOnLogin && !data.banner)
      await deliverAnnouncementNotifications(tx, {
        id: created.id,
        title: data.title,
      })
    await signalRealtime(tx, { topic: 'announcements', subjectId: created.id })
    return created
  })
}
/**
 * Deletes an announcement for everyone. Any current announcements manager may delete any
 * publication, not only their own. The grant is rechecked from persistence in the same
 * transaction as the conditional write, so a revoked grant or a concurrent deletion cannot succeed.
 */
export async function deleteAnnouncement(actor: Actor | null, input: unknown) {
  const { id } = deleteAnnouncementSchema.parse(input)
  return repository.transact(async (tx) => {
    const actorId = await authorized(tx, actor, true)
    const deleted = await repository.markDeleted(tx, actorId, id)
    if (!deleted)
      throw new AnnouncementError('განცხადება ვერ მოიძებნა ან უკვე წაშლილია.')
    await withdrawAnnouncementNotifications(tx, id)
    // A broadcast without a subject refreshes every reader's list, unread dot and modal queue.
    await signalRealtime(tx, { topic: 'announcements' })
    return deleted
  })
}
export async function acknowledgeAnnouncement(
  actor: Actor | null,
  input: unknown,
) {
  const data = acknowledgeAnnouncementSchema.parse(input)
  return repository.transact(async (tx) => {
    const actorId = await authorized(tx, actor)
    if (!(await repository.detail(tx, actorId, data.id)))
      throw new AnnouncementError('განცხადება ვერ მოიძებნა.')
    await repository.acknowledge(tx, actorId, data.id, data.action)
    if (data.action === 'read')
      await acknowledgeAnnouncementNotification(tx, actorId, data.id)
    await signalRealtime(tx, { topic: 'announcements', recipientId: actorId })
    return { id: data.id }
  })
}

/** Minimal stream projection; recipients and current account access are checked in persistence. */
export async function announcementRealtimeState(
  actor: Actor | null,
  publishedId?: string,
) {
  if (publishedId)
    publishedId = announcementLookupSchema.shape.id.parse(publishedId)
  return repository.transact(async (tx) => {
    const actorId = await authorized(tx, actor)
    const unreadCount = await repository.unreadCount(tx, actorId)
    const publication = publishedId
      ? await repository.deliveredPublication(tx, actorId, publishedId)
      : undefined
    return {
      unreadCount,
      ...(publication && publication.authorId !== actorId
        ? {
            published: {
              id: publication.id,
              title: publication.title,
              showOnLogin: publication.showOnLogin,
              banner: publication.bannerTone !== null,
            },
          }
        : {}),
    }
  })
}
