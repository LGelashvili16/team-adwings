import { sql } from 'drizzle-orm'
import {
  check,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { createdAt, uuidv7PrimaryKey } from '../_shared/columns'
import { job } from '../jobs/job.schema'
import { gpsDevice } from './gps.schema'
import { gpsJobVisit } from './gps-geofence.schema'
import { gpsOfficeCrossing } from './gps-office-presence.schema'

/** Where a travel leg started: an office exit or a job zone exit. */
export type TravelLegOriginKind = 'office_exit' | 'visit_exit'

/** Where a travel leg ended; `not_returned` when the vehicle never re-entered the office zone after its last job. */
export type TravelLegDestinationKind =
  'visit_entry' | 'office_entry' | 'not_returned'

/** Routing service that gave a leg's road route: our own OSRM server or Geoapify (docs/operations/osrm-routing.md). */
export type TravelRouteProvider = 'osrm' | 'geoapify'

/**
 * One drive of a job vehicle between two GPS anchors (docs/gps/gps-travel-pay-tasks.md): office exit
 * -> first job zone entry, job zone exit -> next job zone entry, last job zone exit -> office
 * entry, or a last job zone exit after which the vehicle never came back. The GPS presence task
 * writes each leg once, when its destination is known; afterwards only its road route is filled
 * in. A leg stores only recorded facts; payroll plans and prices it with the month's travel rules
 * and HR's distance for the job, and pays the recorded crew of the visits in
 * `gps_travel_leg_crew_visit`.
 */
export const gpsTravelLeg = pgTable(
  'gps_travel_leg',
  {
    /** PostgreSQL 18 UUIDv7 identity. */
    id: uuidv7PrimaryKey(),
    /** Tracker of the vehicle that drove the leg. */
    deviceId: uuid('device_id')
      .notNull()
      .references(() => gpsDevice.id, { onDelete: 'restrict' }),
    /** Where the leg started: 'office_exit' or 'visit_exit'. */
    originKind: text('origin_kind').$type<TravelLegOriginKind>().notNull(),
    /** Office exit that started an outbound leg; null for a leg that started at a job. */
    originCrossingId: uuid('origin_crossing_id').references(
      () => gpsOfficeCrossing.id,
      { onDelete: 'restrict' },
    ),
    /** Job zone visit whose exit started the leg (the last zone left in a stay); null for an outbound leg. */
    originVisitId: uuid('origin_visit_id').references(() => gpsJobVisit.id, {
      onDelete: 'restrict',
    }),
    /** Where the leg ended: 'visit_entry', 'office_entry' or 'not_returned' (the vehicle never re-entered the office zone). */
    destinationKind: text('destination_kind')
      .$type<TravelLegDestinationKind>()
      .notNull(),
    /** Office entry that ended a return leg; null otherwise. */
    destinationCrossingId: uuid('destination_crossing_id').references(
      () => gpsOfficeCrossing.id,
      { onDelete: 'restrict' },
    ),
    /** First job zone visit entered at the destination; null for a return leg. */
    destinationVisitId: uuid('destination_visit_id').references(
      () => gpsJobVisit.id,
      { onDelete: 'restrict' },
    ),
    /** UTC instant the vehicle left: the office exit or the zone exit. */
    departedAt: timestamp('departed_at', { withTimezone: true }).notNull(),
    /** UTC instant it arrived: the zone entry or office entry; null when it never returned. */
    arrivedAt: timestamp('arrived_at', { withTimezone: true }),
    /** Company-local date of the departure; the earning day of the leg. */
    workDate: date('work_date', { mode: 'string' }).notNull(),
    /** IANA company timezone used for `work_date`, kept so later timezone changes do not move the leg. */
    timezone: text('timezone').notNull(),
    /** WGS84 latitude of the start point (office or job site); null when unknown. */
    fromLatitude: doublePrecision('from_latitude'),
    /** WGS84 longitude of the start point; null together with the latitude. */
    fromLongitude: doublePrecision('from_longitude'),
    /** WGS84 latitude of the end point (job site or office); null when unknown. */
    toLatitude: doublePrecision('to_latitude'),
    /** WGS84 longitude of the end point; null together with the latitude. */
    toLongitude: doublePrecision('to_longitude'),
    /** Straight-line distance between the two points in whole meters; null when a point is unknown. */
    straightLineMeters: integer('straight_line_meters'),
    /**
     * Job whose HR distance from the office (`job_travel_distance`) replaces the computed distance:
     * the destination job of an outbound leg or the last job of a return leg; null between jobs.
     * Protected from deletion because the leg is pay evidence.
     */
    officeDistanceJobId: uuid('office_distance_job_id').references(
      () => job.id,
      { onDelete: 'restrict' },
    ),
    /**
     * Road distance in whole meters from the routing provider (`route_provider`) between the two
     * points; null until a route is known. Set together with `route_seconds`.
     */
    routeMeters: integer('route_meters'),
    /** Drive time in whole seconds from the routing provider, on roads without traffic; null until a route is known. */
    routeSeconds: integer('route_seconds'),
    /**
     * Which service gave the route: 'osrm' (our own server, asked first) or 'geoapify'. A route
     * reused from an earlier leg between the same places keeps that leg's provider. Null exactly
     * when no route is known; routes saved before 2026-12-16 came from Geoapify.
     */
    routeProvider: text('route_provider').$type<TravelRouteProvider>(),
    /**
     * UTC instant the GPS task last asked the routing providers; null when it has not asked yet
     * (for example no provider is configured). A failed request is retried later.
     */
    routeCheckedAt: timestamp('route_checked_at', { withTimezone: true }),
    /** Database-generated UTC instant the GPS task recorded the leg. */
    createdAt: createdAt(),
  },
  (table) => [
    // One leg per origin anchor makes a retried GPS run idempotent.
    uniqueIndex('gps_travel_leg_origin_crossing')
      .on(table.originCrossingId)
      .where(sql`${table.originCrossingId} is not null`),
    uniqueIndex('gps_travel_leg_origin_visit')
      .on(table.originVisitId)
      .where(sql`${table.originVisitId} is not null`),
    // Payroll reads a month's legs by departure date.
    index('gps_travel_leg_work_date').on(table.workDate),
    // The GPS task reads a tracker's recent legs.
    index('gps_travel_leg_device_departed').on(
      table.deviceId,
      table.departedAt.desc(),
    ),
    // Foreign keys PostgreSQL does not index by itself.
    index('gps_travel_leg_destination_visit').on(table.destinationVisitId),
    index('gps_travel_leg_destination_crossing').on(
      table.destinationCrossingId,
    ),
    index('gps_travel_leg_office_job').on(table.officeDistanceJobId),
    // The GPS task looks up recent legs still waiting for a road route.
    index('gps_travel_leg_route_pending')
      .on(table.createdAt)
      .where(sql`${table.routeMeters} is null`),
    check(
      'gps_travel_leg_valid',
      sql`(
        (${table.originKind} = 'office_exit' and ${table.originCrossingId} is not null and ${table.originVisitId} is null)
        or (${table.originKind} = 'visit_exit' and ${table.originVisitId} is not null and ${table.originCrossingId} is null)
      ) and (
        (${table.destinationKind} = 'visit_entry' and ${table.destinationVisitId} is not null and ${table.destinationCrossingId} is null and ${table.arrivedAt} is not null)
        or (${table.destinationKind} = 'office_entry' and ${table.destinationCrossingId} is not null and ${table.destinationVisitId} is null and ${table.arrivedAt} is not null)
        or (${table.destinationKind} = 'not_returned' and ${table.destinationCrossingId} is null and ${table.destinationVisitId} is null and ${table.arrivedAt} is null)
      ) and (${table.arrivedAt} is null or ${table.arrivedAt} >= ${table.departedAt})
      and (${table.straightLineMeters} is null or ${table.straightLineMeters} >= 0)
      and ((${table.routeMeters} is null and ${table.routeSeconds} is null and ${table.routeProvider} is null)
        or (${table.routeMeters} > 0 and ${table.routeSeconds} > 0 and ${table.routeProvider} in ('osrm', 'geoapify')))
      and ((${table.fromLatitude} is null) = (${table.fromLongitude} is null))
      and ((${table.toLatitude} is null) = (${table.toLongitude} is null))`,
    ),
  ],
)

/**
 * Visits whose recorded crew earns a travel leg: the destination stay of an outbound or
 * between-jobs leg, or the last stay before a return. Overlapping job zones form one stay, so a
 * leg can name several visits; each person is still paid once per leg. Payroll reads the crew at
 * calculation time, so HR crew corrections change who earns the leg.
 */
export const gpsTravelLegCrewVisit = pgTable(
  'gps_travel_leg_crew_visit',
  {
    /** Travel leg earned by the visit's crew. */
    legId: uuid('leg_id')
      .notNull()
      .references(() => gpsTravelLeg.id, { onDelete: 'restrict' }),
    /** Job zone visit whose recorded crew earns the leg. */
    visitId: uuid('visit_id')
      .notNull()
      .references(() => gpsJobVisit.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.legId, table.visitId] }),
    // Payroll joins from the crew's visits to their legs.
    index('gps_travel_leg_crew_visit_visit').on(table.visitId),
  ],
)
