import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  sql,
} from 'drizzle-orm'
import { db } from '#/db'
import {
  employee,
  gpsDevice,
  gpsJobPresence,
  gpsJobVisit,
  gpsJobVisitCrew,
  gpsPosition,
  job,
  jobEmployee,
  jobGeofenceSetting,
  user,
} from '#/db/schema'
import { defaultJobGeofenceDiameter } from '#/features/jobs/jobs.schemas'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import { companyLocalDate } from '#/features/scheduling/scheduling.rules'
import {
  signalRealtime,
  signalRealtimeBatch,
} from '#/lib/realtime/postgres-events.server'
import {
  GPS_SILENT_TRACKER_CLOSE_SECONDS,
  evaluatePresenceFix,
  isGpsTrackerSilent,
  silentVisitExitAt,
} from '../gps-geofence.rules'
import type { EmployeeGpsZoneVisit } from '../gps-visit.types'
import type { GpsJobVisitPayrollInput } from '#/features/payroll/attendance-payroll/evaluation.types'
import type { PayrollTransaction } from '#/features/payroll/server/payroll-settings.repository.server'

type GpsPresenceTx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type GpsReadTx = Pick<GpsPresenceTx, 'select'>

export type ProcessGpsPresenceResult = {
  devicesProcessed: number
  fixesEvaluated: number
  visitsOpened: number
  visitsCompleted: number
  /** Open visits closed because their tracker sent nothing for too long. */
  visitsClosedSilent: number
}

async function readCurrentGeofenceSetting(tx: GpsPresenceTx) {
  const row = (
    await tx
      .select({
        version: jobGeofenceSetting.version,
        diameter: jobGeofenceSetting.diameter,
      })
      .from(jobGeofenceSetting)
      .orderBy(desc(jobGeofenceSetting.version))
      .limit(1)
  ).at(0)
  return row ?? { version: 0, diameter: defaultJobGeofenceDiameter }
}

/**
 * Opens a confirmed visit and snapshots the job's crew at entry. The GPS counter is independent
 * of clock-in attendance: it never creates or closes attendance sessions, so a crew member's
 * GPS time and their clock-in time are recorded side by side for review.
 */
async function handleVisitEntry(
  tx: GpsPresenceTx,
  params: {
    deviceId: string
    jobId: string
    entryAt: Date
    entryFixId: string
    geofenceVersion: number
    geofenceDiameter: number
    timezone: string
    overlappingOtherJob: boolean
    now: Date
  },
) {
  const workDate = companyLocalDate(params.entryAt, params.timezone)
  const inserted = (
    await tx
      .insert(gpsJobVisit)
      .values({
        jobId: params.jobId,
        deviceId: params.deviceId,
        workDate,
        timezone: params.timezone,
        geofenceVersion: params.geofenceVersion,
        geofenceDiameter: params.geofenceDiameter,
        entryFixId: params.entryFixId,
        confirmedEntryAt: params.entryAt,
        onSiteSeconds: 0,
        status: params.overlappingOtherJob ? 'uncertain' : 'open',
        note: params.overlappingOtherJob
          ? 'ტრეკერი ერთდროულად რამდენიმე აქტიური სამუშაოს გეოზონაში დაფიქსირდა - საჭიროა HR/ადმინისტრატორის გადამოწმება.'
          : '',
        processedAt: params.now,
      })
      .onConflictDoNothing({
        target: [
          gpsJobVisit.deviceId,
          gpsJobVisit.jobId,
          gpsJobVisit.entryFixId,
        ],
      })
      .returning()
  ).at(0)

  if (!inserted) {
    const existing = (
      await tx
        .select()
        .from(gpsJobVisit)
        .where(
          and(
            eq(gpsJobVisit.deviceId, params.deviceId),
            eq(gpsJobVisit.jobId, params.jobId),
            eq(gpsJobVisit.entryFixId, params.entryFixId),
          ),
        )
        .limit(1)
    ).at(0)
    return { visit: existing ?? null, created: false }
  }

  const crewRows = await tx
    .select({
      employeeId: employee.id,
      userId: employee.userId,
      employeeStatus: employee.status,
      accessState: user.accessState,
    })
    .from(jobEmployee)
    .innerJoin(user, eq(user.id, jobEmployee.userId))
    .innerJoin(employee, eq(employee.userId, jobEmployee.userId))
    .where(eq(jobEmployee.jobId, params.jobId))
    .orderBy(asc(employee.id))

  if (crewRows.length > 0) {
    await tx
      .insert(gpsJobVisitCrew)
      .values(
        crewRows.map((member) => ({
          visitId: inserted.id,
          employeeId: member.employeeId,
          userId: member.userId,
          outcome:
            member.employeeStatus === 'active' &&
            member.accessState === 'active'
              ? ('recorded' as const)
              : ('ineligible' as const),
          onSiteSeconds: 0,
        })),
      )
      .onConflictDoNothing()
  }

  return { visit: inserted, created: true }
}

/** Closes a visit at its confirmed exit and stores the on-site seconds for every crew member. */
async function handleVisitExit(
  tx: GpsPresenceTx,
  params: {
    visitId: string
    exitAt: Date
    exitFixId: string
    now: Date
  },
) {
  const visit = (
    await tx
      .select()
      .from(gpsJobVisit)
      .where(eq(gpsJobVisit.id, params.visitId))
      .for('update')
  ).at(0)
  if (!visit || visit.confirmedExitAt) return false

  const onSiteSeconds = Math.max(
    0,
    Math.round(
      (params.exitAt.getTime() - visit.confirmedEntryAt.getTime()) / 1000,
    ),
  )

  await tx
    .update(gpsJobVisit)
    .set({
      exitFixId: params.exitFixId,
      confirmedExitAt: params.exitAt,
      onSiteSeconds,
      status: visit.status === 'uncertain' ? 'uncertain' : 'completed',
      processedAt: params.now,
    })
    .where(eq(gpsJobVisit.id, visit.id))

  await tx
    .update(gpsJobVisitCrew)
    .set({ onSiteSeconds })
    .where(eq(gpsJobVisitCrew.visitId, visit.id))

  return true
}

const silentVisitNote = `ტრეკერიდან ${GPS_SILENT_TRACKER_CLOSE_SECONDS / 3600} საათზე მეტხანს სიგნალი არ მოსულა (შესაძლოა ბატარეა დაჯდა ან ტრეკერი გამოირთო). ვიზიტი დაიხურა ბოლო ცნობილი დროით - საჭიროა HR/ადმინისტრატორის გადამოწმება.`

/**
 * Fallback for a dead or switched-off tracker: once it has sent nothing for the silence limit,
 * its open visits end at the last moment the crew was known to be in the zone and are marked
 * uncertain, so payroll holds them for review instead of counting the dead time. If the tracker
 * returns while still inside an active job's zone, a new visit opens from its next fixes.
 */
async function closeSilentTrackerVisits(
  tx: GpsPresenceTx,
  params: {
    deviceId: string
    presenceRows: ReadonlyArray<typeof gpsJobPresence.$inferSelect>
    now: Date
  },
) {
  const open = params.presenceRows.filter((row) => row.activeVisitId)
  const closed: Array<string> = []
  if (open.length === 0) return closed
  const lastContactAt =
    (
      await tx
        .select({ lastContactAt: gpsDevice.lastContactAt })
        .from(gpsDevice)
        .where(eq(gpsDevice.id, params.deviceId))
    ).at(0)?.lastContactAt ?? null
  // Heartbeats update the contact time; a fix alone also proves the tracker was alive.
  const heardMs = Math.max(
    ...[lastContactAt, ...open.map((row) => row.lastFixAt)].flatMap((at) =>
      at ? [at.getTime()] : [],
    ),
  )
  const lastHeardAt = Number.isFinite(heardMs) ? new Date(heardMs) : null
  if (!isGpsTrackerSilent(lastHeardAt, params.now)) return closed

  for (const row of open) {
    if (!row.activeVisitId) continue
    const visit = (
      await tx
        .select()
        .from(gpsJobVisit)
        .where(eq(gpsJobVisit.id, row.activeVisitId))
        .for('update')
    ).at(0)
    if (visit && !visit.confirmedExitAt) {
      const exitAt = silentVisitExitAt({
        state: row.state,
        candidateSince: row.candidateSince,
        lastInsideFixAt: row.lastInsideFixAt,
        lastContactAt,
        confirmedEntryAt: visit.confirmedEntryAt,
        now: params.now,
      })
      const onSiteSeconds = Math.round(
        (exitAt.getTime() - visit.confirmedEntryAt.getTime()) / 1000,
      )
      await tx
        .update(gpsJobVisit)
        .set({
          confirmedExitAt: exitAt,
          onSiteSeconds,
          status: 'uncertain',
          note: visit.note
            ? `${visit.note}\n${silentVisitNote}`
            : silentVisitNote,
          processedAt: params.now,
        })
        .where(eq(gpsJobVisit.id, visit.id))
      await tx
        .update(gpsJobVisitCrew)
        .set({ onSiteSeconds })
        .where(eq(gpsJobVisitCrew.visitId, visit.id))
      closed.push(visit.id)
    }
    await tx
      .update(gpsJobPresence)
      .set({
        state: 'outside',
        activeVisitId: null,
        candidateSince: null,
        candidateFixId: null,
        updatedAt: params.now,
      })
      .where(
        and(
          eq(gpsJobPresence.deviceId, row.deviceId),
          eq(gpsJobPresence.jobId, row.jobId),
        ),
      )
  }
  return closed
}

/**
 * Evaluates persisted, authenticated GPS fixes against active mapped jobs with assigned trackers,
 * and against any job whose visit is still open, then closes visits of silent trackers.
 * Runs outside the TCP receiver's acknowledgment path and is completely retry-safe.
 */
export async function processGpsGeofencePresence(options?: {
  now?: Date
  deviceId?: string
}): Promise<ProcessGpsPresenceResult> {
  const now = options?.now ?? new Date()
  const activeJobs = await db
    .select({
      jobId: job.id,
      deviceId: job.gpsDeviceId,
      latitude: job.latitude,
      longitude: job.longitude,
    })
    .from(job)
    .innerJoin(gpsDevice, eq(gpsDevice.id, job.gpsDeviceId))
    .where(
      and(
        inArray(job.status, ['pending', 'en_route', 'on_site']),
        isNotNull(job.gpsDeviceId),
        isNotNull(job.latitude),
        isNotNull(job.longitude),
        eq(gpsDevice.enabled, true),
        options?.deviceId ? eq(job.gpsDeviceId, options.deviceId) : undefined,
      ),
    )

  // A visit already open keeps being evaluated after its job is completed or rejected, or its
  // tracker is unassigned or disabled, so crew time runs until they actually leave the zone
  // (or the tracker falls silent). The pair drops out once that visit closes.
  const openVisits = await db
    .select({
      jobId: gpsJobPresence.jobId,
      deviceId: gpsJobPresence.deviceId,
      latitude: job.latitude,
      longitude: job.longitude,
    })
    .from(gpsJobPresence)
    .innerJoin(job, eq(job.id, gpsJobPresence.jobId))
    .where(
      and(
        isNotNull(gpsJobPresence.activeVisitId),
        options?.deviceId
          ? eq(gpsJobPresence.deviceId, options.deviceId)
          : undefined,
      ),
    )

  const jobsByDevice = new Map<
    string,
    { jobId: string; latitude: number; longitude: number }[]
  >()
  for (const row of [...activeJobs, ...openVisits]) {
    if (!row.deviceId || row.latitude === null || row.longitude === null)
      continue
    const list = jobsByDevice.get(row.deviceId) ?? []
    if (list.some((entry) => entry.jobId === row.jobId)) continue
    list.push({
      jobId: row.jobId,
      latitude: row.latitude,
      longitude: row.longitude,
    })
    jobsByDevice.set(row.deviceId, list)
  }

  const summary: ProcessGpsPresenceResult = {
    devicesProcessed: 0,
    fixesEvaluated: 0,
    visitsOpened: 0,
    visitsCompleted: 0,
    visitsClosedSilent: 0,
  }

  for (const [deviceId, deviceJobs] of jobsByDevice) {
    await db.transaction(async (tx) => {
      // Visits opened or closed in this pass; their crew members get a personal live update.
      const transitionedVisitIds = new Set<string>()
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('gps-geofence-presence'), hashtext(${deviceId}))`,
      )
      summary.devicesProcessed++
      const setting = await readCurrentGeofenceSetting(tx)
      const workday = await getCompanyWorkday(now, tx)

      const existingRows = await tx
        .select()
        .from(gpsJobPresence)
        .where(
          and(
            eq(gpsJobPresence.deviceId, deviceId),
            inArray(
              gpsJobPresence.jobId,
              deviceJobs.map((j) => j.jobId),
            ),
          ),
        )
      const presenceByJob = new Map(existingRows.map((row) => [row.jobId, row]))

      // Find the earliest watermark across this device's active jobs (or last 24h for brand-new pairs).
      let earliestWatermark: Date | null = null
      for (const j of deviceJobs) {
        const row = presenceByJob.get(j.jobId)
        if (!row?.lastFixAt) {
          earliestWatermark = new Date(now.getTime() - 24 * 60 * 60 * 1000)
          break
        }
        if (!earliestWatermark || row.lastFixAt < earliestWatermark) {
          earliestWatermark = row.lastFixAt
        }
      }

      const fixes = await tx
        .select({
          id: gpsPosition.id,
          fixAt: gpsPosition.fixAt,
          valid: gpsPosition.valid,
          latitude: gpsPosition.latitude,
          longitude: gpsPosition.longitude,
        })
        .from(gpsPosition)
        .where(
          and(
            eq(gpsPosition.deviceId, deviceId),
            eq(gpsPosition.valid, true),
            earliestWatermark
              ? gt(gpsPosition.fixAt, earliestWatermark)
              : undefined,
          ),
        )
        .orderBy(
          asc(gpsPosition.fixAt),
          asc(gpsPosition.receivedAt),
          asc(gpsPosition.id),
        )
        .limit(2000)

      for (const fix of fixes) {
        summary.fixesEvaluated++
        for (const j of deviceJobs) {
          const prev = presenceByJob.get(j.jobId)
          const currentState = prev
            ? {
                state: prev.state,
                candidateSince: prev.candidateSince,
                candidateFixId: prev.candidateFixId,
                lastFixAt: prev.lastFixAt,
                lastInsideFixAt: prev.lastInsideFixAt,
              }
            : {
                state: 'outside' as const,
                candidateSince: null,
                candidateFixId: null,
                lastFixAt: null,
                lastInsideFixAt: null,
              }

          const step = evaluatePresenceFix(currentState, fix, {
            latitude: j.latitude,
            longitude: j.longitude,
            diameterMeters: setting.diameter,
          })

          let activeVisitId = prev?.activeVisitId ?? null

          if (
            step.action.kind === 'confirm_entry' ||
            step.action.kind === 'confirm_entry_then_pending_exit'
          ) {
            const otherOpenVisits = [...presenceByJob.entries()].filter(
              ([otherJobId, otherRow]) =>
                otherJobId !== j.jobId && otherRow.activeVisitId !== null,
            )
            const entryRes = await handleVisitEntry(tx, {
              deviceId,
              jobId: j.jobId,
              entryAt: step.action.entryAt,
              entryFixId: step.action.entryFixId,
              geofenceVersion: setting.version,
              geofenceDiameter: setting.diameter,
              timezone: workday.timezone,
              overlappingOtherJob: otherOpenVisits.length > 0,
              now,
            })
            activeVisitId = entryRes.visit?.id ?? activeVisitId
            if (entryRes.created && entryRes.visit) {
              summary.visitsOpened++
              transitionedVisitIds.add(entryRes.visit.id)
            }
          } else if (step.action.kind === 'confirm_exit' && activeVisitId) {
            const completed = await handleVisitExit(tx, {
              visitId: activeVisitId,
              exitAt: step.action.exitAt,
              exitFixId: step.action.exitFixId,
              now,
            })
            if (completed) {
              summary.visitsCompleted++
              transitionedVisitIds.add(activeVisitId)
            }
            activeVisitId = null
          }

          const updatedRow = {
            deviceId,
            jobId: j.jobId,
            state: step.next.state,
            activeVisitId,
            geofenceVersion: setting.version,
            geofenceDiameter: setting.diameter,
            candidateSince: step.next.candidateSince,
            candidateFixId: step.next.candidateFixId,
            lastFixAt: step.next.lastFixAt,
            lastFixId: fix.id,
            lastInsideFixAt: step.next.lastInsideFixAt,
          }

          await tx
            .insert(gpsJobPresence)
            .values(updatedRow)
            .onConflictDoUpdate({
              target: [gpsJobPresence.deviceId, gpsJobPresence.jobId],
              set: {
                state: updatedRow.state,
                activeVisitId: updatedRow.activeVisitId,
                geofenceVersion: updatedRow.geofenceVersion,
                geofenceDiameter: updatedRow.geofenceDiameter,
                candidateSince: updatedRow.candidateSince,
                candidateFixId: updatedRow.candidateFixId,
                lastFixAt: updatedRow.lastFixAt,
                lastFixId: updatedRow.lastFixId,
                lastInsideFixAt: updatedRow.lastInsideFixAt,
                updatedAt: now,
              },
            })

          presenceByJob.set(j.jobId, {
            ...updatedRow,
            createdAt: prev?.createdAt ?? now,
            updatedAt: now,
          })
        }
      }

      const silentClosures = await closeSilentTrackerVisits(tx, {
        deviceId,
        presenceRows: [...presenceByJob.values()],
        now,
      })
      summary.visitsClosedSilent += silentClosures.length
      for (const visitId of silentClosures) transitionedVisitIds.add(visitId)

      if (transitionedVisitIds.size > 0) {
        await signalRealtime(tx, { topic: 'jobs' })
        // The attendance directory shows who is inside a GPS zone right now. One unscoped
        // wake-up per device transition is enough: readers recheck their scope on refetch.
        await signalRealtime(tx, { topic: 'attendance' })
        const crewUserIds = await tx
          .selectDistinct({ userId: gpsJobVisitCrew.userId })
          .from(gpsJobVisitCrew)
          .where(
            and(
              inArray(gpsJobVisitCrew.visitId, [...transitionedVisitIds]),
              eq(gpsJobVisitCrew.outcome, 'recorded'),
            ),
          )
        await signalRealtimeBatch(
          tx,
          crewUserIds.map(({ userId }) => ({
            topic: 'gps-presence' as const,
            recipientId: userId,
          })),
        )
      }
    })
  }

  return summary
}

/** Counted GPS visits of the given employees whose work date falls in the range, oldest entry first. */
async function readRecordedVisitRows(
  tx: GpsReadTx,
  employeeIds: readonly string[],
  startDate: string,
  endDate: string,
) {
  const uniqueIds = [...new Set(employeeIds.filter(Boolean))]
  if (uniqueIds.length === 0) return []
  return tx
    .select({
      employeeId: gpsJobVisitCrew.employeeId,
      visitId: gpsJobVisit.id,
      jobId: gpsJobVisit.jobId,
      jobTitle: job.title,
      workDate: gpsJobVisit.workDate,
      timezone: gpsJobVisit.timezone,
      confirmedEntryAt: gpsJobVisit.confirmedEntryAt,
      confirmedExitAt: gpsJobVisit.confirmedExitAt,
      status: gpsJobVisit.status,
      note: gpsJobVisit.note,
      onSiteSeconds: gpsJobVisitCrew.onSiteSeconds,
    })
    .from(gpsJobVisitCrew)
    .innerJoin(gpsJobVisit, eq(gpsJobVisit.id, gpsJobVisitCrew.visitId))
    .innerJoin(job, eq(job.id, gpsJobVisit.jobId))
    .where(
      and(
        inArray(gpsJobVisitCrew.employeeId, uniqueIds),
        eq(gpsJobVisitCrew.outcome, 'recorded'),
        gte(gpsJobVisit.workDate, startDate),
        lte(gpsJobVisit.workDate, endDate),
      ),
    )
    .orderBy(asc(gpsJobVisit.confirmedEntryAt), asc(gpsJobVisit.id))
}

/** Reads GPS job zone visits for authorized employees in a date range. Caller owns authorization and transaction. */
export async function readEmployeeGpsZoneVisits(
  tx: GpsReadTx,
  employeeIds: readonly string[],
  startDate: string,
  endDate: string,
): Promise<Array<EmployeeGpsZoneVisit & { employeeId: string }>> {
  const rows = await readRecordedVisitRows(tx, employeeIds, startDate, endDate)
  return rows.map((row) => ({
    employeeId: row.employeeId,
    visitId: row.visitId,
    jobId: row.jobId,
    jobTitle: row.jobTitle,
    workDate: row.workDate,
    timezone: row.timezone,
    confirmedEntryAt: row.confirmedEntryAt.toISOString(),
    confirmedExitAt: row.confirmedExitAt?.toISOString() ?? null,
    onSiteSeconds: row.onSiteSeconds,
    visitStatus: row.status,
    note: row.note || null,
  }))
}

/** A counted GPS job zone the employee is inside right now. */
export type EmployeeGpsZonePresence = {
  jobId: string
  jobTitle: string
  /** UTC instant the tracker's entry into the zone was confirmed. */
  enteredAt: string
}

/**
 * Current GPS zone presence for the given employees: a crew member of a still-open, counted visit.
 * Presence is independent of clock-in, so field crews whose clock-in is limited to the office
 * network remain visible while on site. With overlapping open visits the earliest entry wins.
 * Caller owns authorization and transaction.
 */
export async function readEmployeesInGpsZone(
  tx: GpsReadTx,
  employeeIds: readonly string[],
): Promise<Map<string, EmployeeGpsZonePresence>> {
  const uniqueIds = [...new Set(employeeIds.filter(Boolean))]
  const result = new Map<string, EmployeeGpsZonePresence>()
  if (uniqueIds.length === 0) return result
  const rows = await tx
    .select({
      employeeId: gpsJobVisitCrew.employeeId,
      jobId: gpsJobVisit.jobId,
      jobTitle: job.title,
      confirmedEntryAt: gpsJobVisit.confirmedEntryAt,
    })
    .from(gpsJobVisitCrew)
    .innerJoin(gpsJobVisit, eq(gpsJobVisit.id, gpsJobVisitCrew.visitId))
    .innerJoin(job, eq(job.id, gpsJobVisit.jobId))
    .where(
      and(
        inArray(gpsJobVisitCrew.employeeId, uniqueIds),
        eq(gpsJobVisitCrew.outcome, 'recorded'),
        isNull(gpsJobVisit.confirmedExitAt),
      ),
    )
    .orderBy(asc(gpsJobVisit.confirmedEntryAt), asc(gpsJobVisit.id))
  for (const row of rows) {
    if (result.has(row.employeeId)) continue
    result.set(row.employeeId, {
      jobId: row.jobId,
      jobTitle: row.jobTitle,
      enteredAt: row.confirmedEntryAt.toISOString(),
    })
  }
  return result
}

/** Batched reader of GPS job visits across employees in a date range for the separate GPS payroll counter. */
export async function readGpsVisitsForPayrollBatch(
  tx: PayrollTransaction,
  employeeIds: string[],
  startDate: string,
  endDate: string,
): Promise<Map<string, GpsJobVisitPayrollInput[]>> {
  const result = new Map<string, GpsJobVisitPayrollInput[]>()
  const rows = await readRecordedVisitRows(tx, employeeIds, startDate, endDate)
  for (const row of rows) {
    const bucket = result.get(row.employeeId) ?? []
    bucket.push({
      visitId: row.visitId,
      jobId: row.jobId,
      jobTitle: row.jobTitle,
      workDate: row.workDate,
      timezone: row.timezone,
      confirmedEntryAt: row.confirmedEntryAt,
      confirmedExitAt: row.confirmedExitAt,
      onSiteSeconds: row.onSiteSeconds,
      status: row.status,
      note: row.note || null,
    })
    result.set(row.employeeId, bucket)
  }
  return result
}
