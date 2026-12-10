import type { SplitAttendanceSession } from '../attendance-payroll.types'
import type { MonthContext } from './month-context.rules'
import {
  addDays,
  getLocalParts,
  localDateTimeToUtcMs,
} from './local-time.rules'

/** A session longer than this is not split into parts; it already needs review as a whole. */
const MAX_PARTS = 7

/**
 * Closed sessions that cross local midnight. Payroll prices every calendar day on its own,
 * so such a session appears as a part on each day it touches; the review screen uses this to
 * show the whole session on every part. A session ending exactly at midnight stays on one day.
 */
export function findSplitSessions(ctx: MonthContext): SplitAttendanceSession[] {
  const timezone = ctx.input.timezone
  const result: SplitAttendanceSession[] = []
  for (const session of ctx.validSessions) {
    if (session.endedAt === null) continue
    const startMs = session.startedAt.getTime()
    const endMs = session.endedAt.getTime()
    if (endMs <= startMs) continue
    // Inside the earning month only, so every part belongs to a day on this screen or next to it.
    if (endMs <= ctx.monthStartMs || startMs >= ctx.nextMonthStartMs) continue
    const firstDate = getLocalParts(startMs, timezone).date
    const lastDate = getLocalParts(endMs - 1, timezone).date
    if (firstDate === lastDate) continue

    const parts: SplitAttendanceSession['parts'] = []
    for (
      let date = firstDate;
      date <= lastDate && parts.length < MAX_PARTS;
      date = addDays(date, 1)
    ) {
      const dayStart = localDateTimeToUtcMs(date, 0, 0, 0, timezone)
      const dayEnd = localDateTimeToUtcMs(addDays(date, 1), 0, 0, 0, timezone)
      const seconds = Math.round(
        (Math.min(endMs, dayEnd) - Math.max(startMs, dayStart)) / 1000,
      )
      if (seconds > 0) parts.push({ date, seconds })
    }
    if (parts.length < 2 || parts.at(-1)?.date !== lastDate) continue
    result.push({
      id: session.id,
      startedAt: session.startedAt.toISOString(),
      endedAt: session.endedAt.toISOString(),
      parts,
    })
  }
  return result.sort((a, b) => a.startedAt.localeCompare(b.startedAt))
}
