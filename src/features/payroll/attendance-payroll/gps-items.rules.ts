import { bandAtLocalMinute } from '../rates/payroll-rates.rules'
import { resolveSalaryTermOnDate } from './effective-terms.rules'
import { findClockInOverlaps } from './gps-clock-in-overlap.rules'
import { isCountedGpsItem } from './gps-counted.rules'
import { splitIntervalByLocalBands } from './hourly-bands.rules'
import { getLocalParts } from './local-time.rules'
import { calculateHourlySegmentMinor } from './pay-amounts.rules'
import { applyDecision, hashSource } from './review-decision.rules'
import type {
  AttendancePayrollFlag,
  AttendancePayrollItem,
  HourlyBandKind,
  HourlyBandSegment,
} from '../attendance-payroll.types'
import type { HourlyBandName } from '../rates/payroll-rates.rules'
import type {
  AttendanceSessionInput,
  GpsJobVisitPayrollInput,
} from './evaluation.types'
import type { UtcInterval } from './intervals.rules'
import type { MonthContext } from './month-context.rules'

export type GpsVisitItems = {
  items: AttendancePayrollItem[]
  itemByVisitId: Map<string, AttendancePayrollItem>
  /** Zone intervals of approved visits; overlapping clock-in time is not paid again. */
  countedIntervals: UtcInterval[]
  firstHalfMinor: number
  firstHalfSeconds: number
}

/** GPS visits in entry order, so the once-per-job-per-day allowance goes to the earliest completed visit. */
export function sortGpsVisits(visits: readonly GpsJobVisitPayrollInput[]) {
  return [...visits].sort(
    (a, b) =>
      a.confirmedEntryAt.getTime() - b.confirmedEntryAt.getTime() ||
      a.visitId.localeCompare(b.visitId),
  )
}

/**
 * Prices every GPS job visit as the separate GPS counter: time inside the zone is split at the
 * GPS bands like clock-in time (base rate by day, its own evening and night premiums, one
 * rest-day premium), and a completed visit adds the paid allowance once per job per day.
 *
 * Every item waits for a reviewer. Until it is approved or adjusted it is only a reference. Once
 * counted, its zone interval replaces the overlapping clock-in time and the rest is added, so
 * each second is paid by exactly one counter.
 */
export function buildGpsVisitItems(
  ctx: MonthContext,
  sortedVisits: readonly GpsJobVisitPayrollInput[],
  clockInSessions: readonly AttendanceSessionInput[],
): GpsVisitItems {
  const result: GpsVisitItems = {
    items: [],
    itemByVisitId: new Map(),
    countedIntervals: [],
    firstHalfMinor: 0,
    firstHalfSeconds: 0,
  }
  const allowanceGranted = new Set<string>()
  const gpsRules = ctx.rates.gps

  for (const visit of sortedVisits) {
    const termOnDay = resolveSalaryTermOnDate(
      ctx.input.salaryTerms,
      visit.workDate,
    )
    if (!termOnDay || termOnDay.kind !== 'hourly') continue
    if (visit.workDate < ctx.start || visit.workDate > ctx.end) continue

    const allowanceKey = `${visit.jobId}:${visit.workDate}`
    const grantAllowance =
      visit.status === 'completed' && !allowanceGranted.has(allowanceKey)
    if (grantAllowance) allowanceGranted.add(allowanceKey)

    const segments = priceGpsVisit(
      ctx,
      visit,
      termOnDay.amountMinor,
      grantAllowance ? gpsRules.allowanceMinutes * 60 : 0,
    )
    const payableSeconds = segments.reduce((sum, seg) => sum + seg.seconds, 0)
    const flags: AttendancePayrollFlag[] =
      visit.status === 'completed' ? [] : ['gps_uncertain_visit']
    // Only a review hint: a tracker left in the zone overnight keeps a visit running, and the
    // reviewer decides how much of it was work. The recorded and priced time stay unchanged.
    if (visit.onSiteSeconds > ctx.rates.gpsLongVisitMinutes * 60)
      flags.push('gps_long_visit')
    const itemKey = `gps_job_earning:${visit.visitId}`
    const overlap = findClockInOverlaps(visit, clockInSessions)

    const decided = applyDecision(
      {
        itemKey,
        itemKind: 'gps_job_earning',
        date: visit.workDate,
        title: `GPS სამუშაო · ${visit.jobTitle} (${visit.workDate})`,
        note:
          visit.note ||
          `GPS ობიექტზე მუშაობა (${visit.jobTitle}, ${visit.workDate})`,
        sourceHash: hashSource({
          kind: 'gps_job_earning',
          visitId: visit.visitId,
          jobId: visit.jobId,
          workDate: visit.workDate,
          confirmedEntryAt: visit.confirmedEntryAt.toISOString(),
          confirmedExitAt: visit.confirmedExitAt?.toISOString() ?? null,
          status: visit.status,
          rateMinor: termOnDay.amountMinor,
          // An approval replaces exactly this clock-in time, so a correction to it reopens review.
          clockIn: overlap.overlappingSessions.map((session) => [
            session.id,
            session.startedAt,
            session.endedAt,
          ]),
          // Band seconds and multipliers change whenever the GPS rules or the schedule change.
          segments: segments.map((seg) => ({
            date: seg.date,
            band: seg.band,
            seconds: seg.seconds,
            multiplierPercent: seg.multiplierPercent,
          })),
        }),
        calculatedSeconds: payableSeconds,
        calculatedAmountMinor: segments.reduce(
          (sum, seg) => sum + seg.amountMinor,
          0,
        ),
        flags,
        stage: 'salary',
        formula: {
          hourlyRateMinor: termOnDay.amountMinor,
          allowanceMinutes: grantAllowance ? gpsRules.allowanceMinutes : 0,
          jobId: visit.jobId,
          jobTitle: visit.jobTitle,
          visitId: visit.visitId,
          confirmedEntryAt: visit.confirmedEntryAt.toISOString(),
          confirmedExitAt: visit.confirmedExitAt?.toISOString() ?? null,
          onSiteSeconds: visit.onSiteSeconds,
          ...overlap,
          segments,
        },
      },
      ctx.input.decisionsByKey.get(itemKey) ?? null,
    )

    // Without a current decision the item waits for review, even when it has no warning flags.
    const item: AttendancePayrollItem =
      decided.reviewStatus === 'ready'
        ? { ...decided, reviewStatus: 'needs_review' }
        : decided

    result.itemByVisitId.set(visit.visitId, item)
    result.items.push(item)
    if (isCountedGpsItem(item) && visit.confirmedExitAt) {
      result.countedIntervals.push({
        startMs: visit.confirmedEntryAt.getTime(),
        endMs: visit.confirmedExitAt.getTime(),
      })
      if (item.date <= ctx.firstHalfCutoff) {
        result.firstHalfMinor += item.effectiveAmountMinor ?? 0
        result.firstHalfSeconds += item.effectiveSeconds ?? 0
      }
    }
  }
  return result
}

/**
 * Splits one visit's confirmed zone time at the GPS band edges and local midnight. A slice on a
 * scheduled rest day uses the single GPS rest-day premium instead of its band. The allowance is
 * priced like the minute the crew left the zone, in its own segment so reviewers can see it.
 */
function priceGpsVisit(
  ctx: MonthContext,
  visit: GpsJobVisitPayrollInput,
  rateMinor: number,
  allowanceSeconds: number,
): HourlyBandSegment[] {
  if (!visit.confirmedExitAt) return []
  const gpsRules = ctx.rates.gps
  const timezone = visit.timezone ?? ctx.input.timezone
  const priced = (date: string, band: HourlyBandName) => {
    if (ctx.scheduleByDate.get(date)?.kind === 'day_off')
      return { band: 'rest_day' as const, percent: gpsRules.restDayPercent }
    const percent =
      band === 'evening'
        ? gpsRules.eveningPercent
        : band === 'night'
          ? gpsRules.nightPercent
          : 100
    return { band, percent }
  }

  const merged = new Map<string, HourlyBandSegment>()
  const add = (
    date: string,
    band: HourlyBandKind,
    percent: number,
    seconds: number,
  ) => {
    if (seconds <= 0) return
    const key = `${date}:${band}:${percent}`
    const current = merged.get(key)
    merged.set(key, {
      date,
      band,
      multiplierPercent: percent,
      rateMinor,
      seconds: (current?.seconds ?? 0) + seconds,
      amountMinor: 0,
      sessionIds: [],
    })
  }

  const slices = splitIntervalByLocalBands(
    visit.confirmedEntryAt.getTime(),
    visit.confirmedExitAt.getTime(),
    ctx.monthStartMs,
    ctx.nextMonthStartMs,
    timezone,
    gpsRules.bands,
  )
  for (const slice of slices) {
    const { band, percent } = priced(slice.date, slice.band)
    add(slice.date, band, percent, slice.seconds)
  }

  if (allowanceSeconds > 0) {
    const exit = getLocalParts(visit.confirmedExitAt.getTime(), timezone)
    const { percent } = priced(
      exit.date,
      bandAtLocalMinute(gpsRules.bands, exit.hour * 60 + exit.minute),
    )
    add(exit.date, 'gps_allowance', percent, allowanceSeconds)
  }

  return [...merged.values()].map((segment) => ({
    ...segment,
    amountMinor: calculateHourlySegmentMinor(
      rateMinor,
      segment.seconds,
      segment.multiplierPercent,
    ),
  }))
}
