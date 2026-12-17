import { planTravelLeg } from '#/features/gps/gps-travel.rules'
import {
  isDateWithinEmployment,
  resolveSalaryTermOnDate,
  scheduledDurationSeconds,
} from './effective-terms.rules'
import { findClockInOverlaps } from './gps-clock-in-overlap.rules'
import { isCountedGpsItem } from './gps-counted.rules'
import { keepAsSuggestion } from './held-fixed-items.rules'
import { subtractIntervals } from './intervals.rules'
import { addDays, localDateTimeToUtcMs } from './local-time.rules'
import {
  calculateHourlySegmentMinor,
  calculateMonthlyHourlyRateMinor,
} from './pay-amounts.rules'
import { applyDecision, hashSource } from './review-decision.rules'
import type { TravelPlanFlag } from '#/features/gps/gps-travel.rules'
import type { PayrollAttendanceItemKind } from '#/db/schema/payroll/payroll-attendance.schema'
import type {
  AttendancePayrollFlag,
  AttendancePayrollItem,
  HourlyBandSegment,
} from '../attendance-payroll.types'
import type {
  AttendanceSessionInput,
  GpsTravelLegPayrollInput,
} from './evaluation.types'
import type { UtcInterval } from './intervals.rules'
import type { MonthContext } from './month-context.rules'

export type GpsTravelItems = {
  items: AttendancePayrollItem[]
  /** Approved travel time of hourly pay; overlapping clock-in time is not paid again. */
  countedIntervals: UtcInterval[]
  firstHalfMinor: number
  firstHalfSeconds: number
}

const planFlags: Record<TravelPlanFlag, AttendancePayrollFlag> = {
  over_planned: 'gps_travel_over_planned',
  not_returned: 'gps_travel_not_returned',
  no_distance: 'gps_travel_no_distance',
}

/** Scheduled shift instants around a date; an end at or before the start runs into the next day. */
function scheduledShiftIntervals(
  ctx: MonthContext,
  workDate: string,
  timezone: string,
): UtcInterval[] {
  const intervals: UtcInterval[] = []
  for (const date of [addDays(workDate, -1), workDate, addDays(workDate, 1)]) {
    const day = ctx.scheduleByDate.get(date)
    if (day?.kind !== 'scheduled' || !day.hours) continue
    const [startHour, startMinute] = day.hours.start.split(':').map(Number)
    const [endHour, endMinute] = day.hours.end.split(':').map(Number)
    const zone = day.timezone ?? timezone
    const startMs = localDateTimeToUtcMs(date, startHour, startMinute, 0, zone)
    let endMs = localDateTimeToUtcMs(date, endHour, endMinute, 0, zone)
    if (endMs <= startMs)
      endMs = localDateTimeToUtcMs(
        addDays(date, 1),
        endHour,
        endMinute,
        0,
        zone,
      )
    intervals.push({ startMs, endMs })
  }
  return intervals
}

function seconds(intervals: readonly UtcInterval[]) {
  return Math.round(
    intervals.reduce((sum, piece) => sum + piece.endMs - piece.startMs, 0) /
      1000,
  )
}

/**
 * Paid GPS travel (docs/gps/gps-travel-pay-tasks.md). Each leg the employee's recorded crew earns is
 * planned with the month's travel rules; it pays min(actual, planned) time, placed from the
 * departure, at the flat base hourly rate with no evening, night or rest-day premium. A second
 * leg over the same time (two vehicles) pays only its remaining time.
 *
 * Hourly salaries get a `gps_travel` item that waits for a GPS reviewer; once approved its time
 * replaces the overlapping clock-in time, like GPS zone time, so a forgotten clock-out after the
 * vehicle left is not paid twice. Fixed salaries get a `fixed_gps_travel` suggestion priced at the
 * hourly equivalent, which HR pays as a manual line like the other fixed-salary extras.
 */
export function buildGpsTravelItems(
  ctx: MonthContext,
  legs: readonly GpsTravelLegPayrollInput[],
  clockInSessions: readonly AttendanceSessionInput[],
): GpsTravelItems {
  const result: GpsTravelItems = {
    items: [],
    countedIntervals: [],
    firstHalfMinor: 0,
    firstHalfSeconds: 0,
  }
  const rules = ctx.rates.gpsTravel
  if (!rules.enabled || !ctx.input.employmentConfirmed) return result

  const scheduledMonthSeconds = ctx.input.scheduleDays.reduce(
    (sum, day) => sum + scheduledDurationSeconds(day),
    0,
  )
  const claimed: UtcInterval[] = []
  const sorted = [...legs].sort(
    (a, b) =>
      a.departedAt.getTime() - b.departedAt.getTime() ||
      a.legId.localeCompare(b.legId),
  )

  for (const leg of sorted) {
    if (leg.workDate < ctx.start || leg.workDate > ctx.end) continue
    if (!isDateWithinEmployment(ctx.input.employmentPeriods, leg.workDate))
      continue
    const term = resolveSalaryTermOnDate(ctx.input.salaryTerms, leg.workDate)
    if (!term) continue

    const plan = planTravelLeg({
      from: leg.from,
      to: leg.to,
      straightLineMeters: leg.straightLineMeters,
      overrideMeters: leg.overrideMeters,
      route: leg.route,
      departedAt: leg.departedAt,
      arrivedAt: leg.arrivedAt,
      rules,
    })
    const fixed = term.kind === 'monthly'
    const startMs = leg.departedAt.getTime()
    const endMs = startMs + plan.paidSeconds * 1000
    const timezone = leg.timezone ?? ctx.input.timezone
    // Hourly pay counts travel inside the shift too (decision 8): an approved leg replaces the
    // overlapping clock-in time, so it is still paid once. A fixed salary already pays its shift,
    // so only the part outside the shift is suggested as extra hours.
    const outsideShift = fixed
      ? subtractIntervals(
          startMs,
          endMs,
          scheduledShiftIntervals(ctx, leg.workDate, timezone),
        )
      : {
          remaining: endMs > startMs ? [{ startMs, endMs }] : [],
          subtractedSeconds: 0,
        }
    const paidIntervals = outsideShift.remaining.flatMap(
      (piece) =>
        subtractIntervals(piece.startMs, piece.endMs, claimed).remaining,
    )
    const pricedSeconds = seconds(paidIntervals)
    const flags = plan.flags.map((flag) => planFlags[flag])
    // Nothing left to pay (a fixed-salary drive inside the shift, or time another leg pays). A leg
    // without a distance still shows, so HR can enter one.
    if (pricedSeconds === 0 && !flags.includes('gps_travel_no_distance'))
      continue

    const itemKind: PayrollAttendanceItemKind = fixed
      ? 'fixed_gps_travel'
      : 'gps_travel'
    const rateMinor = fixed
      ? calculateMonthlyHourlyRateMinor(term.amountMinor, scheduledMonthSeconds)
      : term.amountMinor
    const amountMinor = calculateHourlySegmentMinor(
      rateMinor,
      pricedSeconds,
      100,
    )
    const segments: HourlyBandSegment[] =
      pricedSeconds > 0
        ? [
            {
              date: leg.workDate,
              band: 'gps_travel',
              multiplierPercent: 100,
              rateMinor,
              seconds: pricedSeconds,
              amountMinor,
              sessionIds: [],
            },
          ]
        : []
    const overlap = findClockInOverlaps(
      {
        confirmedEntryAt: leg.departedAt,
        confirmedExitAt: new Date(endMs),
      },
      clockInSessions,
      paidIntervals,
    )
    const itemKey = `${itemKind}:${leg.legId}`
    const route = `${leg.fromJobTitle ?? 'ოფისი'} → ${leg.toJobTitle ?? 'ოფისი'}`
    const travel = {
      legId: leg.legId,
      originKind: leg.originKind,
      destinationKind: leg.destinationKind,
      fromJobTitle: leg.fromJobTitle,
      toJobTitle: leg.toJobTitle,
      departedAt: leg.departedAt.toISOString(),
      arrivedAt: leg.arrivedAt?.toISOString() ?? null,
      distanceSource: plan.distanceSource,
      straightLineMeters: leg.straightLineMeters,
      routeMeters: leg.route?.meters ?? null,
      routeProvider: leg.route?.provider ?? null,
      plannedMeters: plan.plannedMeters,
      plannedSeconds: plan.plannedSeconds,
      actualSeconds: plan.actualSeconds,
      paidSeconds: plan.paidSeconds,
      scheduledSeconds: outsideShift.subtractedSeconds,
      officeDistanceJobId: leg.officeDistanceJobId,
      overrideMeters: leg.overrideMeters,
    }

    const decided = applyDecision(
      {
        itemKey,
        itemKind,
        date: leg.workDate,
        title: `GPS გზა · ${route} (${leg.workDate})`,
        note: `GPS გზა: ${route}, ${leg.workDate}`,
        sourceHash: hashSource({
          kind: itemKind,
          legId: leg.legId,
          workDate: leg.workDate,
          departedAt: travel.departedAt,
          arrivedAt: travel.arrivedAt,
          straightLineMeters: leg.straightLineMeters,
          overrideMeters: leg.overrideMeters,
          route: leg.route ? [leg.route.meters, leg.route.seconds] : null,
          plannedMeters: plan.plannedMeters,
          plannedSeconds: plan.plannedSeconds,
          paidSeconds: plan.paidSeconds,
          // A crew correction changes the revision, so an earlier approval is never reused.
          crew: leg.crewVisits.map((crew) => [crew.visitId, crew.revision]),
          rateMinor,
          // Schedule changes and another leg over the same time move the priced intervals.
          paidIntervals: paidIntervals.map((piece) => [
            piece.startMs,
            piece.endMs,
          ]),
          // An approval replaces exactly this clock-in time, so a correction to it reopens review.
          clockIn: overlap.overlappingSessions.map((session) => [
            session.id,
            session.startedAt,
            session.endedAt,
          ]),
        }),
        calculatedSeconds: pricedSeconds,
        calculatedAmountMinor: amountMinor,
        flags,
        stage: 'salary',
        formula: {
          hourlyRateMinor: rateMinor,
          multiplierPercent: 100,
          ...overlap,
          segments,
          travel,
        },
      },
      ctx.input.decisionsByKey.get(itemKey) ?? null,
    )

    if (fixed) {
      result.items.push(keepAsSuggestion(decided))
      claimed.push(...paidIntervals)
      continue
    }
    // Without a current decision the item waits for review, like GPS zone time.
    const item: AttendancePayrollItem =
      decided.reviewStatus === 'ready'
        ? { ...decided, reviewStatus: 'needs_review' }
        : decided
    result.items.push(item)
    // A declined leg claims nothing, so a second vehicle's leg over the same time pays it instead.
    if (item.reviewStatus !== 'voided') claimed.push(...paidIntervals)
    if (isCountedGpsItem(item)) {
      result.countedIntervals.push(...paidIntervals)
      if (item.date <= ctx.firstHalfCutoff) {
        result.firstHalfMinor += item.effectiveAmountMinor ?? 0
        result.firstHalfSeconds += item.effectiveSeconds ?? 0
      }
    }
  }
  return result
}
