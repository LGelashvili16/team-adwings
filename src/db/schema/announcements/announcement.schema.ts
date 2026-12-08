import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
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
    /** Legacy column name: true selects immediate/sign-in modal delivery until explicit reading; false selects the inbox. */
    showOnLogin: boolean('show_on_login').notNull().default(false),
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
