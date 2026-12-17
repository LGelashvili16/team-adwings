import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
} from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '#/db'
import {
  companyOffice,
  gpsDevice,
  gpsJobVisit,
  gpsJobVisitCrew,
  gpsOfficeCrossing,
  gpsTravelLeg,
  gpsTravelLegCrewVisit,
  job,
  jobTravelDistance,
} from '#/db/schema'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import {
  requestTravelRoute,
  travelRouteProviders,
} from '#/server/integrations/routing.server'
import { companyLocalDate } from '#/features/scheduling/scheduling.rules'
import { GPS_TRAVEL_TRIP_LIMIT_MS, buildTravelLegs } from '../gps-travel.rules'
import type { TravelPoint, TravelRoute } from '../gps-travel.rules'
import type { TravelRouteProvider } from '#/db/schema/gps/gps-travel.schema'
import type { GpsTravelLegPayrollInput } from '#/features/payroll/attendance-payroll/evaluation.types'
import type { PayrollTransaction } from '#/features/payroll/server/payroll-settings.repository.server'

export type ProcessGpsTravelResult = {
  devicesProcessed: number
  legsRecorded: number
  /** Legs that received a road route in this run, from the provider or an earlier identical leg. */
  routesFilled: number
}

/** Road routes asked for per run, so one run stays short and within the provider's free plan. */
const ROUTES_PER_RUN = 25
/** A failed routing request is retried after this long. */
const ROUTE_RETRY_MS = 60 * 60 * 1000
/** Points within about 50 m count as the same place, so a repeated office-job drive reuses its route. */
const ROUTE_REUSE_DEGREES = 0.0005

/**
 * Anchors older than this are not turned into new legs. Three days covers a task outage over a
 * weekend while keeping each run bounded; the trip limit is added on top so a leg near the edge
 * still sees the anchor that ends it.
 */
const TRAVEL_LOOKBACK_MS = 3 * 24 * 3600 * 1000

/**
 * Records paid-travel legs of every enabled tracker from the office crossings and job zone visits
 * the GPS presence task already confirmed (docs/gps/gps-travel-pay-tasks.md). It runs after job zones,
 * office crossings and departures, so a run sees every anchor confirmed so far. A leg is written
 * once, when its destination is known (or the trip limit passed without a return), together with
 * the visits whose crew earns it; the unique origin index makes a retried run a no-op. Legs are
 * facts only: payroll plans and prices them with the month's rules.
 */
export async function processGpsTravelLegs(options?: {
  now?: Date
  deviceId?: string
}): Promise<ProcessGpsTravelResult> {
  const now = options?.now ?? new Date()
  const summary: ProcessGpsTravelResult = {
    devicesProcessed: 0,
    legsRecorded: 0,
    routesFilled: 0,
  }
  const offices = await db
    .select({
      version: companyOffice.version,
      latitude: companyOffice.latitude,
      longitude: companyOffice.longitude,
      diameter: companyOffice.diameter,
    })
    .from(companyOffice)
    .orderBy(desc(companyOffice.version))
  // Without an office there are no office legs, and no return can be planned.
  if (offices.length === 0) return summary
  const officeByVersion = new Map<number, TravelPoint>(
    offices.map((office) => [
      office.version,
      { latitude: office.latitude, longitude: office.longitude },
    ]),
  )
  const currentOffice = officeByVersion.get(offices[0].version) ?? null
  const { timezone } = await getCompanyWorkday(now)

  const legsFrom = new Date(now.getTime() - TRAVEL_LOOKBACK_MS)
  const anchorsFrom = new Date(legsFrom.getTime() - GPS_TRAVEL_TRIP_LIMIT_MS)
  const devices = await db
    .select({ id: gpsDevice.id })
    .from(gpsDevice)
    .where(
      and(
        eq(gpsDevice.enabled, true),
        options?.deviceId ? eq(gpsDevice.id, options.deviceId) : undefined,
      ),
    )
    .orderBy(asc(gpsDevice.id))

  for (const device of devices) {
    const crossings = await db
      .select({
        crossingId: gpsOfficeCrossing.id,
        kind: gpsOfficeCrossing.kind,
        at: gpsOfficeCrossing.crossedAt,
        officeVersion: gpsOfficeCrossing.officeVersion,
      })
      .from(gpsOfficeCrossing)
      .where(
        and(
          eq(gpsOfficeCrossing.deviceId, device.id),
          gte(gpsOfficeCrossing.crossedAt, anchorsFrom),
          lte(gpsOfficeCrossing.crossedAt, now),
        ),
      )
      .orderBy(asc(gpsOfficeCrossing.crossedAt))
    const visits = await db
      .select({
        visitId: gpsJobVisit.id,
        jobId: gpsJobVisit.jobId,
        entryAt: gpsJobVisit.confirmedEntryAt,
        exitAt: gpsJobVisit.confirmedExitAt,
        latitude: job.latitude,
        longitude: job.longitude,
      })
      .from(gpsJobVisit)
      .innerJoin(job, eq(job.id, gpsJobVisit.jobId))
      .where(
        and(
          eq(gpsJobVisit.deviceId, device.id),
          lte(gpsJobVisit.confirmedEntryAt, now),
          or(
            gte(gpsJobVisit.confirmedEntryAt, anchorsFrom),
            isNull(gpsJobVisit.confirmedExitAt),
            gte(gpsJobVisit.confirmedExitAt, anchorsFrom),
          ),
        ),
      )
      .orderBy(asc(gpsJobVisit.confirmedEntryAt))
    if (crossings.length === 0 && visits.length === 0) continue
    summary.devicesProcessed++

    const drafts = buildTravelLegs({
      crossings: crossings.map((crossing) => ({
        crossingId: crossing.crossingId,
        kind: crossing.kind,
        at: crossing.at,
        point: officeByVersion.get(crossing.officeVersion) ?? null,
      })),
      visits: visits.map((visit) => ({
        visitId: visit.visitId,
        jobId: visit.jobId,
        entryAt: visit.entryAt,
        exitAt: visit.exitAt,
        point:
          visit.latitude === null || visit.longitude === null
            ? null
            : { latitude: visit.latitude, longitude: visit.longitude },
      })),
      officePoint: currentOffice,
      officeRadiusMeters: offices[0].diameter / 2,
      now,
    }).filter((draft) => draft.departedAt >= legsFrom)
    if (drafts.length === 0) continue

    await db.transaction(async (tx) => {
      for (const draft of drafts) {
        const inserted = (
          await tx
            .insert(gpsTravelLeg)
            .values({
              deviceId: device.id,
              originKind: draft.originKind,
              originCrossingId: draft.originCrossingId,
              originVisitId: draft.originVisitId,
              destinationKind: draft.destinationKind,
              destinationCrossingId: draft.destinationCrossingId,
              destinationVisitId: draft.destinationVisitId,
              departedAt: draft.departedAt,
              arrivedAt: draft.arrivedAt,
              workDate: companyLocalDate(draft.departedAt, timezone),
              timezone,
              fromLatitude: draft.fromPoint?.latitude ?? null,
              fromLongitude: draft.fromPoint?.longitude ?? null,
              toLatitude: draft.toPoint?.latitude ?? null,
              toLongitude: draft.toPoint?.longitude ?? null,
              straightLineMeters: draft.straightLineMeters,
              officeDistanceJobId: draft.officeDistanceJobId,
            })
            // The origin's unique index: a leg already recorded by an earlier run stays as it was.
            .onConflictDoNothing()
            .returning({ id: gpsTravelLeg.id })
        ).at(0)
        if (!inserted) continue
        await tx.insert(gpsTravelLegCrewVisit).values(
          draft.crewVisitIds.map((visitId) => ({
            legId: inserted.id,
            visitId,
          })),
        )
        summary.legsRecorded++
      }
    })
  }
  summary.routesFilled = await fillTravelRoutes(now, legsFrom)
  return summary
}

/**
 * Asks the routing providers (our OSRM server, then Geoapify) for the road distance and drive time
 * of recent legs that have none, and saves which provider answered. A leg between the same two
 * places as an earlier routed leg reuses that route without a request. Requests run outside any
 * transaction; each answer is saved on its own, so a slow provider never holds database locks.
 * Without any provider nothing is asked and payroll plans the legs from the straight line and the
 * city and highway speeds. Returns how many legs received a route.
 */
async function fillTravelRoutes(now: Date, legsFrom: Date) {
  const providers = travelRouteProviders()
  const pending = await db
    .select({
      id: gpsTravelLeg.id,
      fromLatitude: gpsTravelLeg.fromLatitude,
      fromLongitude: gpsTravelLeg.fromLongitude,
      toLatitude: gpsTravelLeg.toLatitude,
      toLongitude: gpsTravelLeg.toLongitude,
    })
    .from(gpsTravelLeg)
    .where(
      and(
        isNull(gpsTravelLeg.routeMeters),
        gte(gpsTravelLeg.createdAt, legsFrom),
        isNotNull(gpsTravelLeg.fromLatitude),
        isNotNull(gpsTravelLeg.toLatitude),
        or(
          isNull(gpsTravelLeg.routeCheckedAt),
          lt(
            gpsTravelLeg.routeCheckedAt,
            new Date(now.getTime() - ROUTE_RETRY_MS),
          ),
        ),
      ),
    )
    .orderBy(asc(gpsTravelLeg.createdAt))
    .limit(ROUTES_PER_RUN)

  let filled = 0
  for (const leg of pending) {
    if (
      leg.fromLatitude === null ||
      leg.fromLongitude === null ||
      leg.toLatitude === null ||
      leg.toLongitude === null
    )
      continue
    const from = { latitude: leg.fromLatitude, longitude: leg.fromLongitude }
    const to = { latitude: leg.toLatitude, longitude: leg.toLongitude }
    let answer = await reusableRoute(from, to)
    if (!answer && providers.length > 0) {
      answer = await requestTravelRoute(providers, from, to)
      await db
        .update(gpsTravelLeg)
        .set({ routeCheckedAt: now })
        .where(eq(gpsTravelLeg.id, leg.id))
    }
    if (!answer) continue
    await db
      .update(gpsTravelLeg)
      .set({
        routeMeters: answer.route.meters,
        routeSeconds: answer.route.seconds,
        routeProvider: answer.provider,
        routeCheckedAt: now,
      })
      .where(and(eq(gpsTravelLeg.id, leg.id), isNull(gpsTravelLeg.routeMeters)))
    filled++
  }
  return filled
}

/** The route of an earlier leg between the same two places, with its provider, if one is known. */
async function reusableRoute(
  from: TravelPoint,
  to: TravelPoint,
): Promise<{ provider: TravelRouteProvider; route: TravelRoute } | null> {
  const near = (
    column:
      | typeof gpsTravelLeg.fromLatitude
      | typeof gpsTravelLeg.fromLongitude
      | typeof gpsTravelLeg.toLatitude
      | typeof gpsTravelLeg.toLongitude,
    value: number,
  ) =>
    and(
      gte(column, value - ROUTE_REUSE_DEGREES),
      lte(column, value + ROUTE_REUSE_DEGREES),
    )
  const row = (
    await db
      .select({
        meters: gpsTravelLeg.routeMeters,
        seconds: gpsTravelLeg.routeSeconds,
        provider: gpsTravelLeg.routeProvider,
      })
      .from(gpsTravelLeg)
      .where(
        and(
          isNotNull(gpsTravelLeg.routeMeters),
          near(gpsTravelLeg.fromLatitude, from.latitude),
          near(gpsTravelLeg.fromLongitude, from.longitude),
          near(gpsTravelLeg.toLatitude, to.latitude),
          near(gpsTravelLeg.toLongitude, to.longitude),
        ),
      )
      .orderBy(desc(gpsTravelLeg.createdAt))
      .limit(1)
  ).at(0)
  return row?.meters && row.seconds && row.provider
    ? {
        provider: row.provider,
        route: { meters: row.meters, seconds: row.seconds },
      }
    : null
}

/** Meters of HR's office distance in force for a month, per job; a cleared override reads as null. */
async function readOfficeDistances(
  tx: PayrollTransaction,
  jobIds: readonly string[],
  month: string,
) {
  const result = new Map<string, number | null>()
  if (jobIds.length === 0) return result
  const rows = await tx
    .selectDistinctOn([jobTravelDistance.jobId], {
      jobId: jobTravelDistance.jobId,
      distanceMeters: jobTravelDistance.distanceMeters,
    })
    .from(jobTravelDistance)
    .where(
      and(
        inArray(jobTravelDistance.jobId, [...jobIds]),
        lte(jobTravelDistance.effectiveMonth, month),
      ),
    )
    .orderBy(
      jobTravelDistance.jobId,
      desc(jobTravelDistance.effectiveMonth),
      desc(jobTravelDistance.id),
    )
  for (const row of rows) result.set(row.jobId, row.distanceMeters)
  return result
}

/**
 * Travel legs in a date range earned by the given employees: every leg whose crew visits include
 * a `recorded` crew row of theirs, read at calculation time so HR crew corrections apply. Each
 * person appears once per leg with the revisions of their rows, and with HR's office distance in
 * force for `month`. Caller owns authorization and the transaction.
 */
export async function readGpsTravelLegsForPayrollBatch(
  tx: PayrollTransaction,
  employeeIds: readonly string[],
  startDate: string,
  endDate: string,
  month: string,
): Promise<Map<string, GpsTravelLegPayrollInput[]>> {
  const result = new Map<string, GpsTravelLegPayrollInput[]>()
  const uniqueIds = [...new Set(employeeIds.filter(Boolean))]
  if (uniqueIds.length === 0) return result
  const originVisit = alias(gpsJobVisit, 'origin_visit')
  const originJob = alias(job, 'origin_job')
  const destinationVisit = alias(gpsJobVisit, 'destination_visit')
  const destinationJob = alias(job, 'destination_job')
  const rows = await tx
    .select({
      employeeId: gpsJobVisitCrew.employeeId,
      visitId: gpsJobVisitCrew.visitId,
      revision: gpsJobVisitCrew.revision,
      legId: gpsTravelLeg.id,
      workDate: gpsTravelLeg.workDate,
      timezone: gpsTravelLeg.timezone,
      originKind: gpsTravelLeg.originKind,
      destinationKind: gpsTravelLeg.destinationKind,
      departedAt: gpsTravelLeg.departedAt,
      arrivedAt: gpsTravelLeg.arrivedAt,
      straightLineMeters: gpsTravelLeg.straightLineMeters,
      officeDistanceJobId: gpsTravelLeg.officeDistanceJobId,
      fromLatitude: gpsTravelLeg.fromLatitude,
      fromLongitude: gpsTravelLeg.fromLongitude,
      toLatitude: gpsTravelLeg.toLatitude,
      toLongitude: gpsTravelLeg.toLongitude,
      routeMeters: gpsTravelLeg.routeMeters,
      routeSeconds: gpsTravelLeg.routeSeconds,
      routeProvider: gpsTravelLeg.routeProvider,
      fromJobTitle: originJob.title,
      toJobTitle: destinationJob.title,
    })
    .from(gpsTravelLeg)
    .innerJoin(
      gpsTravelLegCrewVisit,
      eq(gpsTravelLegCrewVisit.legId, gpsTravelLeg.id),
    )
    .innerJoin(
      gpsJobVisitCrew,
      and(
        eq(gpsJobVisitCrew.visitId, gpsTravelLegCrewVisit.visitId),
        eq(gpsJobVisitCrew.outcome, 'recorded'),
        inArray(gpsJobVisitCrew.employeeId, uniqueIds),
      ),
    )
    .leftJoin(originVisit, eq(originVisit.id, gpsTravelLeg.originVisitId))
    .leftJoin(originJob, eq(originJob.id, originVisit.jobId))
    .leftJoin(
      destinationVisit,
      eq(destinationVisit.id, gpsTravelLeg.destinationVisitId),
    )
    .leftJoin(destinationJob, eq(destinationJob.id, destinationVisit.jobId))
    .where(
      and(
        gte(gpsTravelLeg.workDate, startDate),
        lte(gpsTravelLeg.workDate, endDate),
      ),
    )
    .orderBy(
      asc(gpsTravelLeg.departedAt),
      asc(gpsTravelLeg.id),
      asc(gpsJobVisitCrew.visitId),
    )

  const distances = await readOfficeDistances(
    tx,
    [
      ...new Set(
        rows.flatMap((row) =>
          row.officeDistanceJobId ? [row.officeDistanceJobId] : [],
        ),
      ),
    ],
    month,
  )
  const byPersonLeg = new Map<string, GpsTravelLegPayrollInput>()
  for (const row of rows) {
    const key = `${row.employeeId}:${row.legId}`
    const existing = byPersonLeg.get(key)
    if (existing) {
      existing.crewVisits = [
        ...existing.crewVisits,
        { visitId: row.visitId, revision: row.revision },
      ]
      continue
    }
    const input: GpsTravelLegPayrollInput = {
      legId: row.legId,
      workDate: row.workDate,
      timezone: row.timezone,
      originKind: row.originKind,
      destinationKind: row.destinationKind,
      fromJobTitle: row.fromJobTitle,
      toJobTitle: row.toJobTitle,
      departedAt: row.departedAt,
      arrivedAt: row.arrivedAt,
      straightLineMeters: row.straightLineMeters,
      from:
        row.fromLatitude === null || row.fromLongitude === null
          ? null
          : { latitude: row.fromLatitude, longitude: row.fromLongitude },
      to:
        row.toLatitude === null || row.toLongitude === null
          ? null
          : { latitude: row.toLatitude, longitude: row.toLongitude },
      route:
        row.routeMeters === null ||
        row.routeSeconds === null ||
        row.routeProvider === null
          ? null
          : {
              meters: row.routeMeters,
              seconds: row.routeSeconds,
              provider: row.routeProvider,
            },
      officeDistanceJobId: row.officeDistanceJobId,
      overrideMeters: row.officeDistanceJobId
        ? (distances.get(row.officeDistanceJobId) ?? null)
        : null,
      crewVisits: [{ visitId: row.visitId, revision: row.revision }],
    }
    byPersonLeg.set(key, input)
    const bucket = result.get(row.employeeId) ?? []
    bucket.push(input)
    result.set(row.employeeId, bucket)
  }
  return result
}
