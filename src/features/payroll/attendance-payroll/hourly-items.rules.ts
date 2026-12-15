import { premiumLabel } from '../rates/payroll-rates.rules'
import {
  isDateWithinEmployment,
  resolveSalaryTermOnDate,
  scheduledDurationSeconds,
} from './effective-terms.rules'
import { collectHourlyDayBuckets } from './hourly-day-buckets.rules'
import { calculateHourlySegmentMinor } from './pay-amounts.rules'
import { applyDecision, hashSource } from './review-decision.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type {
  AttendancePayrollFlag,
  AttendancePayrollItem,
  HourlyBandKind,
  HourlyBandSegment,
} from '../attendance-payroll.types'
import type { AttendanceSessionInput } from './evaluation.types'
import type { HourlyDayBucket } from './hourly-day-buckets.rules'
import type { UtcInterval } from './intervals.rules'
import type { MonthContext } from './month-context.rules'

export type HourlyEarningItems = {
  items: AttendancePayrollItem[]
  /** Dates priced as hourly work, even when they produced no item. */
  processedDates: Set<string>
  firstHalfMinor: number
  firstHalfSeconds: number
}

/**
 * One hourly earning item per local work date, priced by band without stacking premiums. Time
 * inside an approved GPS visit is left out because the GPS item pays it.
 */
export function buildHourlyEarningItems(
  ctx: MonthContext,
  sessions: readonly AttendanceSessionInput[],
  approvedGpsIntervals: readonly UtcInterval[],
): HourlyEarningItems {
  const result: HourlyEarningItems = {
    items: [],
    processedDates: new Set(),
    firstHalfMinor: 0,
    firstHalfSeconds: 0,
  }
  const buckets = collectHourlyDayBuckets(ctx, sessions, approvedGpsIntervals)

  for (const date of [...buckets.keys()].sort()) {
    const bucket = buckets.get(date)
    if (!bucket) continue
    if (!isDateWithinEmployment(ctx.input.employmentPeriods, date)) continue
    const termOnDay = resolveSalaryTermOnDate(ctx.input.salaryTerms, date)
    if (!termOnDay || termOnDay.kind !== 'hourly') continue
    result.processedDates.add(date)

    const daySchedule = ctx.scheduleByDate.get(date)
    const flags: AttendancePayrollFlag[] = []
    if (bucket.incompleteSessionIds.length > 0)
      flags.push('incomplete_attendance')
    if (bucket.uncountedSessionIds.length > 0)
      flags.push('forgotten_session_uncounted')
    if (bucket.needsCheckSessionIds.length > 0)
      flags.push('attendance_needs_check')
    if (
      !daySchedule ||
      daySchedule.kind === 'unknown_history' ||
      daySchedule.kind === 'unconfigured'
    ) {
      flags.push('schedule_unknown')
    }

    const segments = priceHourlyDay(
      ctx,
      date,
      bucket,
      daySchedule,
      termOnDay.amountMinor,
    )
    if (segments.some((segment) => segment.band === 'daytime_excess'))
      flags.push('excess_daytime_hours')

    const totalSeconds = segments.reduce((sum, seg) => sum + seg.seconds, 0)
    if (totalSeconds === 0 && flags.length === 0) continue

    const isRestDay = daySchedule?.kind === 'day_off'
    const itemKey = `hourly_earning:${date}`
    const decided = applyDecision(
      {
        itemKey,
        itemKind: 'hourly_earning',
        date,
        title: isRestDay
          ? `საათობრივი ანაზღაურება · დასვენების დღე (${date})`
          : `საათობრივი ანაზღაურება (${date})`,
        note: isRestDay
          ? `დასვენების დღის საათობრივი მუშაობა ${premiumLabel(ctx.rates.hourlyRestDayPercent)} (${date})`
          : `საათობრივი დარიცხვა (${date})`,
        sourceHash: hashSource({
          kind: 'hourly_earning',
          date,
          rateMinor: termOnDay.amountMinor,
          scheduleKind: daySchedule?.kind ?? 'unknown',
          scheduleHours: daySchedule?.hours ?? null,
          // Band seconds and multipliers already change whenever the applicable rates change.
          segments: segments.map((s) => ({
            band: s.band,
            seconds: s.seconds,
            multiplierPercent: s.multiplierPercent,
          })),
          incompleteSessionIds: bucket.incompleteSessionIds,
          // Added only when present, so decisions saved before this check stay valid.
          ...(bucket.needsCheckSessionIds.length > 0
            ? { needsCheckSessionIds: bucket.needsCheckSessionIds }
            : {}),
          ...(bucket.carvedGpsSeconds > 0
            ? { carvedGpsSeconds: bucket.carvedGpsSeconds }
            : {}),
        }),
        calculatedSeconds: totalSeconds,
        calculatedAmountMinor: segments.reduce(
          (sum, seg) => sum + seg.amountMinor,
          0,
        ),
        flags,
        stage: 'salary',
        formula: {
          hourlyRateMinor: termOnDay.amountMinor,
          sessionIds: [...bucket.allSessionIds],
          ...(bucket.carvedGpsSeconds > 0
            ? { carvedGpsSeconds: bucket.carvedGpsSeconds }
            : {}),
          segments,
        },
      },
      ctx.input.decisionsByKey.get(itemKey) ?? null,
    )
    result.items.push(decided)

    if (decided.reviewStatus !== 'voided' && date <= ctx.firstHalfCutoff) {
      result.firstHalfMinor += decided.effectiveAmountMinor ?? 0
      result.firstHalfSeconds += decided.effectiveSeconds ?? 0
    }
  }
  return result
}

/**
 * Prices one date. Rest days use a single rest-day multiplier for every hour. Working days pay
 * daytime at the base rate up to the scheduled shift plus the allowance; the excess stays at the
 * base rate but is flagged for review. Evening and night use their own multipliers.
 */
function priceHourlyDay(
  ctx: MonthContext,
  date: string,
  bucket: HourlyDayBucket,
  daySchedule: EmployeeScheduleDay | undefined,
  rateMinor: number,
): HourlyBandSegment[] {
  const sessionIds = [...bucket.allSessionIds]
  const segment = (
    band: HourlyBandKind,
    seconds: number,
    multiplierPercent: number,
  ): HourlyBandSegment => ({
    date,
    band,
    multiplierPercent,
    rateMinor,
    seconds,
    amountMinor: calculateHourlySegmentMinor(
      rateMinor,
      seconds,
      multiplierPercent,
    ),
    sessionIds,
  })
  const secondsIn = (band: string) =>
    bucket.slices
      .filter((slice) => slice.band === band)
      .reduce((sum, slice) => sum + slice.seconds, 0)

  if (daySchedule?.kind === 'day_off') {
    const totalSeconds = bucket.slices.reduce(
      (sum, slice) => sum + slice.seconds,
      0,
    )
    return totalSeconds > 0
      ? [segment('rest_day', totalSeconds, ctx.rates.hourlyRestDayPercent)]
      : []
  }

  const daytimeTotal = secondsIn('daytime')
  const allowance =
    (daySchedule ? scheduledDurationSeconds(daySchedule) : 0) +
    ctx.rates.daytimeAllowanceMinutes * 60
  const isScheduled = daySchedule?.kind === 'scheduled'
  const normalDaytime = isScheduled
    ? Math.min(daytimeTotal, allowance)
    : daytimeTotal
  const excessDaytime = isScheduled ? Math.max(0, daytimeTotal - allowance) : 0

  const candidates: [HourlyBandKind, number, number][] = [
    ['daytime', normalDaytime, 100],
    ['daytime_excess', excessDaytime, 100],
    ['evening', secondsIn('evening'), ctx.rates.eveningPercent],
    ['night', secondsIn('night'), ctx.rates.nightPercent],
  ]
  return candidates
    .filter(([, seconds]) => seconds > 0)
    .map(([band, seconds, percent]) => segment(band, seconds, percent))
}
