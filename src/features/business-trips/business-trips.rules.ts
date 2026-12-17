/**
 * Pure business trip rules (docs/business-trips/business-trips-tasks.md). They know nothing about
 * the database or payroll prices: which days a person is away, where they start and end, which
 * drives they make and on which day, and whether a trip's dates, stops and people fit together.
 */

/** The longest trip, in days after the first day; matches the database check. */
export const BUSINESS_TRIP_MAX_SPAN_DAYS = 92
/** Most stops on one trip; matches the database check on `position`. */
export const BUSINESS_TRIP_MAX_STOPS = 20
/** Most people on one trip, so one save stays a small, bounded transaction. */
export const BUSINESS_TRIP_MAX_MEMBERS = 100
/** A trip day pays this many hours of work (decision 1). */
export const BUSINESS_TRIP_DAY_SECONDS = 8 * 3600

const DAY_MS = 24 * 3600 * 1000

function dateMs(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

/** `YYYY-MM-DD` that many calendar days after `date` (negative goes back). */
export function addTripDays(date: string, days: number) {
  return new Date(dateMs(date) + days * DAY_MS).toISOString().slice(0, 10)
}

/**
 * The trip a person is on that day, from their trip ranges (inclusive company-local dates), or
 * null. Attendance uses it to show a trip day instead of a missing day (decision 16).
 */
export function tripRangeOn<T extends { startDate: string; endDate: string }>(
  ranges: readonly T[] | undefined,
  date: string,
): T | null {
  return (
    ranges?.find((range) => range.startDate <= date && date <= range.endDate) ??
    null
  )
}

/** Whole calendar days from `from` to `to`; 0 for the same day. */
export function daysBetween(from: string, to: string) {
  return Math.round((dateMs(to) - dateMs(from)) / DAY_MS)
}

/** Every calendar date from `start` to `end`, both included, oldest first. */
export function tripDates(start: string, end: string): string[] {
  const dates: string[] = []
  for (let date = start; date <= end; date = addTripDays(date, 1))
    dates.push(date)
  return dates
}

/** Two inclusive date ranges share at least one day. */
export function dateRangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate
}

/** A stop as the rules see it: its stable id and the day the crew arrives. */
export type TripStopRef = { id: string; arrivalDate: string }

/** One drive a person makes: from the office (null) or a stop, to a stop or the office (null). */
export type TripDrivePlan = {
  fromStopId: string | null
  toStopId: string | null
  /** Company-local date the drive is paid on. */
  date: string
}

/** Key of a drive between two points, the same for every person who makes it. */
export function tripDriveKey(
  fromStopId: string | null,
  toStopId: string | null,
) {
  return `${fromStopId ?? 'office'}>${toStopId ?? 'office'}`
}

/**
 * Index of the stop the crew is at on `date`: the last stop reached on or before it (decision 19).
 * Stops must be in order with dates that never go backwards; the first stop's date is the trip's
 * start, so any trip day has a stop.
 */
export function stopIndexOn(stops: readonly TripStopRef[], date: string) {
  let found = 0
  stops.forEach((stop, index) => {
    if (stop.arrivalDate <= date) found = index
  })
  return found
}

/**
 * The drives one person makes (decision 19): office -> their first stop on their first day (the
 * first stop reached that day, or where the crew already is), each
 * drive between stops up to their last stop on the arrival date of the next stop, and their last
 * stop -> office on their last day. Someone who joins at the second stop never pays the drive to
 * the first one.
 */
export function memberDrives(
  stops: readonly TripStopRef[],
  member: { startDate: string; endDate: string },
): TripDrivePlan[] {
  if (stops.length === 0) return []
  // On their first day a person starts at the first stop reached that day, so stops visited on one
  // day are all driven; on a day without an arrival they join wherever the crew already is.
  const arrivingFirst = stops.findIndex(
    (stop) => stop.arrivalDate === member.startDate,
  )
  const first =
    arrivingFirst >= 0 ? arrivingFirst : stopIndexOn(stops, member.startDate)
  const last = stopIndexOn(stops, member.endDate)
  const drives: TripDrivePlan[] = [
    { fromStopId: null, toStopId: stops[first].id, date: member.startDate },
  ]
  for (let index = first; index < last; index++) {
    drives.push({
      fromStopId: stops[index].id,
      toStopId: stops[index + 1].id,
      date: stops[index + 1].arrivalDate,
    })
  }
  drives.push({
    fromStopId: stops[last].id,
    toStopId: null,
    date: member.endDate,
  })
  return drives
}

/**
 * Distance and drive time of the whole trip, out and back, from the stored drives: the start, each
 * stop in order, and back. A hand-corrected drive counts as corrected, like in pay. Drives only a
 * late joiner or an early leaver makes are not part of it. Null while a drive of the full route is
 * not stored, which happens when nobody is on the whole trip.
 */
export function fullRouteTotal(
  trip: { startDate: string; endDate: string },
  stops: readonly TripStopRef[],
  drives: readonly {
    fromStopId: string | null
    toStopId: string | null
    meters: number
    seconds: number
  }[],
) {
  if (stops.length === 0) return null
  const stored = new Map(
    drives.map((drive) => [
      tripDriveKey(drive.fromStopId, drive.toStopId),
      drive,
    ]),
  )
  let meters = 0
  let seconds = 0
  for (const plan of memberDrives(stops, trip)) {
    const drive = stored.get(tripDriveKey(plan.fromStopId, plan.toStopId))
    if (!drive) return null
    meters += drive.meters
    seconds += drive.seconds
  }
  return { meters, seconds }
}

/** Every distinct drive the trip's people make, so each is routed once and shared. */
export function requiredTripDrives(
  stops: readonly TripStopRef[],
  members: readonly { startDate: string; endDate: string }[],
) {
  const byKey = new Map<
    string,
    { fromStopId: string | null; toStopId: string | null }
  >()
  for (const member of members)
    for (const drive of memberDrives(stops, member))
      byKey.set(tripDriveKey(drive.fromStopId, drive.toStopId), {
        fromStopId: drive.fromStopId,
        toStopId: drive.toStopId,
      })
  return [...byKey.values()]
}

/** The trip's shape as HR submits it, before anything is saved. */
export type TripShape = {
  startDate: string
  endDate: string
  stops: readonly { arrivalDate: string }[]
  members: readonly { employeeId: string; startDate: string; endDate: string }[]
}

/**
 * Georgian reason the trip's dates, stops and people do not fit together, or null when they do.
 * The same rule runs in the form and again in the service, so a direct server call cannot save a
 * trip the form would refuse.
 */
export function tripShapeIssue(trip: TripShape): string | null {
  if (trip.endDate < trip.startDate)
    return 'დასრულების თარიღი დაწყებამდე ვერ იქნება.'
  if (daysBetween(trip.startDate, trip.endDate) > BUSINESS_TRIP_MAX_SPAN_DAYS)
    return `მივლინება ${BUSINESS_TRIP_MAX_SPAN_DAYS + 1} დღეზე გრძელი ვერ იქნება.`
  if (trip.stops.length === 0) return 'დაამატეთ მინიმუმ ერთი ადგილი.'
  if (trip.stops.length > BUSINESS_TRIP_MAX_STOPS)
    return `მივლინებაში ${BUSINESS_TRIP_MAX_STOPS} ადგილზე მეტი ვერ იქნება.`
  if (trip.stops[0].arrivalDate !== trip.startDate)
    return 'პირველ ადგილზე ჩასვლის თარიღი მივლინების დაწყების დღეა.'
  for (let index = 1; index < trip.stops.length; index++) {
    const date = trip.stops[index].arrivalDate
    if (date < trip.stops[index - 1].arrivalDate)
      return 'ადგილების თარიღები თანმიმდევრობით უნდა იყოს.'
    if (date > trip.endDate)
      return 'ადგილზე ჩასვლის თარიღი მივლინების დასრულების შემდეგ ვერ იქნება.'
  }
  if (trip.members.length === 0) return 'დაამატეთ მინიმუმ ერთი თანამშრომელი.'
  if (trip.members.length > BUSINESS_TRIP_MAX_MEMBERS)
    return `მივლინებაში ${BUSINESS_TRIP_MAX_MEMBERS} თანამშრომელზე მეტი ვერ იქნება.`
  const seen = new Set<string>()
  for (const member of trip.members) {
    if (seen.has(member.employeeId))
      return 'ერთი თანამშრომელი მივლინებაში ორჯერ ვერ დაემატება.'
    seen.add(member.employeeId)
    if (member.endDate < member.startDate)
      return 'თანამშრომლის ბოლო დღე პირველ დღემდე ვერ იქნება.'
    if (member.startDate < trip.startDate || member.endDate > trip.endDate)
      return 'თანამშრომლის თარიღები მივლინების თარიღებში უნდა იყოს.'
  }
  return null
}
