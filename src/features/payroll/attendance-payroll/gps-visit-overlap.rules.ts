import { subtractIntervals } from './intervals.rules'
import type { GpsJobVisitPayrollInput } from './evaluation.types'
import type { UtcInterval } from './intervals.rules'

/** A visit that already paid part of another visit's zone time. */
export type GpsSharedVisit = { visitId: string; jobTitle: string }

export type GpsVisitShare = {
  /** Zone time this visit pays: its own interval minus time an earlier visit already pays. */
  paidIntervals: UtcInterval[]
  /** Seconds of this visit's zone time paid through earlier overlapping visits. */
  sharedSeconds: number
  /** The earlier visits that pay the shared seconds, in entry order. */
  sharedWith: GpsSharedVisit[]
}

type Claim = UtcInterval & GpsSharedVisit

/** A still-open visit keeps claiming time until it closes; payroll prices it only after exit. */
function visitEndMs(visit: GpsJobVisitPayrollInput) {
  return visit.confirmedExitAt?.getTime() ?? Number.POSITIVE_INFINITY
}

/**
 * One person's GPS zone time is paid once, however many overlapping job zones they are in.
 * Visits are attributed in entry order: each second belongs to the earliest-entered visit that
 * covers it, and later visits keep only their own remaining time. A rejected visit claims
 * nothing, so the time it covered goes back to the next visit that covers it.
 */
export function createGpsTimeAttribution() {
  const claims: Claim[] = []
  return {
    share(visit: GpsJobVisitPayrollInput): GpsVisitShare {
      const startMs = visit.confirmedEntryAt.getTime()
      const endMs = visitEndMs(visit)
      const { remaining } = subtractIntervals(startMs, endMs, claims)
      const sharedWith: GpsSharedVisit[] = []
      for (const claim of claims) {
        if (claim.startMs >= endMs || claim.endMs <= startMs) continue
        if (sharedWith.some((shared) => shared.visitId === claim.visitId))
          continue
        sharedWith.push({ visitId: claim.visitId, jobTitle: claim.jobTitle })
      }
      if (!visit.confirmedExitAt)
        return { paidIntervals: remaining, sharedSeconds: 0, sharedWith }
      const totalSeconds = Math.round((endMs - startMs) / 1000)
      const paidSeconds = remaining.reduce(
        (sum, piece) => sum + Math.round((piece.endMs - piece.startMs) / 1000),
        0,
      )
      return {
        paidIntervals: remaining,
        sharedSeconds: Math.max(0, totalSeconds - paidSeconds),
        sharedWith,
      }
    },
    claim(visit: GpsJobVisitPayrollInput, share: GpsVisitShare) {
      for (const piece of share.paidIntervals)
        claims.push({
          ...piece,
          visitId: visit.visitId,
          jobTitle: visit.jobTitle,
        })
    },
  }
}

/**
 * Picks the visits that earn the GPS allowance. A stay is one continuous presence: visits whose
 * zone times overlap or touch, like a crew working several neighboring jobs without leaving.
 * Each stay earns the allowance once, on its earliest-entered completed visit, and only after
 * every visit of the stay has closed, so the recipient never moves once chosen. A job still
 * earns at most one allowance per day, even across separate stays.
 */
export function selectGpsAllowanceVisits(
  sortedVisits: readonly GpsJobVisitPayrollInput[],
) {
  const stays: GpsJobVisitPayrollInput[][] = []
  let stayEndMs = Number.NEGATIVE_INFINITY
  for (const visit of sortedVisits) {
    const current = stays.at(-1)
    if (current && visit.confirmedEntryAt.getTime() <= stayEndMs) {
      current.push(visit)
      stayEndMs = Math.max(stayEndMs, visitEndMs(visit))
    } else {
      stays.push([visit])
      stayEndMs = visitEndMs(visit)
    }
  }

  const granted = new Set<string>()
  const jobDays = new Set<string>()
  for (const stay of stays) {
    if (stay.some((visit) => !visit.confirmedExitAt)) continue
    const recipient = stay.find(
      (visit) =>
        visit.status === 'completed' &&
        !jobDays.has(`${visit.jobId}:${visit.workDate}`),
    )
    if (!recipient) continue
    granted.add(recipient.visitId)
    jobDays.add(`${recipient.jobId}:${recipient.workDate}`)
  }
  return granted
}
