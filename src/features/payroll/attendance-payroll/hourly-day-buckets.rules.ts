import { splitIntervalByLocalBands } from './hourly-bands.rules'
import { subtractIntervals } from './intervals.rules'
import {
  attendanceNeedsCheck,
  isIncompleteSession,
  isUncountedForgottenSession,
} from './month-context.rules'
import type { HourlyBandName } from '../rates/payroll-rates.rules'
import type { AttendanceSessionInput } from './evaluation.types'
import type { UtcInterval } from './intervals.rules'
import type { MonthContext } from './month-context.rules'

/** One local work date's clock-in hourly time, split into bands. */
export type HourlyDayBucket = {
  slices: { band: HourlyBandName; seconds: number; sessionId: string }[]
  incompleteSessionIds: string[]
  /** Sessions attendance marks as needs check and nobody has decided yet. */
  needsCheckSessionIds: string[]
  /** Forgotten after-hours sessions that count 0 hours until HR unblocks clock-in. */
  uncountedSessionIds: string[]
  allSessionIds: Set<string>
  /** Clock-in seconds removed because an approved GPS visit pays that time instead. */
  carvedGpsSeconds: number
}

/**
 * Groups clock-in sessions into per-date band slices, subtracting the intervals of approved GPS
 * visits so the same seconds are never paid twice.
 */
export function collectHourlyDayBuckets(
  ctx: MonthContext,
  sessions: readonly AttendanceSessionInput[],
  exclusions: readonly UtcInterval[],
): Map<string, HourlyDayBucket> {
  const buckets = new Map<string, HourlyDayBucket>()
  const ensureBucket = (date: string) => {
    let bucket = buckets.get(date)
    if (!bucket) {
      bucket = {
        slices: [],
        incompleteSessionIds: [],
        needsCheckSessionIds: [],
        uncountedSessionIds: [],
        allSessionIds: new Set(),
        carvedGpsSeconds: 0,
      }
      buckets.set(date, bucket)
    }
    return bucket
  }
  const split = (startMs: number, endMs: number) =>
    splitIntervalByLocalBands(
      startMs,
      endMs,
      ctx.monthStartMs,
      ctx.nextMonthStartMs,
      ctx.input.timezone,
      ctx.rates.bands,
    )

  for (const session of sessions) {
    const isIncomplete = isIncompleteSession(session)
    if (
      attendanceNeedsCheck(session) &&
      session.workDate >= ctx.start &&
      session.workDate <= ctx.end
    ) {
      const bucket = ensureBucket(session.workDate)
      if (!bucket.needsCheckSessionIds.includes(session.id))
        bucket.needsCheckSessionIds.push(session.id)
      bucket.allSessionIds.add(session.id)
    }
    if (
      isIncomplete &&
      session.workDate >= ctx.start &&
      session.workDate <= ctx.end
    ) {
      const bucket = ensureBucket(session.workDate)
      if (!bucket.incompleteSessionIds.includes(session.id)) {
        bucket.incompleteSessionIds.push(session.id)
      }
      if (
        isUncountedForgottenSession(session) &&
        !bucket.uncountedSessionIds.includes(session.id)
      )
        bucket.uncountedSessionIds.push(session.id)
      bucket.allSessionIds.add(session.id)
    }
    if (session.endedAt === null) continue
    const startMs = session.startedAt.getTime()
    const endMs = session.endedAt.getTime()
    const rawSlices = split(startMs, endMs)
    const slices =
      exclusions.length > 0
        ? subtractIntervals(startMs, endMs, exclusions).remaining.flatMap(
            (interval) => split(interval.startMs, interval.endMs),
          )
        : rawSlices

    if (exclusions.length > 0) {
      const rawByDate = new Map<string, number>()
      const keptByDate = new Map<string, number>()
      for (const s of rawSlices) {
        rawByDate.set(s.date, (rawByDate.get(s.date) ?? 0) + s.seconds)
      }
      for (const s of slices) {
        keptByDate.set(s.date, (keptByDate.get(s.date) ?? 0) + s.seconds)
      }
      for (const [date, rawSeconds] of rawByDate) {
        const carved = Math.max(0, rawSeconds - (keptByDate.get(date) ?? 0))
        if (carved > 0) {
          const bucket = ensureBucket(date)
          bucket.carvedGpsSeconds += carved
          bucket.allSessionIds.add(session.id)
        }
      }
    }

    for (const slice of slices) {
      const bucket = ensureBucket(slice.date)
      bucket.slices.push({
        band: slice.band,
        seconds: slice.seconds,
        sessionId: session.id,
      })
      if (isIncomplete && !bucket.incompleteSessionIds.includes(session.id)) {
        bucket.incompleteSessionIds.push(session.id)
      }
      bucket.allSessionIds.add(session.id)
    }
  }
  return buckets
}
