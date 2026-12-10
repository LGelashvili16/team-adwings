import { subtractIntervals } from './intervals.rules'
import type { OverlappingManualSessionSummary } from '../attendance-payroll.types'
import type {
  AttendanceSessionInput,
  GpsJobVisitPayrollInput,
} from './evaluation.types'
import type { UtcInterval } from './intervals.rules'

/** Open clock-in sessions started more than this long before a visit are not treated as overlapping it. */
const OPEN_SESSION_LOOKBACK_MS = 48 * 3600 * 1000

/**
 * Clock-in sessions that overlap a GPS visit, and the exact seconds both counters share. GPS pay is
 * a separate reference today; these seconds are what would be replaced if GPS time later took
 * the place of overlapping clock-in time.
 */
export function findClockInOverlaps(
  visit: Pick<GpsJobVisitPayrollInput, 'confirmedEntryAt' | 'confirmedExitAt'>,
  clockInSessions: readonly AttendanceSessionInput[],
): {
  overlappingSessions: OverlappingManualSessionSummary[]
  overlapSeconds: number
} {
  const visitStartMs = visit.confirmedEntryAt.getTime()
  const visitEndMs = visit.confirmedExitAt?.getTime() ?? null
  const closedManualIntervals: UtcInterval[] = []
  const overlappingSessions: OverlappingManualSessionSummary[] = []

  for (const session of clockInSessions) {
    const sessionStart = session.startedAt.getTime()
    const sessionEnd = session.endedAt?.getTime() ?? null
    if (sessionEnd !== null && visitEndMs !== null) {
      const overlapMs =
        Math.min(sessionEnd, visitEndMs) - Math.max(sessionStart, visitStartMs)
      if (overlapMs > 0) {
        closedManualIntervals.push({ startMs: sessionStart, endMs: sessionEnd })
        overlappingSessions.push({
          id: session.id,
          workDate: session.workDate,
          startedAt: session.startedAt.toISOString(),
          endedAt: new Date(sessionEnd).toISOString(),
          overlapSeconds: Math.round(overlapMs / 1000),
        })
      }
    } else if (sessionEnd === null) {
      const compareMs = visitEndMs ?? visitStartMs
      if (
        sessionStart <= compareMs &&
        compareMs - sessionStart <= OPEN_SESSION_LOOKBACK_MS
      ) {
        overlappingSessions.push({
          id: session.id,
          workDate: session.workDate,
          startedAt: session.startedAt.toISOString(),
          endedAt: null,
          overlapSeconds:
            visitEndMs !== null
              ? Math.max(
                  0,
                  Math.round(
                    (visitEndMs - Math.max(sessionStart, visitStartMs)) / 1000,
                  ),
                )
              : 0,
        })
      }
    } else if (
      visitEndMs === null &&
      sessionStart <= visitStartMs &&
      sessionEnd >= visitStartMs
    ) {
      overlappingSessions.push({
        id: session.id,
        workDate: session.workDate,
        startedAt: session.startedAt.toISOString(),
        endedAt: new Date(sessionEnd).toISOString(),
        overlapSeconds: 0,
      })
    }
  }

  const overlapSeconds =
    visitEndMs !== null &&
    visitEndMs > visitStartMs &&
    closedManualIntervals.length > 0
      ? subtractIntervals(visitStartMs, visitEndMs, closedManualIntervals)
          .subtractedSeconds
      : 0
  return { overlappingSessions, overlapSeconds }
}
