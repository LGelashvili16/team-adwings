import {
  bandAtLocalMinute,
  bandBoundaryMinutes,
  DEFAULT_PAYROLL_RATE_RULES,
} from '../rates/payroll-rates.rules'
import {
  addDays,
  getLocalParts,
  localDateTimeToUtcMs,
} from './local-time.rules'
import type { HourlyBandName, RateBands } from '../rates/payroll-rates.rules'

export type BandSlice = { date: string; band: HourlyBandName; seconds: number }

/**
 * Splits one closed UTC interval at the configured local band edges and at local midnight,
 * clamped to the earning month. Each slice belongs to the local date on which it starts.
 */
export function splitIntervalByLocalBands(
  startMs: number,
  endMs: number,
  monthStartMs: number,
  nextMonthStartMs: number,
  timezone: string,
  bands: RateBands = DEFAULT_PAYROLL_RATE_RULES.bands,
): BandSlice[] {
  const clampedStart = Math.max(startMs, monthStartMs)
  const clampedEnd = Math.min(endMs, nextMonthStartMs)
  if (clampedEnd <= clampedStart) return []

  const firstDate = getLocalParts(clampedStart, timezone).date
  const lastDate = getLocalParts(clampedEnd - 1, timezone).date
  const boundaryMinutes = bandBoundaryMinutes(bands)
  const boundaries = new Set<number>([clampedStart, clampedEnd])

  for (
    let cursor = firstDate;
    cursor <= lastDate;
    cursor = addDays(cursor, 1)
  ) {
    for (const minuteOfDay of boundaryMinutes) {
      const boundary = localDateTimeToUtcMs(
        cursor,
        Math.floor(minuteOfDay / 60),
        minuteOfDay % 60,
        0,
        timezone,
      )
      if (boundary > clampedStart && boundary < clampedEnd)
        boundaries.add(boundary)
    }
  }

  const sorted = [...boundaries].sort((a, b) => a - b)
  const slices: BandSlice[] = []
  for (let i = 0; i < sorted.length - 1; i++) {
    const sliceStart = sorted[i]
    const seconds = Math.round((sorted[i + 1] - sliceStart) / 1000)
    if (seconds <= 0) continue
    const local = getLocalParts(sliceStart, timezone)
    slices.push({
      date: local.date,
      band: bandAtLocalMinute(bands, local.hour * 60 + local.minute),
      seconds,
    })
  }
  return slices
}

/** Clock-in bands that earn a premium on top of the base rate. */
export type PremiumBandName = Exclude<HourlyBandName, 'daytime'>

/**
 * Company-local date and premium band of one instant: `evening` from the evening start, `night`
 * from the night start, null in the daytime band. The live clock-in badge uses it; payroll prices
 * whole intervals with `splitIntervalByLocalBands`, which applies the same band edges.
 */
export function premiumTimeAt(
  instantMs: number,
  timezone: string,
  bands: RateBands,
): { date: string; band: PremiumBandName | null } {
  const local = getLocalParts(instantMs, timezone)
  const band = bandAtLocalMinute(bands, local.hour * 60 + local.minute)
  return { date: local.date, band: band === 'daytime' ? null : band }
}
