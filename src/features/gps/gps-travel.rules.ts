import { haversineMeters } from './gps-geofence.rules'
import type {
  TravelLegDestinationKind,
  TravelLegOriginKind,
} from '#/db/schema/gps/gps-travel.schema'

/**
 * Paid GPS travel (docs/gps/gps-travel-pay-tasks.md). A job vehicle's drive is split into legs between
 * anchors the GPS presence task already confirmed: office exits and entries, and job zone entries
 * and exits. Leg building is about points, instants and the visits whose crew earns the leg; the
 * planning rule below knows nothing about jobs, so the later business-trip feature can reuse it.
 */

/** A WGS84 point in degrees. */
export type TravelPoint = { latitude: number; longitude: number }

/** A confirmed office exit or entry of one tracker. */
export type OfficeCrossingAnchor = {
  crossingId: string
  kind: 'exit' | 'entry'
  at: Date
  /** Office location of the revision that was crossed; null if it is unknown. */
  point: TravelPoint | null
}

/** A confirmed job zone visit of the same tracker. */
export type VisitAnchor = {
  visitId: string
  jobId: string
  entryAt: Date
  /** Null while the vehicle is still in the zone. */
  exitAt: Date | null
  /** Job coordinates; null when the job has no exact site. */
  point: TravelPoint | null
}

export type { TravelLegDestinationKind, TravelLegOriginKind }

export type TravelLegDraft = {
  originKind: TravelLegOriginKind
  originCrossingId: string | null
  /** The visit whose exit is the departure: the last zone left in a stay. */
  originVisitId: string | null
  destinationKind: TravelLegDestinationKind
  destinationCrossingId: string | null
  /** The first visit entered in the destination stay. */
  destinationVisitId: string | null
  /** Visits whose recorded crew earns the leg: the destination stay, or the last stay on the way back. */
  crewVisitIds: string[]
  departedAt: Date
  /** Null when the vehicle never returned to the office. */
  arrivedAt: Date | null
  fromPoint: TravelPoint | null
  toPoint: TravelPoint | null
  /** Rounded straight-line distance; null when either point is unknown. */
  straightLineMeters: number | null
  /** Job whose HR distance from the office replaces the computed one; null for a leg between jobs. */
  officeDistanceJobId: string | null
}

/**
 * A job zone exit with no next anchor within this time ends the trip without a return, and an
 * office exit is only followed to a job entered within it. 16 hours covers the longest evening
 * route and a night on site while still closing a trip before the next working day's departure.
 */
export const GPS_TRAVEL_TRIP_LIMIT_MS = 16 * 3600 * 1000

/** One continuous presence in one or more overlapping or touching job zones. */
type Stay = {
  entryAt: Date
  /** Null while any of its visits is still open. */
  exitAt: Date | null
  firstVisit: VisitAnchor
  lastVisit: VisitAnchor
  visitIds: string[]
}

function groupStays(visits: readonly VisitAnchor[]): Stay[] {
  const sorted = [...visits].sort(
    (a, b) =>
      a.entryAt.getTime() - b.entryAt.getTime() ||
      a.visitId.localeCompare(b.visitId),
  )
  const stays: Stay[] = []
  for (const visit of sorted) {
    const current = stays.at(-1)
    const joins =
      current &&
      (current.exitAt === null ||
        visit.entryAt.getTime() <= current.exitAt.getTime())
    if (!current || !joins) {
      stays.push({
        entryAt: visit.entryAt,
        exitAt: visit.exitAt,
        firstVisit: visit,
        lastVisit: visit,
        visitIds: [visit.visitId],
      })
      continue
    }
    current.visitIds.push(visit.visitId)
    if (visit.exitAt === null) {
      current.exitAt = null
      current.lastVisit = visit
    } else if (
      current.exitAt !== null &&
      visit.exitAt.getTime() >= current.exitAt.getTime()
    ) {
      current.exitAt = visit.exitAt
      current.lastVisit = visit
    }
  }
  return stays
}

type NextAnchor =
  | { kind: 'stay'; at: Date; stay: Stay }
  | {
      kind: 'office_entry' | 'office_exit'
      at: Date
      crossing: OfficeCrossingAnchor
    }

/** The first anchor strictly after `afterMs`, or null. */
function nextAnchor(
  afterMs: number,
  stays: readonly Stay[],
  crossings: readonly OfficeCrossingAnchor[],
): NextAnchor | null {
  const candidates: NextAnchor[] = [
    ...stays.map((stay) => ({ kind: 'stay' as const, at: stay.entryAt, stay })),
    ...crossings.map((crossing) => ({
      kind:
        crossing.kind === 'entry'
          ? ('office_entry' as const)
          : ('office_exit' as const),
      at: crossing.at,
      crossing,
    })),
  ]
  let best: NextAnchor | null = null
  for (const candidate of candidates) {
    if (candidate.at.getTime() <= afterMs) continue
    if (!best || candidate.at.getTime() < best.at.getTime()) best = candidate
  }
  return best
}

function straightLine(
  from: TravelPoint | null,
  to: TravelPoint | null,
): number | null {
  if (!from || !to) return null
  return Math.round(
    haversineMeters(from.latitude, from.longitude, to.latitude, to.longitude),
  )
}

/**
 * Legs of one tracker, at most one per origin anchor:
 * - office exit -> first job zone entry after it (outbound);
 * - job zone exit -> next job zone entry (between jobs);
 * - job zone exit -> office entry (return);
 * - job zone exit -> nothing within the trip limit, or another office exit (`not_returned`).
 * An office exit followed by an office entry or exit, or by a job reached only after the trip
 * limit, was not a job trip and has no leg. Overlapping or touching visits are one stay, so the
 * crew in a shared zone travels once. A job whose site lies inside the office zone (for example a
 * job created at the office itself) is not a stop: being there is being at the office, so its
 * visits would otherwise split a return into a leg earned by the wrong crew. A stay still open, or a return still inside the trip limit,
 * yields nothing yet: the next run decides once the facts are known.
 */
export function buildTravelLegs(params: {
  crossings: readonly OfficeCrossingAnchor[]
  visits: readonly VisitAnchor[]
  /** Current office location, the destination of a vehicle that never came back. */
  officePoint: TravelPoint | null
  /** Radius of the office zone in meters; visits to jobs inside it are ignored. */
  officeRadiusMeters?: number
  now: Date
}): TravelLegDraft[] {
  const { officePoint, officeRadiusMeters } = params
  const awayFromOffice = params.visits.filter(
    (visit) =>
      !officePoint ||
      !visit.point ||
      officeRadiusMeters === undefined ||
      haversineMeters(
        visit.point.latitude,
        visit.point.longitude,
        officePoint.latitude,
        officePoint.longitude,
      ) > officeRadiusMeters,
  )
  const stays = groupStays(awayFromOffice)
  const legs: TravelLegDraft[] = []

  for (const crossing of params.crossings) {
    if (crossing.kind !== 'exit') continue
    const next = nextAnchor(crossing.at.getTime(), stays, params.crossings)
    if (next?.kind !== 'stay') continue
    if (next.at.getTime() - crossing.at.getTime() > GPS_TRAVEL_TRIP_LIMIT_MS)
      continue
    const destination = next.stay.firstVisit
    legs.push({
      originKind: 'office_exit',
      originCrossingId: crossing.crossingId,
      originVisitId: null,
      destinationKind: 'visit_entry',
      destinationCrossingId: null,
      destinationVisitId: destination.visitId,
      crewVisitIds: [...next.stay.visitIds],
      departedAt: crossing.at,
      arrivedAt: next.stay.entryAt,
      fromPoint: crossing.point,
      toPoint: destination.point,
      straightLineMeters: straightLine(crossing.point, destination.point),
      officeDistanceJobId: destination.jobId,
    })
  }

  for (const stay of stays) {
    if (stay.exitAt === null) continue
    const exitMs = stay.exitAt.getTime()
    const origin = stay.lastVisit
    const next = nextAnchor(exitMs, stays, params.crossings)
    const withinLimit =
      next !== null && next.at.getTime() - exitMs <= GPS_TRAVEL_TRIP_LIMIT_MS
    const base = {
      originKind: 'visit_exit' as const,
      originCrossingId: null,
      originVisitId: origin.visitId,
      departedAt: stay.exitAt,
      fromPoint: origin.point,
    }

    if (withinLimit && next.kind === 'stay') {
      const destination = next.stay.firstVisit
      legs.push({
        ...base,
        destinationKind: 'visit_entry',
        destinationCrossingId: null,
        destinationVisitId: destination.visitId,
        crewVisitIds: [...next.stay.visitIds],
        arrivedAt: next.stay.entryAt,
        toPoint: destination.point,
        straightLineMeters: straightLine(origin.point, destination.point),
        officeDistanceJobId: null,
      })
      continue
    }
    if (withinLimit && next.kind === 'office_entry') {
      legs.push({
        ...base,
        destinationKind: 'office_entry',
        destinationCrossingId: next.crossing.crossingId,
        destinationVisitId: null,
        crewVisitIds: [...stay.visitIds],
        arrivedAt: next.crossing.at,
        toPoint: next.crossing.point,
        straightLineMeters: straightLine(origin.point, next.crossing.point),
        officeDistanceJobId: origin.jobId,
      })
      continue
    }
    // Still inside the trip limit with nothing after the exit: wait for the next run.
    if (
      next === null &&
      params.now.getTime() - exitMs <= GPS_TRAVEL_TRIP_LIMIT_MS
    )
      continue
    legs.push({
      ...base,
      destinationKind: 'not_returned',
      destinationCrossingId: null,
      destinationVisitId: null,
      crewVisitIds: [...stay.visitIds],
      arrivedAt: null,
      toPoint: params.officePoint,
      straightLineMeters: straightLine(origin.point, params.officePoint),
      officeDistanceJobId: origin.jobId,
    })
  }

  return legs.sort(
    (a, b) =>
      a.departedAt.getTime() - b.departedAt.getTime() ||
      a.originKind.localeCompare(b.originKind),
  )
}

/** Company travel settings of the month (`/manage/payroll/rates`, GPS tab). */
export type TravelPlanRules = {
  /** Average speed inside Tbilisi, used only when no road route is known. */
  citySpeedKmh: number
  /** Average speed outside Tbilisi, used only when no road route is known. */
  highwaySpeedKmh: number
  /** Fixed minutes added to every leg; 0 since decision 7 (2026-12-16). */
  bufferMinutes: number
  /** Road distance as a percentage of the straight line when no route is known, for example 130. */
  roadFactorPercent: number
  /** A leg longer than planned by more than this many minutes is flagged for HR. */
  reviewThresholdMinutes: number
}

/** Road distance and drive time from a routing provider (our OSRM server or Geoapify), when one answered. */
export type TravelRoute = { meters: number; seconds: number }

/**
 * Rough Tbilisi city area, used only by the fallback when no road route is known: the part of a
 * leg inside it is planned at the city speed and the rest at the highway speed. A rectangle is
 * enough here, because the routing provider gives the real drive time whenever it is available.
 */
export const TBILISI_BOUNDS = {
  south: 41.6,
  north: 41.86,
  west: 44.63,
  east: 45.03,
} as const

/**
 * Share (0 to 1) of the straight line between two points that lies inside Tbilisi, by clipping the
 * segment to `TBILISI_BOUNDS` (Liang-Barsky). Degrees are treated as a flat plane, which is fine
 * for a share over a few dozen kilometres.
 */
export function tbilisiShare(from: TravelPoint, to: TravelPoint): number {
  const dx = to.longitude - from.longitude
  const dy = to.latitude - from.latitude
  let enter = 0
  let leave = 1
  const clip = (p: number, q: number) => {
    if (p === 0) return q >= 0
    const t = q / p
    if (p < 0) {
      if (t > leave) return false
      if (t > enter) enter = t
    } else {
      if (t < enter) return false
      if (t < leave) leave = t
    }
    return true
  }
  const inside =
    clip(-dx, from.longitude - TBILISI_BOUNDS.west) &&
    clip(dx, TBILISI_BOUNDS.east - from.longitude) &&
    clip(-dy, from.latitude - TBILISI_BOUNDS.south) &&
    clip(dy, TBILISI_BOUNDS.north - from.latitude)
  return inside ? Math.max(0, leave - enter) : 0
}

export type TravelPlanFlag = 'over_planned' | 'not_returned' | 'no_distance'

export type TravelDistanceSource =
  'hr_override' | 'route' | 'computed' | 'unknown'

export type TravelLegPlan = {
  /**
   * `hr_override`: HR's distance for the job; `route`: road distance and drive time from the
   * routing provider; `computed`: straight line times the road factor at the city and highway
   * speeds; `unknown`: no distance at all.
   */
  distanceSource: TravelDistanceSource
  /** Planned road distance; null when it cannot be planned. */
  plannedMeters: number | null
  /** Planned drive time including the buffer; 0 when the distance is unknown. */
  plannedSeconds: number
  /** Recorded time between the two anchors; null when the vehicle never arrived. */
  actualSeconds: number | null
  /** min(actual, planned), or the planned time when the vehicle never returned. */
  paidSeconds: number
  flags: TravelPlanFlag[]
}

/** Drive time of a road distance at the city speed for the Tbilisi share and the highway speed for the rest. */
function speedSeconds(
  meters: number,
  cityShare: number,
  rules: TravelPlanRules,
) {
  const km = meters / 1000
  return Math.round(
    ((km * cityShare) / rules.citySpeedKmh +
      (km * (1 - cityShare)) / rules.highwaySpeedKmh) *
      3600,
  )
}

/**
 * Plans one leg between two points and decides its paid time (decisions 2, 3 and 7). The drive
 * time comes, in order, from HR's distance (at the route's average speed when a route is known),
 * the routing provider's route, or the straight line times the road factor at the city and
 * highway speeds. Paid = min(actual, planned): a detour only makes the actual time longer, so it
 * never pays more than the plan, and a leg far longer than planned is only flagged. A vehicle that
 * never returned pays the planned time. Without any distance nothing is paid until HR enters one.
 */
export function planTravelLeg(params: {
  from: TravelPoint | null
  to: TravelPoint | null
  straightLineMeters: number | null
  overrideMeters: number | null
  route: TravelRoute | null
  departedAt: Date
  arrivedAt: Date | null
  rules: TravelPlanRules
}): TravelLegPlan {
  const { rules, route } = params
  const actualSeconds =
    params.arrivedAt === null
      ? null
      : Math.max(
          0,
          Math.round(
            (params.arrivedAt.getTime() - params.departedAt.getTime()) / 1000,
          ),
        )
  const flags: TravelPlanFlag[] = []
  if (actualSeconds === null) flags.push('not_returned')
  // Without both points the city share is unknown; the highway speed is the shorter plan.
  const cityShare =
    params.from && params.to ? tbilisiShare(params.from, params.to) : 0
  const usableRoute =
    route && route.meters > 0 && route.seconds > 0 ? route : null

  let distanceSource: TravelDistanceSource
  let plannedMeters: number | null
  let driveSeconds: number
  if (params.overrideMeters !== null) {
    distanceSource = 'hr_override'
    plannedMeters = params.overrideMeters
    driveSeconds = usableRoute
      ? Math.round(
          (usableRoute.seconds * params.overrideMeters) / usableRoute.meters,
        )
      : speedSeconds(params.overrideMeters, cityShare, rules)
  } else if (usableRoute) {
    distanceSource = 'route'
    plannedMeters = usableRoute.meters
    driveSeconds = usableRoute.seconds
  } else if (params.straightLineMeters !== null) {
    distanceSource = 'computed'
    plannedMeters = Math.round(
      (params.straightLineMeters * rules.roadFactorPercent) / 100,
    )
    driveSeconds = speedSeconds(plannedMeters, cityShare, rules)
  } else {
    flags.push('no_distance')
    return {
      distanceSource: 'unknown',
      plannedMeters: null,
      plannedSeconds: 0,
      actualSeconds,
      paidSeconds: 0,
      flags,
    }
  }

  const plannedSeconds = driveSeconds + rules.bufferMinutes * 60
  if (
    actualSeconds !== null &&
    actualSeconds - plannedSeconds > rules.reviewThresholdMinutes * 60
  )
    flags.push('over_planned')
  return {
    distanceSource,
    plannedMeters,
    plannedSeconds,
    actualSeconds,
    paidSeconds:
      actualSeconds === null
        ? plannedSeconds
        : Math.min(actualSeconds, plannedSeconds),
    flags,
  }
}
