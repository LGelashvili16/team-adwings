import { isCountedGpsItem } from './gps-counted.rules'
import type { AttendancePayrollItem } from '../attendance-payroll.types'
import type { DailyLedger } from './daily-ledger.rules'

/** Running month totals; amounts are integer tetri and durations whole seconds. */
export type MonthTotals = {
  hourlyCalculatedMinor: number
  hourlyPayableSeconds: number
  salaryNeedsReviewCount: number
  adjustmentsNeedsReviewCount: number
  standardSeconds: number
  hourlyStandardMinor: number
  eveningSeconds: number
  eveningAmountMinor: number
  nightSeconds: number
  nightAmountMinor: number
  restDaySeconds: number
  hourlyRestDayMinor: number
  /** Approved GPS time and amount, already included in the hourly totals above. */
  gpsSeconds: number
  gpsAmountMinor: number
  /** GPS items waiting for a decision: a reference outside every total. */
  pendingGpsSeconds: number
  pendingGpsAmountMinor: number
  gpsWaitingCount: number
  /** Approved GPS travel time and amount, already included in the GPS totals above. */
  gpsTravelSeconds: number
  gpsTravelAmountMinor: number
  /** Hourly business trip days, already included in the hourly totals above. */
  businessTripDaySeconds: number
  businessTripDayAmountMinor: number
  /** Business trip money outside the salary: daily money, drives and fixed rest-day pay. */
  businessTripPayMinor: number
  businessTripAllowanceMinor: number
  businessTripTravelSeconds: number
  businessTripTravelAmountMinor: number
  businessTripRestDayAmountMinor: number
  businessTripDays: number
}

export type ItemTotals = {
  totals: MonthTotals
  hourlyEarningDates: Set<string>
}

/** Adds every item's effective seconds and amounts to the month totals and its day's summary. */
export function accumulateItems(
  items: readonly AttendancePayrollItem[],
  ledger: DailyLedger,
): ItemTotals {
  const totals: MonthTotals = {
    hourlyCalculatedMinor: 0,
    hourlyPayableSeconds: 0,
    salaryNeedsReviewCount: 0,
    adjustmentsNeedsReviewCount: 0,
    standardSeconds: 0,
    hourlyStandardMinor: 0,
    eveningSeconds: 0,
    eveningAmountMinor: 0,
    nightSeconds: 0,
    nightAmountMinor: 0,
    restDaySeconds: 0,
    hourlyRestDayMinor: 0,
    gpsSeconds: 0,
    gpsAmountMinor: 0,
    pendingGpsSeconds: 0,
    pendingGpsAmountMinor: 0,
    gpsWaitingCount: 0,
    gpsTravelSeconds: 0,
    gpsTravelAmountMinor: 0,
    businessTripDaySeconds: 0,
    businessTripDayAmountMinor: 0,
    businessTripPayMinor: 0,
    businessTripAllowanceMinor: 0,
    businessTripTravelSeconds: 0,
    businessTripTravelAmountMinor: 0,
    businessTripRestDayAmountMinor: 0,
    businessTripDays: 0,
  }
  const hourlyEarningDates = new Set<string>()

  for (const item of items) {
    if (
      item.itemKind === 'business_trip_day' ||
      item.itemKind === 'business_trip_pay'
    ) {
      addBusinessTripItem(item, totals, ledger)
      continue
    }
    // GPS items never block the salary stage; only approved ones count toward pay.
    if (item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_travel') {
      addGpsItem(item, totals, ledger)
      continue
    }
    // A fixed-salary travel suggestion adds nothing: HR pays it as a manual line. It is only counted
    // as waiting GPS, so it never holds up the salary stage either.
    if (item.itemKind === 'fixed_gps_travel') {
      const dayEntry = ledger.inMonth(item.date)
      if (dayEntry) dayEntry.hasGps = true
      if (item.reviewStatus === 'needs_review') {
        totals.gpsWaitingCount += 1
        if (dayEntry) dayEntry.gpsWaitingCount += 1
      }
      continue
    }
    const dayEntry = ledger.inMonth(item.date)
    if (dayEntry) {
      dayEntry.itemCount += 1
      if (item.itemKind === 'missing_scheduled_day') {
        dayEntry.hasMissingAttendance = true
      }
      if (item.reviewStatus === 'needs_review') {
        dayEntry.needsReviewCount += 1
        const reasons = (dayEntry.reviewFlags ??= [])
        for (const flag of item.flags)
          if (!reasons.includes(flag)) reasons.push(flag)
      }
    }
    if (item.itemKind === 'hourly_earning') hourlyEarningDates.add(item.date)
    if (item.reviewStatus === 'needs_review') {
      if (item.stage === 'adjustments') totals.adjustmentsNeedsReviewCount++
      else totals.salaryNeedsReviewCount++
    }
    if (item.reviewStatus === 'voided') continue

    // Automatic fixed-salary extras are suggestions and add nothing here: HR pays them as manual lines.
    if (item.itemKind === 'hourly_earning') {
      addHourlyItem(item, totals, ledger)
    }
  }
  return { totals, hourlyEarningDates }
}

/**
 * Business trip items are automatic and never wait for review. An hourly trip day is salary and
 * worked time like hourly work; the trip pay item is money outside the salary, shown in its own
 * column and added to the row total (decision 11).
 */
function addBusinessTripItem(
  item: AttendancePayrollItem,
  totals: MonthTotals,
  ledger: DailyLedger,
) {
  const dayEntry = ledger.inMonth(item.date)
  const trip = item.formula.businessTrip
  const seconds = item.effectiveSeconds ?? 0
  const amountMinor = item.effectiveAmountMinor ?? 0
  if (dayEntry && trip) dayEntry.businessTripTitle = trip.title
  if (item.itemKind === 'business_trip_day') {
    totals.hourlyCalculatedMinor += amountMinor
    totals.hourlyPayableSeconds += seconds
    totals.businessTripDaySeconds += seconds
    totals.businessTripDayAmountMinor += amountMinor
    if (dayEntry) {
      dayEntry.businessTripDaySeconds =
        (dayEntry.businessTripDaySeconds ?? 0) + seconds
      dayEntry.businessTripDayAmountMinor =
        (dayEntry.businessTripDayAmountMinor ?? 0) + amountMinor
      dayEntry.hourlyEarnedMinor += amountMinor
      dayEntry.earnedMinor += amountMinor
    }
    ledger.addWorked(item.date, seconds)
    return
  }
  totals.businessTripDays += 1
  totals.businessTripPayMinor += amountMinor
  totals.businessTripAllowanceMinor += trip?.dailyAllowanceMinor ?? 0
  totals.businessTripTravelSeconds += trip?.travelSeconds ?? 0
  totals.businessTripTravelAmountMinor += trip?.travelAmountMinor ?? 0
  totals.businessTripRestDayAmountMinor += trip?.restDayPayMinor ?? 0
  if (dayEntry) {
    dayEntry.businessTripPayMinor =
      (dayEntry.businessTripPayMinor ?? 0) + amountMinor
    dayEntry.businessTripTravelSeconds =
      (dayEntry.businessTripTravelSeconds ?? 0) + (trip?.travelSeconds ?? 0)
  }
}

function addHourlyItem(
  item: AttendancePayrollItem,
  totals: MonthTotals,
  ledger: DailyLedger,
) {
  const dayEntry = ledger.inMonth(item.date)
  const effectiveAmount = item.effectiveAmountMinor ?? 0
  totals.hourlyCalculatedMinor += effectiveAmount
  totals.hourlyPayableSeconds += item.effectiveSeconds ?? 0
  if (dayEntry) {
    dayEntry.hourlyEarnedMinor += effectiveAmount
    dayEntry.earnedMinor += effectiveAmount
  }
  let daySegmentSeconds = 0
  for (const seg of item.formula.segments ?? []) {
    daySegmentSeconds += seg.seconds
    if (seg.band === 'daytime' || seg.band === 'daytime_excess') {
      totals.standardSeconds += seg.seconds
      totals.hourlyStandardMinor += seg.amountMinor
      if (dayEntry) {
        dayEntry.standardSeconds += seg.seconds
        dayEntry.standardAmountMinor += seg.amountMinor
      }
    } else if (seg.band === 'evening') {
      totals.eveningSeconds += seg.seconds
      totals.eveningAmountMinor += seg.amountMinor
      if (dayEntry) {
        dayEntry.eveningSeconds += seg.seconds
        dayEntry.eveningAmountMinor += seg.amountMinor
      }
    } else if (seg.band === 'night') {
      totals.nightSeconds += seg.seconds
      totals.nightAmountMinor += seg.amountMinor
      if (dayEntry) {
        dayEntry.nightSeconds += seg.seconds
        dayEntry.nightAmountMinor += seg.amountMinor
      }
    } else if (seg.band === 'rest_day') {
      totals.restDaySeconds += seg.seconds
      totals.hourlyRestDayMinor += seg.amountMinor
      if (dayEntry) {
        dayEntry.restDaySeconds += seg.seconds
        dayEntry.restDayAmountMinor += seg.amountMinor
      }
    }
  }
  ledger.addWorked(item.date, daySegmentSeconds || (item.effectiveSeconds ?? 0))
}

/**
 * Adds an approved GPS item to pay and worked time; the clock-in seconds it overlaps were already
 * carved out of the hourly items. A waiting item only adds to the pending reference.
 */
function addGpsItem(
  item: AttendancePayrollItem,
  totals: MonthTotals,
  ledger: DailyLedger,
) {
  const dayEntry = ledger.inMonth(item.date)
  if (dayEntry) dayEntry.hasGps = true
  const seconds = item.effectiveSeconds ?? 0
  const amountMinor = item.effectiveAmountMinor ?? 0
  if (isCountedGpsItem(item)) {
    totals.hourlyCalculatedMinor += amountMinor
    totals.hourlyPayableSeconds += seconds
    totals.gpsSeconds += seconds
    totals.gpsAmountMinor += amountMinor
    if (dayEntry) {
      dayEntry.gpsSeconds += seconds
      dayEntry.gpsAmountMinor += amountMinor
      dayEntry.hourlyEarnedMinor += amountMinor
      dayEntry.earnedMinor += amountMinor
    }
    if (item.itemKind === 'gps_travel') {
      totals.gpsTravelSeconds += seconds
      totals.gpsTravelAmountMinor += amountMinor
      if (dayEntry) {
        dayEntry.gpsTravelSeconds = (dayEntry.gpsTravelSeconds ?? 0) + seconds
        dayEntry.gpsTravelAmountMinor =
          (dayEntry.gpsTravelAmountMinor ?? 0) + amountMinor
      }
    }
    ledger.addWorked(item.date, seconds)
    return
  }
  if (item.reviewStatus !== 'needs_review') return
  totals.pendingGpsSeconds += seconds
  totals.pendingGpsAmountMinor += amountMinor
  totals.gpsWaitingCount += 1
  if (dayEntry) {
    dayEntry.pendingGpsSeconds += seconds
    dayEntry.pendingGpsAmountMinor += amountMinor
    dayEntry.gpsWaitingCount += 1
  }
}
