import {
  BUSINESS_TRIP_DAY_SECONDS,
  tripDates,
} from '#/features/business-trips/business-trips.rules'
import {
  isDateWithinEmployment,
  resolveSalaryTermOnDate,
  scheduledDurationSeconds,
} from './effective-terms.rules'
import {
  calculateFixedRestDayBonusMinor,
  calculateHourlySegmentMinor,
  calculateMonthlyHourlyRateMinor,
} from './pay-amounts.rules'
import { hashSource } from './review-decision.rules'
import type {
  AttendancePayrollItem,
  BusinessTripDriveFormula,
  BusinessTripFormula,
} from '../attendance-payroll.types'
import type { BusinessTripPayrollInput } from './evaluation.types'
import type { MonthContext } from './month-context.rules'

/**
 * Company-local dates of the month the person spends on any active trip. Clock-in sessions, GPS
 * zone time and GPS travel on these dates are not paid (decisions 1 and 8): the trip pays them.
 */
export function businessTripDatesInMonth(
  trips: readonly BusinessTripPayrollInput[],
  start: string,
  end: string,
): Set<string> {
  const dates = new Set<string>()
  for (const trip of trips) {
    const from = trip.startDate > start ? trip.startDate : start
    const to = trip.endDate < end ? trip.endDate : end
    if (from > to) continue
    for (const date of tripDates(from, to)) dates.add(date)
  }
  return dates
}

/**
 * Business trip pay of one person for the month (docs/business-trips/business-trips-tasks.md).
 * Every trip day inside the month, employment and a salary agreement gives:
 * - hourly salary: a `business_trip_day` item, 8 hours at the base rate, or at the trip rest-day
 *   percentage on a rest day (decisions 1 and 2). It is part of the salary and worked time;
 * - every salary: a `business_trip_pay` item with the daily money (decision 3), the drives paid
 *   on that day at the hourly rate or a fixed salary's hourly equivalent (decision 5), and, for a
 *   fixed salary on a rest day, one day's pay times the rest-day percentage (decision 2). A fixed
 *   salary's working trip days are already paid by the salary.
 * Items are `ready` at once and carry no decision.
 */
export function buildBusinessTripItems(
  ctx: MonthContext,
  trips: readonly BusinessTripPayrollInput[],
): AttendancePayrollItem[] {
  const { input } = ctx
  if (!input.employmentConfirmed || trips.length === 0) return []
  const restDayPercent = ctx.rates.businessTrip.restDayPercent
  const scheduledMonthSeconds = input.scheduleDays.reduce(
    (sum, day) => sum + scheduledDurationSeconds(day),
    0,
  )
  const items: AttendancePayrollItem[] = []

  for (const trip of trips) {
    const from = trip.startDate > ctx.start ? trip.startDate : ctx.start
    const to = trip.endDate < ctx.end ? trip.endDate : ctx.end
    if (from > to) continue
    for (const date of tripDates(from, to)) {
      if (!isDateWithinEmployment(input.employmentPeriods, date)) continue
      const term = resolveSalaryTermOnDate(input.salaryTerms, date)
      if (!term) continue
      const hourly = term.kind === 'hourly'
      const restDay = ctx.scheduleByDate.get(date)?.kind === 'day_off'
      const dayPercent = restDay ? restDayPercent : 100

      const travelRateMinor = hourly
        ? term.amountMinor
        : calculateMonthlyHourlyRateMinor(
            term.amountMinor,
            scheduledMonthSeconds,
          )
      const drives: BusinessTripDriveFormula[] = trip.drives
        .filter((drive) => drive.date === date)
        .map((drive) => ({
          fromLabel: drive.fromLabel,
          toLabel: drive.toLabel,
          meters: drive.meters,
          seconds: drive.seconds,
          source: drive.source,
          amountMinor: calculateHourlySegmentMinor(
            travelRateMinor,
            drive.seconds,
            100,
          ),
        }))
      const travelSeconds = drives.reduce(
        (sum, drive) => sum + drive.seconds,
        0,
      )
      const travelAmountMinor = drives.reduce(
        (sum, drive) => sum + drive.amountMinor,
        0,
      )
      // A fixed salary already pays its working days; a rest day is paid on top (decision 2).
      const restDayPayMinor =
        !hourly && restDay
          ? calculateFixedRestDayBonusMinor(
              term.amountMinor,
              ctx.scheduledWorkingDays,
              restDayPercent,
            )
          : 0
      const formula: BusinessTripFormula = {
        tripId: trip.tripId,
        title: trip.title,
        restDay,
        dayPercent,
        restDayPayMinor,
        dailyAllowanceMinor: trip.dailyAllowanceMinor,
        travelRateMinor,
        travelSeconds,
        travelAmountMinor,
        drives,
      }

      if (hourly) {
        const dayAmountMinor = calculateHourlySegmentMinor(
          term.amountMinor,
          BUSINESS_TRIP_DAY_SECONDS,
          dayPercent,
        )
        items.push(
          automaticItem({
            itemKind: 'business_trip_day',
            key: `business_trip_day:${trip.tripId}:${date}`,
            date,
            title: `მივლინების დღე · ${trip.title} (${date})`,
            seconds: BUSINESS_TRIP_DAY_SECONDS,
            amountMinor: dayAmountMinor,
            formula: {
              hourlyRateMinor: term.amountMinor,
              multiplierPercent: dayPercent,
              segments: [
                {
                  date,
                  band: 'business_trip',
                  multiplierPercent: dayPercent,
                  rateMinor: term.amountMinor,
                  seconds: BUSINESS_TRIP_DAY_SECONDS,
                  amountMinor: dayAmountMinor,
                  sessionIds: [],
                },
              ],
              businessTrip: formula,
            },
          }),
        )
      }

      items.push(
        automaticItem({
          itemKind: 'business_trip_pay',
          key: `business_trip_pay:${trip.tripId}:${date}`,
          date,
          title: `მივლინების ანაზღაურება · ${trip.title} (${date})`,
          seconds: travelSeconds,
          amountMinor:
            trip.dailyAllowanceMinor + travelAmountMinor + restDayPayMinor,
          formula: {
            hourlyRateMinor: travelRateMinor,
            ...(restDayPayMinor > 0
              ? {
                  monthlySalaryMinor: term.amountMinor,
                  workingDays: ctx.scheduledWorkingDays,
                }
              : {}),
            businessTrip: formula,
          },
        }),
      )
    }
  }
  return items
}

function automaticItem(params: {
  itemKind: 'business_trip_day' | 'business_trip_pay'
  key: string
  date: string
  title: string
  seconds: number
  amountMinor: number
  formula: AttendancePayrollItem['formula']
}): AttendancePayrollItem {
  return {
    itemKey: params.key,
    itemKind: params.itemKind,
    date: params.date,
    title: params.title,
    note: params.title,
    // No decision is ever stored for these items; the hash only identifies the priced facts.
    sourceHash: hashSource({
      kind: params.itemKind,
      date: params.date,
      seconds: params.seconds,
      amountMinor: params.amountMinor,
      formula: params.formula,
    }),
    calculatedSeconds: params.seconds,
    effectiveSeconds: params.seconds,
    calculatedAmountMinor: params.amountMinor,
    effectiveAmountMinor: params.amountMinor,
    flags: [],
    reviewStatus: 'ready',
    stage: 'salary',
    formula: params.formula,
    decision: null,
  }
}
