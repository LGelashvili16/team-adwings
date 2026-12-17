/**
 * Client-safe rate-policy rules shared by the payroll calculation, the rates page and
 * the employee salary page. Kept free of Zod and server imports so both sides reuse it.
 */

import type { TravelPlanRules } from '#/features/gps/gps-travel.rules'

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

/**
 * The GPS job counter's own rules. GPS time inside a job zone is priced like clock-in time: base
 * rate in its daytime band, its own evening and night premiums, one rest-day premium, plus a paid
 * allowance once per stay (overlapping zones count as one stay, and a job at most once a day). The bands are independent of the clock-in bands.
 */
export type GpsRateRules = {
  bands: RateBands
  eveningPercent: number
  nightPercent: number
  restDayPercent: number
  allowanceMinutes: number
}

/**
 * Paid GPS travel of a job vehicle's crew (docs/gps/gps-travel-pay-tasks.md, added 2026-12-16). A
 * leg pays min(actual, planned) time at the flat base hourly rate. The planned time is the road
 * route's drive time, or the road distance at the city and highway speeds when no route is known.
 * On by default (decision 9); HR can turn it off from a start month.
 */
export type GpsTravelRateRules = TravelPlanRules & { enabled: boolean }

/**
 * Business trips (docs/business-trips/business-trips-tasks.md, added 2026-12-17): the daily money a
 * new trip starts with, which HR can still change per trip, and the percentage of the day pay
 * paid for a trip day that is a rest day (decision 2). The 8 hour trip day itself is fixed.
 */
export type BusinessTripRateRules = {
  /** Daily money per person per trip day in tetri, copied into each new trip; 3000 = 30 GEL. */
  dailyAllowanceMinor: number
  /** Day pay of a trip day that falls on the person's rest day, as a percentage of the base; 130 = +30%. */
  restDayPercent: number
}

/** Every adjustable payroll multiplier, band edge and allowance. Percentages are of the base rate. */
export type RateRules = {
  bands: RateBands
  eveningPercent: number
  nightPercent: number
  hourlyRestDayPercent: number
  fixedRestDayBonusPercent: number
  /** Percentage of a fixed salary's hourly equivalent paid for approved overtime on a scheduled day. */
  fixedOvertimePercent: number
  fixedRestDayBasis: FixedRestDayBasis
  gps: GpsRateRules
  gpsTravel: GpsTravelRateRules
  businessTrip: BusinessTripRateRules
  daytimeAllowanceMinutes: number
  shortRestDayMinutes: number
  /**
   * Review limit: a GPS job visit longer than this many minutes is flagged for HR, for example a
   * tracker left in the zone overnight. It never changes the recorded or priced time.
   */
  gpsLongVisitMinutes: number
}

/**
 * Rules confirmed on 2026-11-27 and applied before rates became configurable. Months without
 * a saved version use these values. GPS defaults mirror the clock-in rules since 2026-12-10, when
 * GPS stopped using one flat multiplier.
 */
export const DEFAULT_PAYROLL_RATE_RULES: RateRules = {
  bands: { daytimeStart: '10:00', eveningStart: '21:00', nightStart: '00:00' },
  eveningPercent: 110,
  nightPercent: 130,
  hourlyRestDayPercent: 130,
  fixedRestDayBonusPercent: 130,
  fixedOvertimePercent: 100,
  fixedRestDayBasis: 'day',
  gps: {
    bands: {
      daytimeStart: '10:00',
      eveningStart: '21:00',
      nightStart: '00:00',
    },
    eveningPercent: 110,
    nightPercent: 130,
    restDayPercent: 130,
    allowanceMinutes: 20,
  },
  // Decisions 7 and 9 of the travel task list: on, 65 km/h in Tbilisi, 100 km/h outside, no buffer.
  gpsTravel: {
    enabled: true,
    citySpeedKmh: 65,
    highwaySpeedKmh: 100,
    bufferMinutes: 0,
    roadFactorPercent: 130,
    reviewThresholdMinutes: 60,
  },
  // Business trip decisions 2 and 4: 30 GEL a day, rest days +30%.
  businessTrip: { dailyAllowanceMinor: 3000, restDayPercent: 130 },
  daytimeAllowanceMinutes: 120,
  shortRestDayMinutes: 240,
  gpsLongVisitMinutes: 720,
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

/**
 * A rule set as stored in `jsonb`. Versions saved before a field existed do not contain it:
 * the fixed rest-day basis arrived on 2026-12-08, and before 2026-12-10 GPS had one flat
 * `gpsPercent` with a top-level `gpsAllowanceMinutes` instead of its own `gps` rules.
 */
export type StoredRateRules = Omit<
  RateRules,
  | 'fixedRestDayBasis'
  | 'fixedOvertimePercent'
  | 'gps'
  | 'gpsTravel'
  | 'businessTrip'
  | 'gpsLongVisitMinutes'
> & {
  fixedRestDayBasis?: FixedRestDayBasis
  /** Added 2026-12-12; older versions read as 100%. */
  fixedOvertimePercent?: number
  gps?: GpsRateRules
  gpsPercent?: number
  gpsAllowanceMinutes?: number
  /** Added 2026-12-14; older versions read as 12 hours. */
  gpsLongVisitMinutes?: number
  /** Added 2026-12-16; older versions read as the default rules, with travel on (decision 9). */
  gpsTravel?: GpsTravelRateRules
  /** Added 2026-12-17; older versions read as 30 GEL a day and 130% on rest days. */
  businessTrip?: BusinessTripRateRules
}

/**
 * Fills fields added after a version was saved. A missing basis reads as `day`, the only method
 * before it existed. Missing GPS rules mirror that version's clock-in bands and premiums, keeping
 * its saved GPS allowance, so the GPS counter follows the same day parts as ordinary work.
 */
export function normalizeStoredRateRules(rules: StoredRateRules): RateRules {
  return {
    bands: rules.bands,
    eveningPercent: rules.eveningPercent,
    nightPercent: rules.nightPercent,
    hourlyRestDayPercent: rules.hourlyRestDayPercent,
    fixedRestDayBonusPercent: rules.fixedRestDayBonusPercent,
    fixedOvertimePercent:
      rules.fixedOvertimePercent ??
      DEFAULT_PAYROLL_RATE_RULES.fixedOvertimePercent,
    fixedRestDayBasis: rules.fixedRestDayBasis ?? 'day',
    gps: rules.gps ?? {
      bands: { ...rules.bands },
      eveningPercent: rules.eveningPercent,
      nightPercent: rules.nightPercent,
      restDayPercent: rules.hourlyRestDayPercent,
      allowanceMinutes:
        rules.gpsAllowanceMinutes ??
        DEFAULT_PAYROLL_RATE_RULES.gps.allowanceMinutes,
    },
    daytimeAllowanceMinutes: rules.daytimeAllowanceMinutes,
    shortRestDayMinutes: rules.shortRestDayMinutes,
    gpsLongVisitMinutes:
      rules.gpsLongVisitMinutes ??
      DEFAULT_PAYROLL_RATE_RULES.gpsLongVisitMinutes,
    gpsTravel: rules.gpsTravel ?? { ...DEFAULT_PAYROLL_RATE_RULES.gpsTravel },
    businessTrip: rules.businessTrip ?? {
      ...DEFAULT_PAYROLL_RATE_RULES.businessTrip,
    },
  }
}

const gpsTravelKeys = [
  'enabled',
  'citySpeedKmh',
  'highwaySpeedKmh',
  'bufferMinutes',
  'roadFactorPercent',
  'reviewThresholdMinutes',
] as const satisfies readonly (keyof GpsTravelRateRules)[]

const businessTripKeys = [
  'dailyAllowanceMinor',
  'restDayPercent',
] as const satisfies readonly (keyof BusinessTripRateRules)[]

const ruleNumberKeys = [
  'eveningPercent',
  'nightPercent',
  'hourlyRestDayPercent',
  'fixedRestDayBonusPercent',
  'fixedOvertimePercent',
  'daytimeAllowanceMinutes',
  'shortRestDayMinutes',
  'gpsLongVisitMinutes',
] as const satisfies readonly (keyof Omit<
  RateRules,
  'bands' | 'fixedRestDayBasis' | 'gps' | 'gpsTravel' | 'businessTrip'
>)[]

const gpsNumberKeys = [
  'eveningPercent',
  'nightPercent',
  'restDayPercent',
  'allowanceMinutes',
] as const satisfies readonly (keyof Omit<GpsRateRules, 'bands'>)[]

function bandsEqual(left: RateBands, right: RateBands) {
  return (
    left.daytimeStart === right.daytimeStart &&
    left.eveningStart === right.eveningStart &&
    left.nightStart === right.nightStart
  )
}

/**
 * Compares every rule field by value. Key order is ignored on purpose: PostgreSQL `jsonb`
 * returns stored objects with its own key order, so serialized comparisons would never match.
 */
export function rateRulesEqual(left: RateRules, right: RateRules) {
  return (
    bandsEqual(left.bands, right.bands) &&
    bandsEqual(left.gps.bands, right.gps.bands) &&
    left.fixedRestDayBasis === right.fixedRestDayBasis &&
    ruleNumberKeys.every((key) => left[key] === right[key]) &&
    gpsNumberKeys.every((key) => left.gps[key] === right.gps[key]) &&
    gpsTravelKeys.every(
      (key) => left.gpsTravel[key] === right.gpsTravel[key],
    ) &&
    businessTripKeys.every(
      (key) => left.businessTrip[key] === right.businessTrip[key],
    )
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
