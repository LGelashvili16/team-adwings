import { sql } from 'drizzle-orm'
import {
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, timestamps, uuidv7PrimaryKey } from '../_shared/columns'
import { user } from '../auth/auth.schema'
import { employee } from '../employees/employee.schema'

/** Whether a trip still counts: `active`, or `cancelled` with a reason (it then pays nothing). */
export type BusinessTripStatus = 'active' | 'cancelled'

/**
 * Where a drive's road distance and time came from: our OSRM server, Geoapify, the straight line
 * times the road factor at the GPS travel speeds when neither answered, or HR's own numbers.
 */
export type BusinessTripRouteSource =
  'osrm' | 'geoapify' | 'computed' | 'manual'

/** Stable history actions of a trip, shown in its change history. */
export type BusinessTripEventAction =
  'created' | 'updated' | 'route_recalculated' | 'drive_corrected' | 'cancelled'

/**
 * One business trip (მივლინება, docs/business-trips/business-trips-tasks.md): who goes, to which
 * stops in order, from which day until which day, and the daily money per person. HR creates and
 * edits it; payroll reads it on every calculation, so an edit reprices the months it touches. A
 * trip is never deleted: cancelling keeps it in the list and history and stops all its pay. The
 * drives start from and return to the office, or a custom place HR picks (decision 20); the point
 * is copied when the trip is saved, so moving the office later does not change an old trip.
 */
export const businessTrip = pgTable(
  'business_trip',
  {
    /** PostgreSQL 18 UUIDv7 identity. */
    id: uuidv7PrimaryKey(),
    /** Short Georgian name HR gives the trip, for example "ბათუმის ობიექტი"; 1 to 120 characters. */
    title: text('title').notNull(),
    /** First trip day, a company-local calendar date, inclusive. */
    startDate: date('start_date', { mode: 'string' }).notNull(),
    /** Last trip day, a company-local calendar date, inclusive; at most 92 days after the start. */
    endDate: date('end_date', { mode: 'string' }).notNull(),
    /** Daily money per person per trip day in tetri (3000 = 30 GEL), prefilled from the rate rules. */
    dailyAllowanceMinor: integer('daily_allowance_minor').notNull(),
    /**
     * Office revision the drives start from and return to (`company_office.version`), copied on
     * save; null when the trip starts from a custom place instead (decision 20).
     */
    originOfficeVersion: integer('origin_office_version'),
    /** Name of a custom starting place, for example "ქუთაისის საწყობი"; null when the trip starts at the office. */
    originLabel: text('origin_label'),
    /** WGS84 latitude of the starting place in degrees, copied so later office moves do not reroute the trip. */
    originLatitude: doublePrecision('origin_latitude').notNull(),
    /** WGS84 longitude of the starting place in degrees. */
    originLongitude: doublePrecision('origin_longitude').notNull(),
    /** 'active' or 'cancelled'; a cancelled trip pays nothing and cannot be edited again. */
    status: text('status')
      .$type<BusinessTripStatus>()
      .notNull()
      .default('active'),
    /**
     * HR's reason for cancelling, or the fixed note 'მიზეზი არ მიუთითებია.' when HR gave none;
     * empty while the trip is active.
     */
    cancelReason: text('cancel_reason').notNull().default(''),
    /** UTC instant the trip was cancelled; null while active. */
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    /** Increases on every saved change, so two people editing at once cannot overwrite each other. */
    revision: integer('revision').notNull().default(0),
    /** Account that created the trip; protected from deletion to keep attribution. */
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (table) => [
    index('business_trip_dates').on(table.startDate, table.endDate),
    index('business_trip_status_start').on(table.status, table.startDate),
    check(
      'business_trip_valid',
      sql`length(${table.title}) between 1 and 120
        and ${table.endDate} >= ${table.startDate}
        and ${table.endDate} - ${table.startDate} <= 92
        and ${table.dailyAllowanceMinor} between 0 and 100000
        and ((${table.originOfficeVersion} > 0 and ${table.originLabel} is null)
          or (${table.originOfficeVersion} is null and length(${table.originLabel}) between 1 and 200))
        and ${table.originLatitude} between -85 and 85
        and ${table.originLongitude} between -180 and 180
        and ${table.revision} >= 0
        and ${table.status} in ('active', 'cancelled')
        and ((${table.status} = 'active' and ${table.cancelledAt} is null and ${table.cancelReason} = '')
          or (${table.status} = 'cancelled' and ${table.cancelledAt} is not null and length(${table.cancelReason}) between 5 and 500))`,
    ),
  ],
)

/**
 * One stop of a trip, for example Kutaisi then Batumi (decision 19). Stops are visited in
 * `position` order; `arrival_date` is the day the crew gets there and never goes backwards.
 * Editing a stop's place drops the drives that touch it, so they are routed again.
 */
export const businessTripStop = pgTable(
  'business_trip_stop',
  {
    /** PostgreSQL 18 UUIDv7 identity, kept while HR edits the trip so its drives stay linked. */
    id: uuidv7PrimaryKey(),
    /** Trip this stop belongs to. */
    tripId: uuid('trip_id')
      .notNull()
      .references(() => businessTrip.id, { onDelete: 'restrict' }),
    /** Order of the stop in the trip, from 0. */
    position: integer('position').notNull(),
    /** Name of the place as HR sees it, for example "ბათუმი, ჭავჭავაძის 12"; 1 to 200 characters. */
    label: text('label').notNull(),
    /** WGS84 latitude of the stop in degrees, picked on the map. */
    latitude: doublePrecision('latitude').notNull(),
    /** WGS84 longitude of the stop in degrees. */
    longitude: doublePrecision('longitude').notNull(),
    /** Company-local date the crew arrives at this stop; the first stop's date is the trip's start date. */
    arrivalDate: date('arrival_date', { mode: 'string' }).notNull(),
    /** Database-generated UTC instant the stop was first saved. */
    createdAt: createdAt(),
  },
  (table) => [
    // Not unique: the service rewrites positions 0, 1, 2... on every save, so a reorder never
    // trips over its own rows half way through.
    index('business_trip_stop_trip').on(table.tripId, table.position),
    check(
      'business_trip_stop_valid',
      sql`${table.position} between 0 and 19
        and length(${table.label}) between 1 and 200
        and ${table.latitude} between -85 and 85
        and ${table.longitude} between -180 and 180`,
    ),
  ],
)

/**
 * One stored drive of a trip between the office and a stop or between two stops (decision 19),
 * with its road distance and drive time. It is routed once, when a trip that needs it is saved,
 * and shared by every member who makes it; a null stop means the trip's office. Removing a stop
 * removes its drives, which are only a cache of the route.
 */
export const businessTripDrive = pgTable(
  'business_trip_drive',
  {
    /** PostgreSQL 18 UUIDv7 identity. */
    id: uuidv7PrimaryKey(),
    /** Trip the drive belongs to. */
    tripId: uuid('trip_id')
      .notNull()
      .references(() => businessTrip.id, { onDelete: 'restrict' }),
    /** Stop the drive starts from; null when it starts at the office. */
    fromStopId: uuid('from_stop_id').references(() => businessTripStop.id, {
      onDelete: 'cascade',
    }),
    /** Stop the drive ends at; null when it returns to the office. */
    toStopId: uuid('to_stop_id').references(() => businessTripStop.id, {
      onDelete: 'cascade',
    }),
    /** Road distance in meters. */
    routeMeters: integer('route_meters').notNull(),
    /** Drive time in seconds, on roads without traffic for OSRM and Geoapify. */
    routeSeconds: integer('route_seconds').notNull(),
    /** Where the numbers came from: 'osrm', 'geoapify', 'computed' (straight line and speeds) or 'manual' (HR). */
    routeSource: text('route_source')
      .$type<BusinessTripRouteSource>()
      .notNull(),
    /** UTC instant the route was asked for or entered. */
    routeCheckedAt: timestamp('route_checked_at', {
      withTimezone: true,
    }).notNull(),
    /**
     * HR's reason for a manual correction, or the fixed note 'მიზეზი არ მიუთითებია.' when HR gave
     * none; empty for a routed drive.
     */
    manualReason: text('manual_reason').notNull().default(''),
  },
  (table) => [
    // One drive per start and end; the office is null on either side, so nulls must match too.
    unique('business_trip_drive_once')
      .on(table.tripId, table.fromStopId, table.toStopId)
      .nullsNotDistinct(),
    check(
      'business_trip_drive_valid',
      sql`(${table.fromStopId} is not null or ${table.toStopId} is not null)
        and (${table.fromStopId} is null or ${table.toStopId} is null or ${table.fromStopId} <> ${table.toStopId})
        and ${table.routeMeters} between 0 and 2000000
        and ${table.routeSeconds} between 0 and 604800
        and ${table.routeSource} in ('osrm', 'geoapify', 'computed', 'manual')
        and ((${table.routeSource} = 'manual' and length(${table.manualReason}) between 5 and 500)
          or (${table.routeSource} <> 'manual' and ${table.manualReason} = ''))`,
    ),
  ],
)

/**
 * One employee on one trip, with their own first and last day inside the trip's dates
 * (decision 9). Payroll pays every day in that range and the drives that follow from the stops.
 * Removing a person deletes the row; the trip's history keeps the change.
 */
export const businessTripMember = pgTable(
  'business_trip_member',
  {
    /** PostgreSQL 18 UUIDv7 identity. */
    id: uuidv7PrimaryKey(),
    /** Trip the person is on. */
    tripId: uuid('trip_id')
      .notNull()
      .references(() => businessTrip.id, { onDelete: 'restrict' }),
    /** Employee record of the person; protected from deletion to keep pay history. */
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employee.id, { onDelete: 'restrict' }),
    /** The person's first trip day, a company-local date inside the trip. */
    startDate: date('start_date', { mode: 'string' }).notNull(),
    /** The person's last trip day, a company-local date inside the trip. */
    endDate: date('end_date', { mode: 'string' }).notNull(),
    /** Database-generated UTC instant the person was added. */
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('business_trip_member_once').on(table.tripId, table.employeeId),
    // Payroll and the clock card look up a person's trips by date.
    index('business_trip_member_employee_dates').on(
      table.employeeId,
      table.startDate,
      table.endDate,
    ),
    check(
      'business_trip_member_dates_valid',
      sql`${table.endDate} >= ${table.startDate}`,
    ),
  ],
)

/**
 * Append-only history of a trip: creation, edits, route recalculations, manual drive corrections
 * and cancellation, with the account, time, reason and the changed facts. Written in the same
 * transaction as the change it describes.
 */
export const businessTripEvent = pgTable(
  'business_trip_event',
  {
    /** PostgreSQL 18 UUIDv7 identity, also the order of events. */
    id: uuidv7PrimaryKey(),
    /** Trip the event belongs to. */
    tripId: uuid('trip_id')
      .notNull()
      .references(() => businessTrip.id, { onDelete: 'restrict' }),
    /** Account that made the change; protected from deletion to keep attribution. */
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    /** 'created', 'updated', 'route_recalculated', 'drive_corrected' or 'cancelled'. */
    action: text('action').$type<BusinessTripEventAction>().notNull(),
    /** HR's reason, or a fixed Georgian note when none was given; 1 to 500 characters. */
    reason: text('reason').notNull(),
    /** Trip facts before the change (title, dates, money, stops, people); null for creation. */
    before: jsonb('before'),
    /** Trip facts after the change. */
    after: jsonb('after').notNull(),
    /** Database-generated UTC instant of the change. */
    createdAt: createdAt(),
  },
  (table) => [
    index('business_trip_event_trip').on(table.tripId, table.createdAt),
    check(
      'business_trip_event_valid',
      sql`${table.action} in ('created', 'updated', 'route_recalculated', 'drive_corrected', 'cancelled')
        and length(${table.reason}) between 1 and 500`,
    ),
  ],
)
