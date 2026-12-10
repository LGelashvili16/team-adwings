type Coordinate = [longitude: number, latitude: number]
type TrackFix = {
  fixAt: Date
  valid: boolean
  longitude: number
  latitude: number
}

const maxGapMs = 5 * 60_000
const earthRadiusKm = 6371.0088

export function buildGpsTrack(fixes: TrackFix[]) {
  const segments: Coordinate[][] = []
  let segment: Coordinate[] = []
  let previousTime: number | undefined

  // Break the route after an invalid fix or a long gap in reports.
  for (const fix of fixes) {
    const time = fix.fixAt.getTime()
    if (
      !fix.valid ||
      (previousTime !== undefined && time - previousTime > maxGapMs)
    ) {
      if (segment.length) segments.push(segment)
      segment = []
    }
    if (fix.valid) segment.push([fix.longitude, fix.latitude])
    previousTime = fix.valid ? time : undefined
  }
  if (segment.length) segments.push(segment)
  return segments
}

function haversineKm(from: Coordinate, to: Coordinate) {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(to[1] - from[1])
  const dLon = toRad(to[0] - from[0])
  const lat1 = toRad(from[1])
  const lat2 = toRad(to[1])
  const sinLat = Math.sin(dLat / 2)
  const sinLon = Math.sin(dLon / 2)
  const a = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** A fix the activity rules and playback read: a track fix with its reported speed. */
export type GpsActivityFix = TrackFix & { speedKmh: number }

/** At or above this reported speed a tracker is travelling; slower readings are parking drift. */
export const gpsMovingSpeedKmh = 5
/** A tracker that went quiet and reappeared within this distance stayed parked meanwhile. */
const parkedRadiusKm = 0.15
/** Movement shorter than this between two standstills is GPS drift, not a trip. */
const driftDistanceKm = 0.1

export type GpsActivity =
  | {
      kind: 'stop'
      startAt: Date
      endAt: Date
      latitude: number
      longitude: number
    }
  | {
      kind: 'trip'
      startAt: Date
      endAt: Date
      distanceKm: number
      maxSpeedKmh: number
    }

type Episode = {
  kind: GpsActivity['kind']
  start: GpsActivityFix
  end: GpsActivityFix
  distanceKm: number
  maxSpeedKmh: number
}

const durationMs = (episode: Episode) =>
  episode.end.fixAt.getTime() - episode.start.fixAt.getTime()

/** Joins neighbouring episodes of the same kind that share a fix. */
function mergeEpisodes(episodes: Episode[]) {
  const merged: Episode[] = []
  for (const episode of episodes) {
    const last = merged.at(-1)
    if (last && last.kind === episode.kind && last.end === episode.start) {
      last.end = episode.end
      last.distanceKm += episode.distanceKm
      last.maxSpeedKmh = Math.max(last.maxSpeedKmh, episode.maxSpeedKmh)
    } else merged.push({ ...episode })
  }
  return merged
}

/** Re-labels episodes matching `condition` that touch a neighbour of the other kind. */
function absorbInto(
  episodes: Episode[],
  kind: Episode['kind'],
  condition: (episode: Episode) => boolean,
) {
  return mergeEpisodes(
    episodes.map((episode, index) => {
      if (episode.kind === kind || !condition(episode)) return episode
      const before = episodes.at(index - 1)
      const after = episodes.at(index + 1)
      const touches =
        (index > 0 && before?.kind === kind && before.end === episode.start) ||
        (after?.kind === kind && after.start === episode.end)
      return touches ? { ...episode, kind } : episode
    }),
  )
}

/**
 * Splits a chronological route into trips and stops. Invalid fixes are ignored. A reporting gap
 * breaks the timeline unless the tracker reappears where it went quiet, which counts as parked.
 * Stops shorter than `minStopMs` are traffic pauses and stay part of the surrounding trip.
 */
export function summarizeGpsActivity(
  fixes: GpsActivityFix[],
  minStopMs: number,
) {
  const valid = fixes.filter((fix) => fix.valid)
  const raw: Episode[] = []
  for (let index = 1; index < valid.length; index++) {
    const from = valid[index - 1]
    const to = valid[index]
    const elapsed = to.fixAt.getTime() - from.fixAt.getTime()
    const distanceKm = haversineKm(
      [from.longitude, from.latitude],
      [to.longitude, to.latitude],
    )
    let kind: Episode['kind']
    if (elapsed > maxGapMs) {
      if (distanceKm >= parkedRadiusKm) continue
      kind = 'stop'
    } else {
      kind =
        from.speedKmh >= gpsMovingSpeedKmh || to.speedKmh >= gpsMovingSpeedKmh
          ? 'trip'
          : 'stop'
    }
    raw.push({
      kind,
      start: from,
      end: to,
      distanceKm,
      maxSpeedKmh: Math.max(from.speedKmh, to.speedKmh),
    })
  }

  const withoutDrift = absorbInto(
    mergeEpisodes(raw),
    'stop',
    (episode) => episode.distanceKm < driftDistanceKm,
  )
  const episodes = absorbInto(
    withoutDrift,
    'trip',
    (episode) => durationMs(episode) < minStopMs,
  ).filter((episode) =>
    episode.kind === 'stop'
      ? durationMs(episode) >= minStopMs
      : episode.distanceKm >= driftDistanceKm,
  )

  const activities: GpsActivity[] = episodes.map((episode) =>
    episode.kind === 'stop'
      ? {
          kind: 'stop',
          startAt: episode.start.fixAt,
          endAt: episode.end.fixAt,
          latitude: episode.start.latitude,
          longitude: episode.start.longitude,
        }
      : {
          kind: 'trip',
          startAt: episode.start.fixAt,
          endAt: episode.end.fixAt,
          distanceKm: episode.distanceKm,
          maxSpeedKmh: episode.maxSpeedKmh,
        },
  )
  let distanceKm = 0
  let movingMs = 0
  let stoppedMs = 0
  for (const episode of episodes) {
    if (episode.kind === 'trip') {
      distanceKm += episode.distanceKm
      movingMs += durationMs(episode)
    } else stoppedMs += durationMs(episode)
  }
  return {
    activities,
    distanceKm,
    movingMs,
    stoppedMs,
    stopCount: activities.filter((activity) => activity.kind === 'stop').length,
    maxSpeedKmh: valid.reduce((max, fix) => Math.max(max, fix.speedKmh), 0),
    averageSpeedKmh: movingMs > 0 ? distanceKm / (movingMs / 3_600_000) : 0,
  }
}
export type GpsActivitySummary = ReturnType<typeof summarizeGpsActivity>

function bearingDegrees(from: GpsActivityFix, to: GpsActivityFix) {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const lat1 = toRad(from.latitude)
  const lat2 = toRad(to.latitude)
  const dLon = toRad(to.longitude - from.longitude)
  const y = Math.sin(dLon) * Math.cos(lat2)
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

export type GpsPlaybackFrame = {
  latitude: number
  longitude: number
  speedKmh: number
  /** Direction of travel in degrees clockwise from north; null while standing still. */
  bearing: number | null
}

/**
 * Where the tracker was at `time`, interpolated between the surrounding valid fixes. During a
 * reporting gap that ends somewhere else the marker waits at the last known fix instead of
 * sliding across the map along a path nobody recorded.
 */
export function gpsPlaybackFrame(
  valid: GpsActivityFix[],
  time: number,
): GpsPlaybackFrame | null {
  if (valid.length === 0) return null
  let low = 0
  let high = valid.length - 1
  if (time <= valid[0].fixAt.getTime()) high = 0
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (valid[middle].fixAt.getTime() <= time) low = middle
    else high = middle - 1
  }
  const from = valid[low]
  const to = valid.at(low + 1)
  const still = {
    latitude: from.latitude,
    longitude: from.longitude,
    speedKmh: 0,
    bearing: null,
  }
  if (!to) return { ...still, speedKmh: from.speedKmh }
  const elapsed = to.fixAt.getTime() - from.fixAt.getTime()
  const distanceKm = haversineKm(
    [from.longitude, from.latitude],
    [to.longitude, to.latitude],
  )
  if (elapsed <= 0 || (elapsed > maxGapMs && distanceKm >= parkedRadiusKm))
    return still
  const ratio = Math.min(
    1,
    Math.max(0, (time - from.fixAt.getTime()) / elapsed),
  )
  const speedKmh = from.speedKmh + (to.speedKmh - from.speedKmh) * ratio
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * ratio,
    longitude: from.longitude + (to.longitude - from.longitude) * ratio,
    speedKmh,
    bearing:
      distanceKm > 0.005 && speedKmh >= 1 ? bearingDegrees(from, to) : null,
  }
}
