import { summarizeGpsActivity } from '#/features/gps/gps-track'
import type { GpsActivityFix } from '#/features/gps/gps-track'

/** Stops shorter than this (traffic lights, a quick pickup) stay part of the trip. */
export const TRIP_PAUSE_MS = 10 * 60_000
/** Stops shorter than this (a shop, fuel) are walked over; a longer park ends the walk back. */
export const LONG_STOP_MS = 60 * 60_000
/** How far before the session start the tracker's positions are read, to see where it stood. */
export const DEPARTURE_LOOKBACK_MS = 12 * 60 * 60_000

/** A standstill of 10 to 60 minutes the walk back passed over; HR may give it back as work. */
export type DepartureStop = { startAt: string; endAt: string }

/** Why the session was only flagged for review instead of being closed. */
export type DepartureFlagReason =
  /** The vehicle was already driving before the employee clocked in, so they were not in it at departure. */
  | 'trip_before_session'
  /** The positions show no clear departure, for example the tracker was silent during the trip. */
  | 'no_clear_trip'

export type JobTripStart =
  | { kind: 'closed'; departedAt: Date; stops: DepartureStop[] }
  | { kind: 'flagged'; reason: DepartureFlagReason }

/**
 * Where the trip that brought a job's vehicle to the job zone began, for a crew member whose
 * after-hours session is still open (decisions 14 and 20 of the overtime task list). Used only when
 * the vehicle never left through the office zone, whose exit is the main trigger.
 *
 * The route is split into trips and stops, with stops under 10 minutes kept inside the trip. From
 * the trip that ended at the job, the walk goes back over stops under 60 minutes to earlier trips,
 * as long as those started after the session did, and stops at a longer park, at a trip that
 * started before the session (the pickup case: the session ends at the departure after the stop),
 * or at the start of the recorded route. A departure must follow a recorded standstill; otherwise
 * the start is unknown and the session is only flagged.
 */
export function findJobTripStart(params: {
  fixes: readonly GpsActivityFix[]
  sessionStartedAt: Date
  arrivedAt: Date
}): JobTripStart {
  const arrivedMs = params.arrivedAt.getTime()
  const sessionMs = params.sessionStartedAt.getTime()
  const { activities } = summarizeGpsActivity(
    params.fixes.filter((fix) => fix.fixAt.getTime() <= arrivedMs),
    TRIP_PAUSE_MS,
  )
  let index = activities.length - 1
  while (index >= 0 && activities[index].kind !== 'trip') index--
  if (index < 0) return { kind: 'flagged', reason: 'no_clear_trip' }
  let trip = activities[index]
  if (trip.startAt.getTime() < sessionMs)
    return { kind: 'flagged', reason: 'trip_before_session' }
  const stops: DepartureStop[] = []
  for (;;) {
    const before = activities.at(index - 1)
    // Only a standstill right before it proves where the departure began.
    if (
      index < 1 ||
      !before ||
      before.kind !== 'stop' ||
      before.endAt.getTime() !== trip.startAt.getTime()
    )
      return { kind: 'flagged', reason: 'no_clear_trip' }
    const earlier = index >= 2 ? activities.at(index - 2) : undefined
    const stopMs = before.endAt.getTime() - before.startAt.getTime()
    if (
      stopMs >= LONG_STOP_MS ||
      !earlier ||
      earlier.kind !== 'trip' ||
      earlier.endAt.getTime() !== before.startAt.getTime() ||
      earlier.startAt.getTime() < sessionMs
    )
      return { kind: 'closed', departedAt: trip.startAt, stops }
    stops.unshift({
      startAt: before.startAt.toISOString(),
      endAt: before.endAt.toISOString(),
    })
    trip = earlier
    index -= 2
  }
}
