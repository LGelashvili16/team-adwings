import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  count,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from 'drizzle-orm'
import { db } from '#/db'
import {
  gpsDevice,
  gpsDeviceDiagnostic,
  gpsDeviceEvent,
  gpsPosition,
} from '#/db/schema/gps/gps.schema'
import { gpsJobPresence } from '#/db/schema/gps/gps-geofence.schema'
import { job } from '#/db/schema/jobs/job.schema'
import { jobEmployee } from '#/db/schema/jobs/job-employee.schema'
import { assertPermissions } from '#/lib/authorization/access'
import { gpsMapLimit, gpsTimeZone } from '../gps.schemas'
import { gpsBatteryListLimit, gpsFleetBatteryPermissions } from '../gps.rules'
import type {
  gpsHistoryInput,
  gpsMapSchema,
  gpsRemoveSchema,
  gpsSaveSchema,
} from '../gps.schemas'
import type { Actor } from '#/lib/authorization/actor'
import type { JobStatus } from '#/features/jobs/jobs.types'
import type { SQL } from 'drizzle-orm'
import type { z } from 'zod'

const positionOrder = [
  sql`${gpsPosition.fixAt} desc nulls last`,
  sql`${gpsPosition.receivedAt} desc nulls last`,
  sql`${gpsPosition.id} desc nulls last`,
]

/**
 * Most fixes one history response may carry after thinning. Seven days of 30-second reports
 * while driving stay below it; parked hours collapse to a few points each.
 */
const trackLimit = 8_000
/** Below this reported speed a fix counts as standing still for thinning purposes. */
const thinningSpeedKmh = 1

export function readGpsDiagnostics(actor: Actor, deviceId: string) {
  assertPermissions(actor, ['manage.access', 'gps.read'])
  return db
    .select({
      kind: gpsDeviceDiagnostic.kind,
      receivedAt: gpsDeviceDiagnostic.receivedAt,
      errorCode: gpsDeviceDiagnostic.errorCode,
    })
    .from(gpsDeviceDiagnostic)
    .where(eq(gpsDeviceDiagnostic.deviceId, deviceId))
}

export async function readGpsHistory(
  actor: Actor,
  input: z.output<typeof gpsHistoryInput>,
) {
  assertPermissions(actor, ['manage.access', 'gps.read'])
  const deviceFilter = eq(gpsPosition.deviceId, input.deviceId)
  // Compare against Tbilisi calendar midnights and keep the end bound exclusive.
  const filter = and(
    deviceFilter,
    sql`${gpsPosition.fixAt} >= timezone(${gpsTimeZone}, ${input.from}::date::timestamp)`,
    sql`${gpsPosition.fixAt} < timezone(${gpsTimeZone}, (${input.to}::date + 1)::timestamp)`,
  )
  const trackFields = {
    fixAt: gpsPosition.fixAt,
    valid: gpsPosition.valid,
    latitude: gpsPosition.latitude,
    longitude: gpsPosition.longitude,
  }
  return db.transaction(
    async (tx) => {
      const devices = await tx
        .select({
          name: gpsDevice.name,
          reportedId: gpsDevice.reportedId,
          phone: gpsDevice.phone,
          enabled: gpsDevice.enabled,
          removedAt: gpsDevice.removedAt,
          lastContactAt: gpsDevice.lastContactAt,
        })
        .from(gpsDevice)
        .where(eq(gpsDevice.id, input.deviceId))
      const device = devices.at(0)
      if (!device) return null

      const latest = await tx
        .select({
          ...trackFields,
          speedKmh: gpsPosition.speedKmh,
          satellites: gpsPosition.satellites,
          cellularSignal: gpsPosition.cellularSignal,
          odometerKm: gpsPosition.odometerKm,
        })
        .from(gpsPosition)
        .where(and(deviceFilter, gpsPosition.valid))
        .orderBy(...positionOrder)
        .limit(1)
      const batteryReports = await tx
        .select({
          percent: gpsPosition.batteryPercent,
          fixAt: gpsPosition.fixAt,
        })
        .from(gpsPosition)
        .where(and(deviceFilter, isNotNull(gpsPosition.batteryPercent)))
        .orderBy(...positionOrder)
        .limit(1)
      const [{ total, invalid }] = await tx
        .select({
          total: count(),
          invalid: count(sql`case when not ${gpsPosition.valid} then 1 end`),
        })
        .from(gpsPosition)
        .where(filter)

      // A parked tracker keeps reporting the same place every few seconds. Keep every fix while
      // the vehicle moves (and the fixes either side of it), validity changes, the period's
      // first and last fix, and one fix per 4-minute bucket while standing still. Buckets stay
      // below the 5-minute gap that splits a drawn route, so stops remain continuous.
      const chronological = sql`over (order by ${gpsPosition.fixAt}, ${gpsPosition.receivedAt}, ${gpsPosition.id})`
      const bucket = sql`date_bin('4 minutes', ${gpsPosition.fixAt}, timestamptz '2000-01-01 00:00:00+00')`
      const moving = (column: SQL) => sql`${column} >= ${thinningSpeedKmh}`
      const sampled = tx
        .select({
          ...trackFields,
          receivedAt: gpsPosition.receivedAt,
          id: gpsPosition.id,
          speedKmh: gpsPosition.speedKmh,
          keep: sql<boolean>`(
            lag(${gpsPosition.id}) ${chronological} is null
            or lead(${gpsPosition.id}) ${chronological} is null
            or ${moving(sql`${gpsPosition.speedKmh}`)}
            or ${moving(sql`lag(${gpsPosition.speedKmh}) ${chronological}`)}
            or ${moving(sql`lead(${gpsPosition.speedKmh}) ${chronological}`)}
            or lag(${gpsPosition.valid}) ${chronological} is distinct from ${gpsPosition.valid}
            or lag(${bucket}) ${chronological} is distinct from ${bucket}
          )`.as('keep'),
        })
        .from(gpsPosition)
        .where(filter)
        .as('sampled')
      // Read one extra row to learn whether the newest trackLimit fixes cover the whole period.
      const newestFirst = await tx
        .select({
          fixAt: sampled.fixAt,
          valid: sampled.valid,
          latitude: sampled.latitude,
          longitude: sampled.longitude,
          speedKmh: sampled.speedKmh,
        })
        .from(sampled)
        .where(sql`${sampled.keep}`)
        .orderBy(
          sql`${sampled.fixAt} desc`,
          sql`${sampled.receivedAt} desc`,
          sql`${sampled.id} desc`,
        )
        .limit(trackLimit + 1)
      const truncated = newestFirst.length > trackLimit
      return {
        device,
        latestFix: latest.at(0) ?? null,
        battery: batteryReports.at(0) ?? null,
        total,
        invalid,
        track: newestFirst.slice(0, trackLimit).reverse(),
        truncated,
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

function searchFilter(q: string) {
  if (!q) return undefined
  const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  return or(
    ilike(gpsDevice.name, pattern),
    ilike(gpsDevice.reportedId, pattern),
    ilike(gpsDevice.phone, pattern),
  )
}

function latestFix() {
  return db
    .select({
      latitude: gpsPosition.latitude,
      longitude: gpsPosition.longitude,
      fixAt: gpsPosition.fixAt,
      speedKmh: gpsPosition.speedKmh,
      satellites: gpsPosition.satellites,
    })
    .from(gpsPosition)
    .where(and(eq(gpsPosition.deviceId, gpsDevice.id), gpsPosition.valid))
    .orderBy(...positionOrder)
    .limit(1)
    .as('latest_fix')
}

function latestBattery() {
  return db
    .select({ percent: gpsPosition.batteryPercent })
    .from(gpsPosition)
    .where(
      and(
        eq(gpsPosition.deviceId, gpsDevice.id),
        isNotNull(gpsPosition.batteryPercent),
      ),
    )
    .orderBy(...positionOrder)
    .limit(1)
    .as('latest_battery')
}

/** Trackers with their latest valid fix, for map layers and the device directory. Bounded by gpsMapLimit. */
export async function readGpsMapDevices(
  actor: Actor,
  input: z.output<typeof gpsMapSchema>,
) {
  assertPermissions(actor, ['manage.access', 'gps.read'])
  const filter = and(
    isNull(gpsDevice.removedAt),
    input.includeDisabled
      ? undefined
      : and(
          eq(gpsDevice.enabled, true),
          exists(
            db
              .select({ id: gpsPosition.id })
              .from(gpsPosition)
              .where(
                and(eq(gpsPosition.deviceId, gpsDevice.id), gpsPosition.valid),
              ),
          ),
        ),
    searchFilter(input.q),
  )
  const latest = latestFix()
  const battery = latestBattery()
  const [devices, totals] = await Promise.all([
    db
      .select({
        id: gpsDevice.id,
        name: gpsDevice.name,
        reportedId: gpsDevice.reportedId,
        phone: gpsDevice.phone,
        enabled: gpsDevice.enabled,
        version: gpsDevice.version,
        lastContactAt: gpsDevice.lastContactAt,
        batteryPercent: battery.percent,
        position: {
          latitude: latest.latitude,
          longitude: latest.longitude,
          fixAt: latest.fixAt,
          speedKmh: latest.speedKmh,
          satellites: latest.satellites,
        },
      })
      .from(gpsDevice)
      .leftJoinLateral(latest, sql`true`)
      .leftJoinLateral(battery, sql`true`)
      .where(filter)
      .orderBy(
        sql`${gpsDevice.lastContactAt} desc nulls last`,
        asc(gpsDevice.id),
      )
      .limit(gpsMapLimit),
    db.select({ total: count() }).from(gpsDevice).where(filter),
  ])
  return { devices, total: totals[0].total }
}

/**
 * Enabled trackers with their most recent battery report, most depleted first, optionally narrowed
 * by `scope`. Charged trackers are included so the dashboard always shows the fleet's charge.
 * A later report without a battery reading does not hide an earlier one, because that reading
 * stays the best known charge level. Trackers that never reported a battery level are left out.
 * `total` counts every match beyond the list limit. Callers authorize before calling.
 */
async function queryDeviceBatteryLevels(scope?: SQL) {
  const battery = db
    .select({
      percent: gpsPosition.batteryPercent,
      reportedAt: gpsPosition.fixAt,
    })
    .from(gpsPosition)
    .where(
      and(
        eq(gpsPosition.deviceId, gpsDevice.id),
        isNotNull(gpsPosition.batteryPercent),
      ),
    )
    .orderBy(...positionOrder)
    .limit(1)
    .as('latest_battery')
  const rows = await db
    .select({
      id: gpsDevice.id,
      name: gpsDevice.name,
      reportedId: gpsDevice.reportedId,
      lastContactAt: gpsDevice.lastContactAt,
      batteryPercent: sql<number>`${battery.percent}`.mapWith(Number),
      batteryReportedAt: battery.reportedAt,
      // Window count keeps the list and its total consistent in a single read.
      total: sql<number>`count(*) over ()`.mapWith(Number),
    })
    .from(gpsDevice)
    .innerJoinLateral(battery, sql`true`)
    .where(and(eq(gpsDevice.enabled, true), scope))
    .orderBy(
      asc(battery.percent),
      sql`${gpsDevice.lastContactAt} desc nulls last`,
      asc(gpsDevice.id),
    )
    .limit(gpsBatteryListLimit)
  return { rows, total: rows.at(0)?.total ?? 0 }
}

/** Company-wide list for tracker dispatchers, with the reported identifier for disambiguation. */
export async function readGpsBatteryLevels(actor: Actor) {
  assertPermissions(actor, gpsFleetBatteryPermissions)
  const { rows, total } = await queryDeviceBatteryLevels()
  return {
    devices: rows.map((row) => ({
      id: row.id,
      name: row.name,
      reportedId: row.reportedId,
      lastContactAt: row.lastContactAt,
      batteryPercent: row.batteryPercent,
      batteryReportedAt: row.batteryReportedAt,
    })),
    total,
  }
}

// Jobs still in progress; completed and rejected jobs no longer need their tracker.
const openJobStatuses = [
  'pending',
  'en_route',
  'on_site',
] as const satisfies ReadonlyArray<JobStatus>

/**
 * Trackers the actor is expected to carry, at any charge level: those on open jobs where the actor is in the planned
 * crew or has claimed the job. Jobs have no scheduled day, so every open job counts. Scope comes only
 * from the session actor, so this needs no GPS grant, and it returns charge level and contact time
 * only: no location, history or reported identifier, keeping crew assignment separate from telemetry.
 */
export async function readOwnJobGpsBatteryLevels(actor: Actor) {
  const ownOpenJob = exists(
    db
      .select({ id: job.id })
      .from(job)
      .where(
        and(
          eq(job.gpsDeviceId, gpsDevice.id),
          inArray(job.status, openJobStatuses),
          or(
            eq(job.assigneeId, actor.id),
            exists(
              db
                .select({ jobId: jobEmployee.jobId })
                .from(jobEmployee)
                .where(
                  and(
                    eq(jobEmployee.jobId, job.id),
                    eq(jobEmployee.userId, actor.id),
                  ),
                ),
            ),
          ),
        ),
      ),
  )
  const { rows, total } = await queryDeviceBatteryLevels(ownOpenJob)
  return {
    devices: rows.map((row) => ({
      id: row.id,
      name: row.name,
      lastContactAt: row.lastContactAt,
      batteryPercent: row.batteryPercent,
      batteryReportedAt: row.batteryReportedAt,
    })),
    total,
  }
}

type GpsTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Adding a tracker whose identifier belongs to a deleted record brings that record back, because
 * the identifier is unique and payroll evidence still points at it. Returns false when the
 * identifier belongs to a tracker that is still registered.
 */
async function restoreRemovedDevice(
  tx: GpsTransaction,
  actor: Actor,
  fields: {
    name: string
    enabled: boolean
    reportedId: string
    phone: string | null
  },
) {
  const removed = (
    await tx
      .select({
        id: gpsDevice.id,
        name: gpsDevice.name,
        enabled: gpsDevice.enabled,
        reportedId: gpsDevice.reportedId,
        phone: gpsDevice.phone,
        removedAt: gpsDevice.removedAt,
        version: gpsDevice.version,
      })
      .from(gpsDevice)
      .where(
        and(
          sql`${gpsDevice.canonicalId} = ltrim(${fields.reportedId}, '0')`,
          isNotNull(gpsDevice.removedAt),
        ),
      )
      .for('update')
  ).at(0)
  if (!removed) return false
  const { id, version, ...before } = removed
  await tx
    .update(gpsDevice)
    .set({ ...fields, removedAt: null, version: version + 1 })
    .where(eq(gpsDevice.id, id))
  await tx.insert(gpsDeviceEvent).values({
    deviceId: id,
    actorId: actor.id,
    before: JSON.stringify(before),
    after: JSON.stringify({ ...fields, removedAt: null }),
  })
  return true
}

export async function saveGpsDevice(
  actor: Actor,
  input: z.output<typeof gpsSaveSchema>,
) {
  assertPermissions(actor, ['manage.access', 'gps.read', 'gps.manage'])
  return db.transaction(async (tx) => {
    const fields = {
      name: input.name,
      enabled: input.enabled,
      reportedId: input.reportedId,
      phone: input.phone || null,
    }
    if (input.id === null) {
      const created = (
        await tx
          .insert(gpsDevice)
          .values(fields)
          .onConflictDoNothing({ target: gpsDevice.canonicalId })
          .returning({ id: gpsDevice.id })
      ).at(0)
      if (!created) return restoreRemovedDevice(tx, actor, fields)
      await tx.insert(gpsDeviceEvent).values({
        deviceId: created.id,
        actorId: actor.id,
        after: JSON.stringify(fields),
      })
      return true
    }
    const current = (
      await tx
        .select({
          name: gpsDevice.name,
          enabled: gpsDevice.enabled,
          reportedId: gpsDevice.reportedId,
          phone: gpsDevice.phone,
        })
        .from(gpsDevice)
        .where(
          and(eq(gpsDevice.id, input.id), eq(gpsDevice.version, input.version)),
        )
        .for('update')
    ).at(0)
    // Identity is immutable. A replacement tracker must get a new record.
    if (!current || current.reportedId !== input.reportedId) return false
    await tx
      .update(gpsDevice)
      .set({
        name: fields.name,
        enabled: fields.enabled,
        phone: fields.phone,
        version: input.version + 1,
      })
      .where(eq(gpsDevice.id, input.id))
    await tx.insert(gpsDeviceEvent).values({
      deviceId: input.id,
      actorId: actor.id,
      before: JSON.stringify(current),
      after: JSON.stringify(fields),
    })
    return true
  })
}

export type GpsRemoveResult =
  | { ok: true }
  | { ok: false; reason: 'changed' | 'in_zone' }
  | { ok: false; reason: 'open_jobs'; openJobs: number }

/**
 * Deletes a tracker from the registry without erasing evidence. The row stays, switched off and
 * marked removed, so visits, travel legs and office crossings already used by payroll and
 * attendance keep their tracker, and the daily retention task still expires its route points.
 * Refused while an open job uses the tracker or a visit is running: switching it off then would
 * silently cut the crew's recorded time.
 */
export async function removeGpsDevice(
  actor: Actor,
  input: z.output<typeof gpsRemoveSchema>,
): Promise<GpsRemoveResult> {
  assertPermissions(actor, ['manage.access', 'gps.read', 'gps.manage'])
  return db.transaction(async (tx) => {
    // Job assignment takes a share lock on this row and rechecks `enabled`, so no job can pick
    // the tracker up between the checks below and the update.
    const current = (
      await tx
        .select({
          name: gpsDevice.name,
          enabled: gpsDevice.enabled,
          reportedId: gpsDevice.reportedId,
          phone: gpsDevice.phone,
          removedAt: gpsDevice.removedAt,
        })
        .from(gpsDevice)
        .where(
          and(
            eq(gpsDevice.id, input.id),
            eq(gpsDevice.version, input.version),
            isNull(gpsDevice.removedAt),
          ),
        )
        .for('update')
    ).at(0)
    if (!current) return { ok: false, reason: 'changed' }
    const [{ openJobs }] = await tx
      .select({ openJobs: count() })
      .from(job)
      .where(
        and(
          eq(job.gpsDeviceId, input.id),
          inArray(job.status, openJobStatuses),
        ),
      )
    if (openJobs > 0) return { ok: false, reason: 'open_jobs', openJobs }
    // A finished job's visit keeps running until the tracker leaves its zone.
    const activeVisit = await tx
      .select({ jobId: gpsJobPresence.jobId })
      .from(gpsJobPresence)
      .where(
        and(
          eq(gpsJobPresence.deviceId, input.id),
          isNotNull(gpsJobPresence.activeVisitId),
        ),
      )
      .limit(1)
    if (activeVisit.length > 0) return { ok: false, reason: 'in_zone' }
    const removal = { enabled: false, removedAt: new Date() }
    await tx
      .update(gpsDevice)
      .set({ ...removal, version: input.version + 1 })
      .where(eq(gpsDevice.id, input.id))
    await tx.insert(gpsDeviceEvent).values({
      deviceId: input.id,
      actorId: actor.id,
      before: JSON.stringify(current),
      after: JSON.stringify({ ...current, ...removal }),
    })
    return { ok: true }
  })
}
