import type { GpsVisitStatus } from '#/db/schema/gps/gps-geofence.schema'

/** One employee's GPS job visit as screens show it. GPS time is counted apart from clock-in attendance. */
export type EmployeeGpsZoneVisit = {
  visitId: string
  jobId: string
  jobTitle: string
  workDate: string
  timezone: string
  confirmedEntryAt: string
  confirmedExitAt: string | null
  onSiteSeconds: number
  visitStatus: GpsVisitStatus
  /** Georgian diagnostic when the visit needs review, such as overlapping job zones. */
  note: string | null
  /** Populated in payroll review contexts to show HR decision state. */
  payrollReviewStatus?:
    | 'ready'
    | 'needs_review'
    | 'approved'
    | 'overridden'
    | 'voided'
    | 'resolved'
    | null
  /** Populated in payroll review contexts: the GPS reference amount in tetri, never added to salary. */
  payrollAmountMinor?: number | null
}

/** Returns exact persisted duration for completed visits, or live elapsed seconds for open visits when serverNow is provided. */
export function gpsVisitDurationSeconds(
  visit: Pick<
    EmployeeGpsZoneVisit,
    'confirmedEntryAt' | 'confirmedExitAt' | 'onSiteSeconds'
  >,
  serverNow?: string,
): number {
  if (visit.onSiteSeconds > 0 || visit.confirmedExitAt !== null) {
    return Math.max(0, visit.onSiteSeconds)
  }
  if (!serverNow) return 0
  const startMs = new Date(visit.confirmedEntryAt).getTime()
  const nowMs = new Date(serverNow).getTime()
  if (Number.isNaN(startMs) || Number.isNaN(nowMs)) return 0
  return Math.max(0, Math.round((nowMs - startMs) / 1000))
}

/** Sums GPS zone duration across a list of visits. */
export function totalGpsZoneSeconds(
  visits: readonly EmployeeGpsZoneVisit[],
  serverNow?: string,
): number {
  return visits.reduce(
    (sum, visit) => sum + gpsVisitDurationSeconds(visit, serverNow),
    0,
  )
}

/** GPS zone visits whose time overlaps one clock-in attendance session. */
export function matchGpsVisitsForSession(
  session: {
    id: string
    startedAt: string
    endedAt: string | null
  },
  visits: readonly EmployeeGpsZoneVisit[],
  serverNow?: string,
): EmployeeGpsZoneVisit[] {
  const sessionStartMs = new Date(session.startedAt).getTime()
  const sessionEndMs = session.endedAt
    ? new Date(session.endedAt).getTime()
    : serverNow
      ? new Date(serverNow).getTime()
      : Number.POSITIVE_INFINITY

  if (Number.isNaN(sessionStartMs) || Number.isNaN(sessionEndMs)) return []

  return visits.filter((visit) => {
    const visitStartMs = new Date(visit.confirmedEntryAt).getTime()
    const visitEndMs = visit.confirmedExitAt
      ? new Date(visit.confirmedExitAt).getTime()
      : serverNow
        ? new Date(serverNow).getTime()
        : visitStartMs
    if (Number.isNaN(visitStartMs) || Number.isNaN(visitEndMs)) return false
    if (visitEndMs === visitStartMs) {
      return visitStartMs >= sessionStartMs && visitStartMs <= sessionEndMs
    }
    return visitStartMs < sessionEndMs && visitEndMs > sessionStartMs
  })
}
