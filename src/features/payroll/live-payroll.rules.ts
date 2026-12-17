import { isGpsItemKind } from './attendance-payroll/gps-counted.rules'
import { isFixedExtraItemKind } from './attendance-payroll/held-fixed-items.rules'
import type { MonthlyAdjustment } from './monthly.schemas'
import type {
  AttendancePayrollBreakdown,
  AttendancePayrollDailySummary,
  AttendancePayrollItem,
  AttendancePayrollPeriod,
} from './attendance-payroll.types'
import type {
  LivePayrollAdjustments,
  LivePayrollEmployment,
} from './live-payroll.types'

/** Days 1-15 form the first half and day 16 onwards the second, matching attendance slicing. */
export function isDateInPeriod(
  date: string,
  month: string,
  period: AttendancePayrollPeriod,
) {
  if (!date.startsWith(`${month}-`)) return false
  if (period === 'all') return true
  const day = Number(date.slice(8, 10))
  return period === 'first' ? day <= 15 : day >= 16
}

/**
 * Sums the manual lines that belong to a period by their own date. Termination compensation is
 * part of the final settlement, not of the live salary table, so it is left out here. Undated
 * legacy lines cannot be placed in a half, so they count only for the whole month.
 */
export function adjustmentsInPeriod(
  lines: readonly MonthlyAdjustment[],
  month: string,
  period: AttendancePayrollPeriod,
): LivePayrollAdjustments {
  const result: LivePayrollAdjustments = {
    bonusMinor: 0,
    premiumMinor: 0,
    fineMinor: 0,
    undatedCount: 0,
  }
  for (const line of lines) {
    if (line.kind === 'compensation') continue
    if (!line.date) {
      result.undatedCount += 1
      if (period !== 'all') continue
    } else if (!isDateInPeriod(line.date, month, period)) {
      continue
    }
    if (line.kind === 'bonus') result.bonusMinor += line.amountMinor
    else if (line.kind === 'premium') result.premiumMinor += line.amountMinor
    else result.fineMinor += line.amountMinor
  }
  return result
}

const lineKey = (line: MonthlyAdjustment) =>
  JSON.stringify([line.kind, line.amountMinor, line.reason])

/**
 * Every new or changed line must carry a date. An undated line is accepted only when the
 * previous revision already held the same undated line, so saving an untouched legacy record
 * never fails while no new undated line can be introduced by a direct server call.
 */
export function undatedAdjustmentIssue(
  previous: readonly MonthlyAdjustment[],
  next: readonly MonthlyAdjustment[],
): string | null {
  const available = new Map<string, number>()
  for (const line of previous) {
    if (line.date) continue
    const key = lineKey(line)
    available.set(key, (available.get(key) ?? 0) + 1)
  }
  for (const line of next) {
    if (line.date) continue
    const key = lineKey(line)
    const remaining = available.get(key) ?? 0
    if (remaining === 0) return 'მიუთითეთ თითოეული ჩანაწერის თარიღი.'
    available.set(key, remaining - 1)
  }
  return null
}

/**
 * The attendance salary plus business trip money and the manual lines. Automatic fixed-salary
 * extras are not part of either since 2026-12-15, so HR, the export and the employee all see the
 * same total. Business trip money (daily money, drives and a fixed salary's trip rest days) is
 * automatic and sits beside the salary in its own column (docs/business-trips/business-trips-tasks.md,
 * decision 11). A fixed base that cannot be calculated leaves the salary and total unknown rather
 * than showing a partial figure as if it were complete.
 */
export function livePayrollAmounts({
  breakdown,
  adjustments,
}: {
  breakdown: AttendancePayrollBreakdown
  adjustments: LivePayrollAdjustments
}) {
  const salaryMinor =
    breakdown.fixedBaseNeedsConfirmation || breakdown.totalEarnedMinor === null
      ? null
      : breakdown.totalEarnedMinor
  return {
    salaryMinor,
    totalMinor:
      salaryMinor === null
        ? null
        : salaryMinor +
          (breakdown.businessTripPayMinor ?? 0) +
          adjustments.bonusMinor +
          adjustments.premiumMinor -
          adjustments.fineMinor,
  }
}

/** Attention covers pending attendance decisions, an incalculable base and missing setup. */
export function livePayrollNeedsAttention({
  needsReviewCount,
  breakdown,
  salaryKind,
  employment,
  undatedCount,
}: {
  needsReviewCount: number
  breakdown: AttendancePayrollBreakdown
  salaryKind: 'monthly' | 'hourly' | null
  employment: LivePayrollEmployment
  undatedCount: number
}) {
  return (
    needsReviewCount > 0 ||
    breakdown.fixedBaseNeedsConfirmation ||
    salaryKind === null ||
    employment === 'unknown' ||
    undatedCount > 0
  )
}

/** A month is final only once it has ended, nothing waits for review and the salary is known. */
export function isLivePayrollFinal({
  inProgress,
  needsReviewCount,
  salaryMinor,
  employment,
  undatedCount,
}: {
  inProgress: boolean
  needsReviewCount: number
  salaryMinor: number | null
  employment: LivePayrollEmployment | 'not_employed'
  undatedCount: number
}) {
  return (
    !inProgress &&
    needsReviewCount === 0 &&
    salaryMinor !== null &&
    employment === 'confirmed' &&
    undatedCount === 0
  )
}

/**
 * The employee's own month, decided on 2026-12-15. Automatic fixed-salary extras (rest-day bonus,
 * overtime, evening and night premium) are HR's suggestions and count in no total: the employee
 * sees the fixed salary, the manual bonus, premium and fine lines (including extras HR converted
 * into lines), and the extra hours they worked (GPS travel included), never a suggestion's amount,
 * percentage or formula. HR's salary start-date check stays internal too.
 *
 * Takes the period exactly as HR sees it and removes these items and their review markers. Hourly
 * days are kept as they are: hourly pay is the salary itself.
 */
export function ownPayrollView({
  items,
  days,
  salaryKind,
}: {
  items: readonly AttendancePayrollItem[]
  days: readonly AttendancePayrollDailySummary[]
  salaryKind: 'monthly' | 'hourly' | null
}) {
  const visible = items.filter(
    (item) =>
      item.itemKind !== 'salary_start_check' &&
      !isFixedExtraItemKind(item.itemKind),
  )
  const waiting = visible.filter(
    (item) =>
      item.reviewStatus === 'needs_review' && !isGpsItemKind(item.itemKind),
  )
  // Overtime hours as HR sees them: past the shift by more than the tolerance, or as HR corrected
  // them. Declining the pay does not undo the work, so a declined item still shows its hours.
  const overtimeByDate = new Map<string, number>()
  for (const item of items) {
    if (item.itemKind !== 'fixed_overtime') continue
    const seconds =
      item.reviewStatus === 'voided'
        ? (item.calculatedSeconds ?? 0)
        : (item.effectiveSeconds ?? 0)
    overtimeByDate.set(
      item.date,
      (overtimeByDate.get(item.date) ?? 0) + seconds,
    )
  }

  // Fixed-salary GPS travel outside the schedule is extra work too (docs/gps/gps-travel-pay-tasks.md).
  // Hours only, like overtime; a leg HR declined (for example the person was not in the vehicle)
  // is left out.
  const fixedTravelByDate = new Map<string, number>()
  for (const item of items) {
    if (item.itemKind !== 'fixed_gps_travel' || item.reviewStatus === 'voided')
      continue
    fixedTravelByDate.set(
      item.date,
      (fixedTravelByDate.get(item.date) ?? 0) + (item.calculatedSeconds ?? 0),
    )
  }

  let extraWorkedSeconds: number | null = null
  let travelSeconds = 0
  const ownDays = days.map((day) => {
    const onDay = waiting.filter((item) => item.date === day.date)
    const review = {
      needsReviewCount: onDay.length,
      reviewFlags: [...new Set(onDay.flatMap((item) => item.flags))],
    }
    if ((day.salaryKind ?? salaryKind) !== 'monthly') {
      travelSeconds += day.gpsTravelSeconds ?? 0
      return { ...day, ...review }
    }
    const dayTravel = fixedTravelByDate.get(day.date) ?? 0
    travelSeconds += dayTravel
    const extra =
      (day.scheduleKind === 'day_off'
        ? day.totalWorkedSeconds
        : (overtimeByDate.get(day.date) ?? 0)) + dayTravel
    extraWorkedSeconds = (extraWorkedSeconds ?? 0) + extra
    return { ...day, ...review, extraWorkedSeconds: extra }
  })

  return {
    items: visible,
    days: ownDays,
    needsReviewCount: waiting.length,
    extraWorkedSeconds,
    /** Approved hourly travel, or fixed-salary travel hours, in the period. */
    travelSeconds,
  }
}
