import { sql } from 'drizzle-orm'
import {
  check,
  date,
  time,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, timestamps, uuidv7PrimaryKey } from '../_shared/columns'
import { user } from '../auth/auth.schema'

/** One account's inclusive, date-only absence request. Decisions close pending requests; history is retained. */
export const leaveRequest = pgTable(
  'leave_request',
  {
    /** PostgreSQL 18 time-ordered identifier. */
    id: uuidv7PrimaryKey(),
    /** Authenticated requester, regardless of their company role; deletion preserves history. */
    requesterId: text('requester_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /**
     * Stable request category: day_off, unpaid_day_off (one date without pay, no allowance used),
     * vacation, sick_leave, unpaid_leave (a date range without pay) or early_leave (one date,
     * leaving at leaveTime; not an absence, the day stays a working day). Approved scheduled days
     * of both unpaid kinds reduce a fixed salary.
     */
    kind: text('kind')
      .$type<
        | 'day_off'
        | 'unpaid_day_off'
        | 'vacation'
        | 'sick_leave'
        | 'unpaid_leave'
        | 'early_leave'
      >()
      .notNull(),
    /** First requested company calendar date, inclusive, without a timezone conversion. */
    startDate: date('start_date').notNull(),
    /** Last requested company calendar date, inclusive; null only for an open sick-leave period. */
    endDate: date('end_date'),
    /** Company-local wall time (HH:MM) the employee leaves on an early_leave date; null for every other kind. */
    leaveTime: time('leave_time'),
    /** Requester's optional explanation, never authentication information. */
    note: text('note').notNull().default(''),
    /** Pending requests may be reviewed or cancelled before review. A reviewer may correct an approved request's dates or cancel an approved one-day request; rejected and cancelled requests keep their status. */
    status: text('status')
      .$type<'pending' | 'approved' | 'rejected' | 'cancelled'>()
      .notNull()
      .default('pending'),
    /** Optimistic revision prevents overwriting another reviewer's changes. */
    revision: integer('revision').notNull().default(0),
    /** Account responsible for the latest review, or for cancelling an approved request (the audit keeps the approver); null before review. */
    reviewerId: text('reviewer_id').references(() => user.id, {
      onDelete: 'restrict',
    }),
    /** Optional description of the latest review or of cancelling an approved request; empty when omitted or before the first review. */
    reviewReason: text('review_reason').notNull().default(''),
    /** UTC instant of the latest review or of cancelling an approved request, null until review. */
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    /** Paid working days debited on approval; retained so schedule changes never recalculate historical charges. Recounted only when a reviewer corrects the approved dates. Zero for day offs and unapproved requests. */
    chargedVacationDays: integer('charged_vacation_days').notNull().default(0),
    /**
     * Highest request revision the requester has seen in their own list. A reviewed request
     * whose revision is above this value shows the requester an unread dot. Display state only:
     * it never affects the workflow, and existing requests were backfilled as seen.
     */
    requesterSeenRevision: integer('requester_seen_revision')
      .notNull()
      .default(0),
    ...timestamps(),
  },
  (table) => [
    index('leave_request_own_created').on(
      table.requesterId,
      table.createdAt,
      table.id,
    ),
    index('leave_request_status_created').on(
      table.status,
      table.createdAt,
      table.id,
    ),
    check(
      'leave_request_dates_valid',
      sql`(${table.kind} = 'sick_leave' and (${table.endDate} is null or ${table.endDate} >= ${table.startDate})) or (${table.kind} <> 'sick_leave' and ${table.endDate} is not null and ${table.endDate} >= ${table.startDate} and ${table.endDate} - ${table.startDate} <= 365)`,
    ),
    check(
      'leave_request_kind_valid',
      sql`${table.kind} in ('day_off', 'unpaid_day_off', 'vacation', 'sick_leave', 'unpaid_leave', 'early_leave')`,
    ),
    // An early leave covers exactly one date and always states its time; no other kind has a time.
    check(
      'leave_request_early_leave_valid',
      sql`(${table.kind} = 'early_leave') = (${table.leaveTime} is not null) and (${table.kind} <> 'early_leave' or ${table.startDate} = ${table.endDate})`,
    ),
    check(
      'leave_request_status_valid',
      sql`${table.status} in ('pending', 'approved', 'rejected', 'cancelled')`,
    ),
    check(
      'leave_request_charge_valid',
      sql`${table.chargedVacationDays} between 0 and 366 and (${table.chargedVacationDays} = 0 or (${table.kind} = 'vacation' and ${table.status} = 'approved'))`,
    ),
    check('leave_request_revision_valid', sql`${table.revision} >= 0`),
    check(
      'leave_request_seen_revision_valid',
      sql`${table.requesterSeenRevision} between 0 and ${table.revision}`,
    ),
    check('leave_request_note_valid', sql`length(${table.note}) <= 500`),
    // Nobody reviews their own request; only a cancellation may name the requester, when an
    // administrator or owner cancels their own approved day.
    check(
      'leave_request_review_valid',
      sql`(${table.reviewerId} is null and ${table.reviewedAt} is null and ${table.reviewReason} = '' and ${table.status} in ('pending', 'cancelled')) or (${table.reviewerId} is not null and (${table.reviewerId} <> ${table.requesterId} or ${table.status} = 'cancelled') and ${table.reviewedAt} is not null and length(${table.reviewReason}) <= 500)`,
    ),
  ],
)

/** Append-only request history. Creation, date changes, and decisions commit with their minimal before/after facts. */
export const leaveAudit = pgTable(
  'leave_audit',
  {
    /** Database-generated history identity. */
    id: uuidv7PrimaryKey(),
    /** Request retained alongside its history. */
    requestId: uuid('request_id')
      .notNull()
      .references(() => leaveRequest.id, { onDelete: 'restrict' }),
    /** Account authorizing this action. */
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** Stable created, modified, approved, rejected, cancelled (before review by the requester, or after approval by a reviewer), closed, or corrected (approved dates changed) operation. */
    action: text('action').notNull(),
    /** Optional reviewer description or a fixed creation/cancellation explanation. */
    reason: text('reason').notNull(),
    /** Minimal prior request facts; null for creation. */
    before: jsonb('before'),
    /** Minimal resulting request facts. */
    after: jsonb('after').notNull(),
    /** Authoritative UTC audit instant. */
    createdAt: createdAt(),
  },
  (table) => [
    index('leave_audit_request').on(table.requestId, table.createdAt),
  ],
)
