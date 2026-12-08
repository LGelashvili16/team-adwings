import { sql } from 'drizzle-orm'
import {
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  uuid,
} from 'drizzle-orm/pg-core'
import { user } from '../auth/auth.schema'
import { updatedAt } from '../_shared/columns'
import { complaint } from './complaint.schema'

/**
 * One account's read receipt for one complaint. A row is written only when that
 * account explicitly opens the complaint detail or changes the complaint itself;
 * list queries, loaders and prefetches never write here. Every other account keeps
 * its own unread state. Receipts are derived display state, so they are removed
 * with the account or the complaint instead of blocking either deletion.
 */
export const complaintRead = pgTable(
  'complaint_read',
  {
    /** Authenticated reader; the receipt is removed with the account. */
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    /** Complaint this receipt belongs to; access is still rechecked on every read. */
    complaintId: uuid('complaint_id')
      .notNull()
      .references(() => complaint.id, { onDelete: 'cascade' }),
    /**
     * Highest complaint revision this account has seen. Revisions increase atomically
     * with every reply, assignment and status change, so a complaint whose current
     * revision is greater than this value has activity the account has not opened.
     * Writes only ever raise it, so an older tab cannot mark newer activity unread.
     */
    readRevision: integer('read_revision').notNull(),
    /** UTC instant of the latest receipt advance; informational only, never used to decide unread state. */
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.complaintId] }),
    check('complaint_read_revision_valid', sql`${t.readRevision} >= 0`),
  ],
)
