import '@tanstack/react-start/server-only'
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm'
import { db } from '#/db'
import {
  companyOffice,
  gpsDevice,
  gpsOfficeCrossing,
  gpsOfficePresence,
  gpsPosition,
} from '#/db/schema'
import { evaluatePresenceFix, isGpsTrackerSilent } from '../gps-geofence.rules'
import type { PresenceSnapshot } from '../gps-geofence.rules'
import { initialOfficePresence, officeCrossings } from '../gps-office.rules'

export type ProcessGpsOfficePresenceResult = {
  devicesProcessed: number
  fixesEvaluated: number
  exitsRecorded: number
  entriesRecorded: number
}

/** The later of two instants; null when neither is known. */
function latestOf(a: Date | null, b: Date | null) {
  if (!a) return b
  if (!b) return a
  return a > b ? a : b
}

/** First run or a tracker without office state: look back this far for fixes. */
const FIRST_RUN_LOOKBACK_MS = 24 * 60 * 60 * 1000
/** Fixes evaluated per tracker in one run; the next run continues from the last one. */
const FIXES_PER_RUN = 2000

/**
 * Records confirmed office exits and entries for every enabled tracker, with the same dwell rules
 * as job zones. Runs in the GPS presence task after the job zones, outside the receiver's
 * acknowledgment path, and is retry-safe: each tracker is evaluated under its own advisory lock
 * from its last evaluated fix, and a crossing is stored once per fix. Without an office it does
 * nothing. The crossings are evidence for ending an after-hours session when a job vehicle leaves
 * the office (task E); they never change attendance by themselves.
 */
export async function processGpsOfficePresence(options?: {
  now?: Date
  deviceId?: string
}): Promise<ProcessGpsOfficePresenceResult> {
  const now = options?.now ?? new Date()
  const summary: ProcessGpsOfficePresenceResult = {
    devicesProcessed: 0,
    fixesEvaluated: 0,
    exitsRecorded: 0,
    entriesRecorded: 0,
  }
  const office = (
    await db
      .select({
        version: companyOffice.version,
        latitude: companyOffice.latitude,
        longitude: companyOffice.longitude,
        diameter: companyOffice.diameter,
      })
      .from(companyOffice)
      .orderBy(desc(companyOffice.version))
      .limit(1)
  ).at(0)
  if (!office) return summary
  const officeVersion = office.version
  const zone = {
    latitude: office.latitude,
    longitude: office.longitude,
    diameterMeters: office.diameter,
  }

  const devices = await db
    .select({ id: gpsDevice.id, lastContactAt: gpsDevice.lastContactAt })
    .from(gpsDevice)
    .where(
      and(
        eq(gpsDevice.enabled, true),
        options?.deviceId ? eq(gpsDevice.id, options.deviceId) : undefined,
      ),
    )

  for (const { id: deviceId, lastContactAt } of devices) {
    await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('gps-office-presence'), hashtext(${deviceId}))`,
      )
      summary.devicesProcessed++
      const previous = (
        await tx
          .select()
          .from(gpsOfficePresence)
          .where(eq(gpsOfficePresence.deviceId, deviceId))
      ).at(0)
      // A moved office starts over from the next fix: the stored state belonged to the old zone.
      let state: PresenceSnapshot | null =
        previous && previous.officeVersion === office.version
          ? {
              state: previous.state,
              candidateSince: previous.candidateSince,
              candidateFixId: previous.candidateFixId,
              lastFixAt: previous.lastFixAt,
              lastInsideFixAt: previous.lastInsideFixAt,
            }
          : null
      const watermark =
        previous?.lastFixAt ?? new Date(now.getTime() - FIRST_RUN_LOOKBACK_MS)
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
            gt(gpsPosition.fixAt, watermark),
          ),
        )
        .orderBy(
          asc(gpsPosition.fixAt),
          asc(gpsPosition.receivedAt),
          asc(gpsPosition.id),
        )
        .limit(FIXES_PER_RUN)

      async function storeCrossing(crossing: {
        kind: 'exit' | 'entry'
        at: Date
        fixId: string
        silent?: boolean
      }) {
        const stored = await tx
          .insert(gpsOfficeCrossing)
          .values({
            deviceId,
            kind: crossing.kind,
            crossedAt: crossing.at,
            fixId: crossing.fixId,
            officeVersion,
            silent: crossing.silent ?? false,
          })
          .onConflictDoNothing({
            target: [
              gpsOfficeCrossing.deviceId,
              gpsOfficeCrossing.kind,
              gpsOfficeCrossing.fixId,
            ],
          })
          .returning({ id: gpsOfficeCrossing.id })
        if (stored.length === 0) return
        if (crossing.kind === 'exit') summary.exitsRecorded++
        else summary.entriesRecorded++
      }

      let lastFixId = previous?.lastFixId ?? null
      for (const fix of fixes) {
        summary.fixesEvaluated++
        lastFixId = fix.id
        if (!state) {
          state = initialOfficePresence(fix, zone)
          continue
        }
        const step = evaluatePresenceFix(state, fix, zone)
        state = step.next
        for (const crossing of officeCrossings(step.action))
          await storeCrossing(crossing)
      }
      if (!state) return

      // A tracker that left and then fell completely silent (a dead battery, switched off) can
      // never confirm its exit. After the same silence that closes a job zone visit, the exit is
      // recorded at its first outside fix and marked silent for reviewers.
      let silentExit = false
      if (
        state.state === 'pending_exit' &&
        state.candidateSince &&
        state.candidateFixId &&
        isGpsTrackerSilent(
          latestOf(lastContactAt, state.lastFixAt),
          now,
        )
      ) {
        await storeCrossing({
          kind: 'exit',
          at: state.candidateSince,
          fixId: state.candidateFixId,
          silent: true,
        })
        state = {
          ...state,
          state: 'outside',
          candidateSince: null,
          candidateFixId: null,
        }
        silentExit = true
      }
      if (fixes.length === 0 && !silentExit) return
      const row = {
        state: state.state,
        officeVersion: office.version,
        candidateSince: state.candidateSince,
        candidateFixId: state.candidateFixId,
        lastFixAt: state.lastFixAt,
        lastFixId,
        lastInsideFixAt: state.lastInsideFixAt,
        updatedAt: now,
      }
      await tx
        .insert(gpsOfficePresence)
        .values({ deviceId, ...row })
        .onConflictDoUpdate({ target: gpsOfficePresence.deviceId, set: row })
    })
  }
  return summary
}
