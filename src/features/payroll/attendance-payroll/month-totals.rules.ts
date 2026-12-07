import type { AttendancePayrollItem } from '../attendance-payroll.types'
import type { DailyLedger } from './daily-ledger.rules'

/** Running month totals; amounts are integer tetri and durations whole seconds. */
export type MonthTotals = {
  autoBonusMinor: number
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
  gpsSeconds: number
  gpsAmountMinor: number
  pendingGpsSeconds: number
}

export type ItemTotals = {
  totals: MonthTotals
  hourlyEarningDates: Set<string>
  /** Sessions owned by GPS items; they are never counted again as ordinary time. */
  gpsOwnedSessionIds: Set<string>
}

/** Adds every item's effective seconds and amounts to the month totals and its day's summary. */
export function accumulateItems(
  items: readonly AttendancePayrollItem[],
  ledger: DailyLedger,
): ItemTotals {
  const totals: MonthTotals = {
    autoBonusMinor: 0,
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
  }
  const hourlyEarningDates = new Set<string>()
  const gpsOwnedSessionIds = new Set<string>()

  for (const item of items) {
    const dayEntry = ledger.inMonth(item.date)
    if (dayEntry) {
      dayEntry.itemCount += 1
      if (item.itemKind === 'missing_scheduled_day') {
        dayEntry.hasMissingAttendance = true
      }
      if (item.reviewStatus === 'needs_review') {
        dayEntry.needsReviewCount += 1
      }
    }
    const isGps =
      item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_conflict'
    if (item.itemKind === 'hourly_earning') hourlyEarningDates.add(item.date)
    if (isGps) {
      for (const id of item.formula.sessionIds ?? []) gpsOwnedSessionIds.add(id)
    }
    if (item.reviewStatus === 'needs_review') {
      if (item.stage === 'adjustments') totals.adjustmentsNeedsReviewCount++
      else totals.salaryNeedsReviewCount++
    }
    if (item.reviewStatus === 'voided') continue

    if (item.itemKind === 'fixed_rest_day_bonus') {
      const bonus = item.effectiveAmountMinor ?? 0
      totals.autoBonusMinor += bonus
      if (dayEntry) {
        dayEntry.autoBonusMinor += bonus
        dayEntry.restDayAmountMinor += bonus
        dayEntry.earnedMinor += bonus
      }
    } else if (item.itemKind === 'hourly_earning') {
      addHourlyItem(item, totals, ledger)
    } else if (isGps) {
      addGpsItem(item, totals, ledger)
    }
  }
  return { totals, hourlyEarningDates, gpsOwnedSessionIds }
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

function addGpsItem(
  item: AttendancePayrollItem,
  totals: MonthTotals,
  ledger: DailyLedger,
) {
  const dayEntry = ledger.inMonth(item.date)
  // Pending conflicts are shown as waiting time but stay out of worked and earned totals.
  if (
    item.itemKind === 'gps_conflict' &&
    item.reviewStatus === 'needs_review'
  ) {
    const pendingSeconds = item.calculatedSeconds ?? 0
    totals.pendingGpsSeconds += pendingSeconds
    if (dayEntry) {
      dayEntry.hasGps = true
      dayEntry.pendingGpsSeconds =
        (dayEntry.pendingGpsSeconds ?? 0) + pendingSeconds
    }
    return
  }
  const effectiveAmount = item.effectiveAmountMinor ?? 0
  const effectiveSeconds = item.effectiveSeconds ?? 0
  totals.hourlyCalculatedMinor += effectiveAmount
  totals.hourlyPayableSeconds += effectiveSeconds
  totals.gpsSeconds += effectiveSeconds
  totals.gpsAmountMinor += effectiveAmount
  ledger.addWorked(item.date, effectiveSeconds)
  if (dayEntry) {
    dayEntry.hasGps = true
    dayEntry.gpsSeconds += effectiveSeconds
    dayEntry.gpsAmountMinor += effectiveAmount
    dayEntry.hourlyEarnedMinor += effectiveAmount
    dayEntry.earnedMinor += effectiveAmount
  }
}
