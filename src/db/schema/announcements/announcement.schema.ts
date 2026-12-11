import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { ANNOUNCEMENT_BANNER_ICONS } from '#/features/announcements/announcements.banner'
import type {
  AnnouncementBannerIcon,
  AnnouncementBannerTone,
} from '#/features/announcements/announcements.banner'
import { uuidv7PrimaryKey } from '../_shared/columns'
import { user } from '../auth/auth.schema'

/**
 * One company announcement, published immediately by an authorized HR or platform account.
 * Content is immutable. Withdrawal is a soft delete: the row and its acknowledgements are kept,
 * but every directory, modal, unread and inbox query hides it for all users.
 */
export const announcement = pgTable(
  'announcement',
  {
    /** PostgreSQL 18 UUIDv7 identity, shared by listing, modal and inbox links. */
    id: uuidv7PrimaryKey(),
    /** Publishing account, retained with the announcement; account deletion cannot erase attribution. */
    authorId: text('author_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Client operation identifier, scoped to the author, preventing duplicate publication on retries. */
    requestId: uuid('request_id').notNull(),
    /** Plain-text announcement heading, rendered through React escaping. */
    title: text('title').notNull(),
    /** Plain-text announcement contents; no executable or rich HTML is stored. */
    body: text('body').notNull(),
    /** Legacy column name: true selects immediate/sign-in modal delivery until explicit reading; false selects the inbox or banner. */
    showOnLogin: boolean('show_on_login').notNull().default(false),
    /**
     * Status tone of a top-of-app banner: info, success, warning or critical. Null means the
     * announcement is not a banner. Banners stay visible to each recipient until they read it.
     */
    bannerTone: text('banner_tone').$type<AnnouncementBannerTone>(),
    /** Curated Tabler icon key shown in the banner; null hides the icon or marks a non-banner announcement. */
    bannerIcon: text('banner_icon').$type<AnnouncementBannerIcon>(),
    /** Last company-local (Asia/Tbilisi) calendar day the banner is shown, inclusive; null shows it until read. */
    bannerExpiresOn: date('banner_expires_on', { mode: 'string' }),
    /**
     * UTC instant a manager last asked to show this banner or login modal again. Recipients whose
     * latest acknowledgement (`announcement_recipient.dismissed_at`) is older see it again; their
     * original `read_at` is kept. Null when no reminder was sent; never set on bell-only announcements.
     */
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    /** Account that sent the latest reminder, kept for accountability; null without a reminder. */
    remindedById: text('reminded_by_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    /**
     * UTC instant a manager last changed the title, text or banner settings after publishing;
     * null when never edited. Earlier text is not kept, only that and by whom it was edited.
     */
    editedAt: timestamp('edited_at', { withTimezone: true }),
    /** Account that made the latest edit, kept for accountability; null when never edited. */
    editedById: text('edited_by_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    /** Database publication instant in UTC; determines chronological listing and modal queue order. */
    publishedAt: timestamp('published_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    /** UTC instant an HR or platform account deleted the announcement for everyone; null while it is visible. */
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    /** Account that deleted the announcement, kept for accountability; null while it is visible. */
    deletedById: text('deleted_by_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
  },
  (table) => [
    uniqueIndex('announcement_author_request').on(
      table.authorId,
      table.requestId,
    ),
    index('announcement_recent').on(table.publishedAt.desc(), table.id.desc()),
    check(
      'announcement_title_length',
      sql`length(trim(${table.title})) between 1 and 160`,
    ),
    check(
      'announcement_body_length',
      sql`length(trim(${table.body})) between 1 and 10000`,
    ),
    // Values mirror the client-safe Zod enums; the database rejects anything else.
    check(
      'announcement_banner_tone_value',
      sql`${table.bannerTone} in ('info', 'success', 'warning', 'critical')`,
    ),
    check(
      'announcement_banner_icon_value',
      sql`${table.bannerIcon} in (${sql.raw(
        ANNOUNCEMENT_BANNER_ICONS.map((icon) => `'${icon}'`).join(', '),
      )})`,
    ),
    // A banner is its own delivery mode: never a modal, and icon/expiry exist only on banners.
    check(
      'announcement_banner_delivery',
      sql`${table.bannerTone} is null and ${table.bannerIcon} is null and ${table.bannerExpiresOn} is null
        or ${table.bannerTone} is not null and not ${table.showOnLogin}`,
    ),
    // A reminder always records both the instant and the responsible account.
    check(
      'announcement_reminder_complete',
      sql`(${table.remindedAt} is null) = (${table.remindedById} is null)`,
    ),
    // An edit always records both the instant and the responsible account.
    check(
      'announcement_edit_complete',
      sql`(${table.editedAt} is null) = (${table.editedById} is null)`,
    ),
    // Only banners and login modals can be shown again; bell-only delivery has nothing to reappear.
    check(
      'announcement_reminder_delivery',
      sql`${table.remindedAt} is null or ${table.bannerTone} is not null or ${table.showOnLogin}`,
    ),
    // Deletion always records both the instant and the responsible account.
    check(
      'announcement_deletion_complete',
      sql`(${table.deletedAt} is null) = (${table.deletedById} is null)`,
    ),
  ],
)

/** One employee's delivery and acknowledgement state. Publication snapshots eligible employees; future employees can still read historical announcements voluntarily. */
export const announcementRecipient = pgTable(
  'announcement_recipient',
  {
    /** Published announcement being delivered; deletion is restricted to retain acknowledgements. */
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcement.id, { onDelete: 'restrict' }),
    /** Recipient login identity, derived server-side; other accounts cannot alter this state. */
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Last UTC dismissal/reading instant. Unread dismissals before the current sign-in are eligible for reminders. */
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
    /** UTC instant of explicit reading; null also covers a dismissed but unread announcement. */
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.announcementId, table.userId] }),
    // Live unread state includes dismissed publications until the employee explicitly reads them.
    index('announcement_recipient_unread')
      .on(table.userId)
      .where(sql`${table.readAt} is null`),
    index('announcement_recipient_pending')
      .on(table.userId, table.announcementId)
      .where(sql`${table.dismissedAt} is null and ${table.readAt} is null`),
  ],
)
