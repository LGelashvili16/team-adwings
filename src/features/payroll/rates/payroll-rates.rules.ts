/**
 * Client-safe rate-policy rules shared by the payroll calculation, the rates page and
 * the employee salary page. Kept free of Zod and server imports so both sides reuse it.
 */

export type HourlyBandName = 'daytime' | 'evening' | 'night'

/**
 * How a fixed-salary rest-day bonus is priced. `day`: one daily rate (monthly salary divided by
 * scheduled working days) for any work that day, counted automatically. `hour`: the hourly rate
 * (monthly salary divided by the month's scheduled hours) for each hour worked, counted only once
 * HR or an administrator approves it.
 */
export type FixedRestDayBasis = 'day' | 'hour'
export const fixedRestDayBases = [
  'day',
  'hour',
] as const satisfies readonly FixedRestDayBasis[]

export type RateBands = {
  daytimeStart: string
  eveningStart: string
  nightStart: string
}

/** Every adjustable payroll multiplier, band edge and allowance. Percentages are of the base rate. */
export type RateRules = {
  bands: RateBands
  eveningPercent: number
  nightPercent: number
  hourlyRestDayPercent: number
  fixedRestDayBonusPercent: number
  fixedRestDayBasis: FixedRestDayBasis
  gpsPercent: number
  gpsAllowanceMinutes: number
  daytimeAllowanceMinutes: number
  shortRestDayMinutes: number
}

/**
 * Rules confirmed on 2026-11-27 and applied before rates became configurable. Months without
 * a saved version use these values, so historical calculations and their review hashes stay unchanged.
 */
export const DEFAULT_PAYROLL_RATE_RULES: RateRules = {
  bands: { daytimeStart: '10:00', eveningStart: '21:00', nightStart: '00:00' },
  eveningPercent: 110,
  nightPercent: 130,
  hourlyRestDayPercent: 130,
  fixedRestDayBonusPercent: 130,
  fixedRestDayBasis: 'day',
  gpsPercent: 130,
  gpsAllowanceMinutes: 20,
  daytimeAllowanceMinutes: 120,
  shortRestDayMinutes: 240,
}

const DAY_MINUTES = 24 * 60

/** Minutes after local midnight for an `HH:MM` value; NaN when malformed. */
export function parseClock(clock: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(clock)
  if (!match) return Number.NaN
  return Number(match[1]) * 60 + Number(match[2])
}

function clockwiseMinutes(from: number, to: number) {
  return (to - from + DAY_MINUTES) % DAY_MINUTES
}

/** Clockwise lengths of the daytime, evening and night bands; null when a clock is malformed. */
export function bandLengthsMinutes(bands: RateBands) {
  const daytime = parseClock(bands.daytimeStart)
  const evening = parseClock(bands.eveningStart)
  const night = parseClock(bands.nightStart)
  if ([daytime, evening, night].some(Number.isNaN)) return null
  return {
    daytime: clockwiseMinutes(daytime, evening),
    evening: clockwiseMinutes(evening, night),
    night: clockwiseMinutes(night, daytime),
  }
}

/** Band that contains a local minute of the day. Bands include their start and exclude their end. */
export function bandAtLocalMinute(
  bands: RateBands,
  minuteOfDay: number,
): HourlyBandName {
  const daytime = parseClock(bands.daytimeStart)
  const evening = parseClock(bands.eveningStart)
  const fromDaytime = clockwiseMinutes(daytime, minuteOfDay)
  if (fromDaytime < clockwiseMinutes(daytime, evening)) return 'daytime'
  if (fromDaytime < clockwiseMinutes(daytime, parseClock(bands.nightStart)))
    return 'evening'
  return 'night'
}

/** Local minutes of the day where pay can change: every band edge plus midnight, which changes the work date. */
export function bandBoundaryMinutes(bands: RateBands) {
  return [
    ...new Set([
      0,
      parseClock(bands.daytimeStart),
      parseClock(bands.eveningStart),
      parseClock(bands.nightStart),
    ]),
  ].sort((a, b) => a - b)
}

/** `HH:MM-HH:MM` label for one band, using `00:00` rather than `24:00` for midnight. */
export function bandWindowLabel(bands: RateBands, band: HourlyBandName) {
  const ranges = {
    daytime: [bands.daytimeStart, bands.eveningStart],
    evening: [bands.eveningStart, bands.nightStart],
    night: [bands.nightStart, bands.daytimeStart],
  } as const
  const [from, to] = ranges[band]
  return `${from}-${to}`
}

/** `+10%` style premium label; 100% reads as the plain base rate. */
export function premiumLabel(percent: number) {
  return percent === 100 ? '1.0x' : `+${percent - 100}%`
}

/** `1.30` style multiplier used in formula explanations. */
export function multiplierLabel(percent: number) {
  return (percent / 100).toFixed(2)
}

/** A rule set as stored in `jsonb`: versions saved before a field existed do not contain it. */
export type StoredRateRules = Omit<RateRules, 'fixedRestDayBasis'> & {
  fixedRestDayBasis?: FixedRestDayBasis
}

/**
 * Fills fields added after a version was saved. Versions stored before the hourly rest-day basis
 * existed were priced per day, so a missing basis reads as `day`.
 */
export function normalizeStoredRateRules(rules: StoredRateRules): RateRules {
  return { ...rules, fixedRestDayBasis: rules.fixedRestDayBasis ?? 'day' }
}

const ruleNumberKeys = [
  'eveningPercent',
  'nightPercent',
  'hourlyRestDayPercent',
  'fixedRestDayBonusPercent',
  'gpsPercent',
  'gpsAllowanceMinutes',
  'daytimeAllowanceMinutes',
  'shortRestDayMinutes',
] as const satisfies readonly (keyof Omit<
  RateRules,
  'bands' | 'fixedRestDayBasis'
>)[]

/**
 * Compares every rule field by value. Key order is ignored on purpose: PostgreSQL `jsonb`
 * returns stored objects with its own key order, so serialized comparisons would never match.
 */
export function rateRulesEqual(left: RateRules, right: RateRules) {
  return (
    left.bands.daytimeStart === right.bands.daytimeStart &&
    left.bands.eveningStart === right.bands.eveningStart &&
    left.bands.nightStart === right.bands.nightStart &&
    left.fixedRestDayBasis === right.fixedRestDayBasis &&
    ruleNumberKeys.every((key) => left[key] === right[key])
  )
}

/** One saved rate version as the calculation sees it. `effectiveMonth` is `YYYY-MM`. */
export type RateVersionPoint = {
  version: number
  effectiveMonth: string
  rules: RateRules
}

/**
 * Rules for an earning month: the latest-starting active version on or before it, the highest
 * version winning a same-month tie. Falls back to the defaults when nothing applies yet.
 */
export function resolveRateRulesForMonth(
  timeline: readonly RateVersionPoint[],
  month: string,
): { rules: RateRules; version: number | null } {
  let winner: RateVersionPoint | null = null
  for (const point of timeline) {
    if (point.effectiveMonth > month) continue
    if (
      !winner ||
      point.effectiveMonth > winner.effectiveMonth ||
      (point.effectiveMonth === winner.effectiveMonth &&
        point.version > winner.version)
    )
      winner = point
  }
  return winner
    ? { rules: winner.rules, version: winner.version }
    : { rules: DEFAULT_PAYROLL_RATE_RULES, version: null }
}

/** Earliest month a change may start in: the current month while none of its pay is issued, otherwise next month. */
export function earliestRateMonth(
  currentMonth: string,
  currentMonthPaid: boolean,
) {
  return currentMonthPaid ? nextMonth(currentMonth) : currentMonth
}

export function nextMonth(month: string) {
  const [year, value] = month.split('-').map(Number)
  return value === 12
    ? `${year + 1}-01`
    : `${year}-${String(value + 1).padStart(2, '0')}`
}
