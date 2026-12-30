import type { Permission } from '#/lib/authorization/permissions'

/**
 * Grants for the company-wide battery card: GPS readers who also put trackers on jobs, which are
 * administrators, owners and production supervisors. HR can read GPS but does not dispatch
 * trackers, so it gets the crew view of its own open jobs instead.
 */
export const gpsFleetBatteryPermissions = [
  'manage.access',
  'gps.read',
  'jobs.assign',
] as const satisfies ReadonlyArray<Permission>

// A tracker normally reports every few minutes; an older fix is shown as stale.
export const gpsStaleAfterMs = 30 * 60_000

export function isGpsFixStale(fixAt: Date, now: number) {
  return now - fixAt.getTime() > gpsStaleAfterMs
}

export function formatGpsFixAge(fixAt: Date, now: number) {
  const minutes = Math.floor((now - fixAt.getTime()) / 60_000)
  if (minutes < 1) return 'აქტიური'
  if (minutes < 60) return `${minutes} წუთის წინ`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} საათის წინ`
  return `${Math.floor(hours / 24)} დღის წინ`
}

/**
 * Short text that tells trackers apart on a pin: the last number in the name (at most three
 * digits), otherwise the first letters of its first two words. Letters keep their case because
 * uppercasing Georgian produces Mtavruli characters.
 */
export function gpsTrackerLabel(name: string) {
  const number = name.match(/\d+/g)?.at(-1)
  if (number) return number.slice(-3)
  return name
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
}

/** Distance between the centers of neighboring pins: a 44px head and a small gap. */
export const gpsPinSpacing = 50
/** A tracker farther than this from a gap between fixed pins stays at its real position. */
const gpsMaxFixedPinShift = gpsPinSpacing * 2

type PinPoint = { x: number; y: number }

/** The x range that a pin at height `y` must avoid to clear another pin; null when it always does. */
function blockedRange(other: PinPoint, y: number) {
  const dy = other.y - y
  if (Math.abs(dy) >= gpsPinSpacing) return null
  const reach = Math.sqrt(gpsPinSpacing ** 2 - dy ** 2)
  return { from: other.x - reach, to: other.x + reach }
}

/** The x closest to the given one that clears every other pin. */
function nearestFreeX({ x, y }: PinPoint, others: Array<PinPoint>) {
  const ranges = others.flatMap((other) => blockedRange(other, y) ?? [])
  const covering = (at: number) =>
    ranges.find(({ from, to }) => from < at && at < to)
  let left = x
  let right = x
  for (let hit = covering(left); hit; hit = covering(left)) left = hit.from
  for (let hit = covering(right); hit; hit = covering(right)) right = hit.to
  return x - left < right - x ? left : right
}

/**
 * Sideways shifts, in screen pixels, that keep round tracker pins from covering each other or
 * the map's fixed pins, which never move. Pins move only as far as needed, so the shift fades
 * out while zooming in. Trackers at one spot end up in a row centered on it.
 */
export function spreadTrackerPins(
  points: Array<PinPoint>,
  fixedPins: Array<PinPoint> = [],
) {
  const xs = spreadRow(points)
  if (fixedPins.length) moveAsideForFixedPins(points, xs, fixedPins)
  return xs.map((x, index) => Math.round(x - points[index].x))
}

/** Moves the spread trackers, in place, to the nearest spots that fixed pins leave free. */
function moveAsideForFixedPins(
  points: Array<PinPoint>,
  xs: Array<number>,
  fixedPins: Array<PinPoint>,
) {
  const trackers = points.map((point, index) => {
    const target = { x: xs[index], y: point.y }
    // Among tightly packed jobs a free spot can be far away, where the pin would mislead more
    // than an overlap does.
    const avoidsFixed =
      Math.abs(nearestFreeX(point, fixedPins) - point.x) <= gpsMaxFixedPinShift
    const distance = Math.min(
      ...fixedPins.map((pin) =>
        blockedRange(pin, point.y) ? Math.abs(pin.x - target.x) : Infinity,
      ),
    )
    return { index, target, avoidsFixed, distance }
  })
  // The closest tracker takes the spot beside a fixed pin and the rest line up outward from it.
  trackers.sort((a, b) => a.distance - b.distance || a.index - b.index)
  const placed: Array<PinPoint> = []
  for (const { index, target, avoidsFixed } of trackers) {
    xs[index] = nearestFreeX(
      target,
      avoidsFixed ? [...fixedPins, ...placed] : placed,
    )
    placed.push({ x: xs[index], y: target.y })
  }
}

/** Positions that separate trackers from each other in their left-to-right order. */
function spreadRow(points: Array<PinPoint>) {
  const xs = points.map((point) => point.x)
  const order = points.map((_, index) => index)
  order.sort((a, b) => points[a].x - points[b].x || a - b)
  // Each pass separates every overlapping pair; long rows need several passes to settle.
  for (let pass = 0; pass < 100; pass++) {
    let largestShift = 0
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const left = order[i]
        const right = order[j]
        const dy = points[right].y - points[left].y
        if (Math.abs(dy) >= gpsPinSpacing) continue
        const needed = Math.sqrt(gpsPinSpacing ** 2 - dy ** 2)
        const shift = (needed - (xs[right] - xs[left])) / 2
        if (shift <= 0) continue
        xs[left] -= shift
        xs[right] += shift
        largestShift = Math.max(largestShift, shift)
      }
    }
    if (largestShift < 0.5) break
  }
  return xs
}

/** Trackers whose latest battery report is at or below this percentage need charging. */
export const gpsLowBatteryPercent = 20
/** Below this level a tracker may switch off before the next shift, so it is shown in red. */
export const gpsCriticalBatteryPercent = 10
/**
 * The dashboard reads at most this many of the most depleted trackers and shows as many as fit in
 * one row. Keep in step with the row breakpoints in the dashboard battery widget.
 */
export const gpsBatteryListLimit = 6

export function isGpsBatteryCritical(percent: number) {
  return percent < gpsCriticalBatteryPercent
}

export type GpsBatteryState = 'critical' | 'low' | 'charged'

/** Dashboard state for a reported charge: critical below 10%, low up to 20%, otherwise charged. */
export function gpsBatteryState(percent: number): GpsBatteryState {
  if (isGpsBatteryCritical(percent)) return 'critical'
  if (percent <= gpsLowBatteryPercent) return 'low'
  return 'charged'
}
