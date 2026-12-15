import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, timestamps, uuidv7PrimaryKey } from '../_shared/columns'
import { gpsDevice, gpsPosition } from './gps.schema'
import type { GpsPresenceState } from './gps-geofence.schema'

/** `exit`: the tracker left the office zone. `entry`: it came back into it. */
export type GpsOfficeCrossingKind = 'exit' | 'entry'

/**
 * Office zone dwell state of one tracker, with the same rules as a job zone: 3 minutes inside to
 * confirm an entry, 5 minutes outside to confirm an exit, and sleep mode never counts as leaving.
 * One row per enabled tracker once the office is set; it only remembers where the tracker stands.
 */
export const gpsOfficePresence = pgTable(
  'gps_office_presence',
  {
    /** Tracker being evaluated; one row per tracker. */
    deviceId: uuid('device_id')
      .primaryKey()
      .references(() => gpsDevice.id, { onDelete: 'restrict' }),
    /** Current dwell-filtered state: outside, pending_entry, inside or pending_exit. */
    state: text('state').$type<GpsPresenceState>().notNull(),
    /** Office revision (company_office.version) evaluated on the last fix. */
    officeVersion: integer('office_version').notNull(),
    /** UTC time of the first fix of a pending entry or exit; null when settled. */
    candidateSince: timestamp('candidate_since', { withTimezone: true }),
    /** GPS fix that started the pending entry or exit; null when settled. */
    candidateFixId: uuid('candidate_fix_id').references(() => gpsPosition.id, {
      onDelete: 'restrict',
    }),
    /** UTC time of the latest evaluated valid fix, so older or replayed packets never reverse the state. */
    lastFixAt: timestamp('last_fix_at', { withTimezone: true }),
    /** Latest evaluated valid fix; kept by GPS retention because evaluation resumes from it. */
    lastFixId: uuid('last_fix_id').references(() => gpsPosition.id, {
      onDelete: 'restrict',
    }),
    /** UTC time of the latest valid fix inside the office zone. */
    lastInsideFixAt: timestamp('last_inside_fix_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    check(
      'gps_office_presence_state_valid',
      sql`${table.state} in ('outside', 'pending_entry', 'inside', 'pending_exit') and ${table.officeVersion} > 0`,
    ),
  ],
)

/**
 * Confirmed office exits and entries of a tracker, kept as permanent evidence. Task E reads the
 * exit of a job's tracker to end a crew member's after-hours session when the vehicle leaves the
 * office. Rows are never updated or deleted.
 */
export const gpsOfficeCrossing = pgTable(
  'gps_office_crossing',
  {
    /** PostgreSQL 18 UUIDv7 identity. */
    id: uuidv7PrimaryKey(),
    /** Tracker that crossed the office zone boundary. */
    deviceId: uuid('device_id')
      .notNull()
      .references(() => gpsDevice.id, { onDelete: 'restrict' }),
    /** Direction: 'exit' or 'entry'. */
    kind: text('kind').$type<GpsOfficeCrossingKind>().notNull(),
    /** UTC instant of the crossing: the first outside fix of a confirmed exit, or the first inside fix of a confirmed entry. */
    crossedAt: timestamp('crossed_at', { withTimezone: true }).notNull(),
    /** The fix at `crossedAt`; kept by GPS retention as evidence. */
    fixId: uuid('fix_id')
      .notNull()
      .references(() => gpsPosition.id, { onDelete: 'restrict' }),
    /** Office revision whose zone was crossed. */
    officeVersion: integer('office_version').notNull(),
    /**
     * True for an exit the tracker could not confirm because it fell completely silent (no
     * position or heartbeat for 2 hours) after its first fix outside the zone, for example a dead
     * battery. The exit is then dated at that first outside fix and reviewers are told; false for an
     * exit or entry confirmed by the normal dwell rules.
     */
    silent: boolean('silent').notNull().default(false),
    /** Database-generated UTC creation instant. */
    createdAt: createdAt(),
  },
  (table) => [
    // A retried evaluation of the same fix never records the crossing twice.
    uniqueIndex('gps_office_crossing_once').on(
      table.deviceId,
      table.kind,
      table.fixId,
    ),
    // Task E looks up a tracker's latest crossings after a session started.
    index('gps_office_crossing_device_recent').on(
      table.deviceId,
      table.crossedAt.desc(),
    ),
    // The retention task checks whether each old point is still referenced.
    index('gps_office_crossing_fix').on(table.fixId),
    check(
      'gps_office_crossing_valid',
      sql`${table.kind} in ('exit', 'entry') and ${table.officeVersion} > 0 and (not ${table.silent} or ${table.kind} = 'exit')`,
    ),
  ],
)
