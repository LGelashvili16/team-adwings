import type { MonthlyAdjustment } from './monthly.schemas'
import type {
  AttendancePayrollBreakdown,
  AttendancePayrollFlag,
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
 * Splits the attendance total into salary and automatic bonus and adds the manual lines.
 * A fixed base that cannot be calculated leaves the salary and total unknown rather than
 * showing a partial figure as if it were complete.
 */
export function livePayrollAmounts({
  breakdown,
  autoBonusMinor,
  adjustments,
}: {
  breakdown: AttendancePayrollBreakdown
  autoBonusMinor: number
  adjustments: LivePayrollAdjustments
}) {
  const salaryMinor =
    breakdown.fixedBaseNeedsConfirmation || breakdown.totalEarnedMinor === null
      ? null
      : breakdown.totalEarnedMinor - autoBonusMinor
  return {
    salaryMinor,
    attendanceBonusMinor: autoBonusMinor,
    totalMinor:
      salaryMinor === null
        ? null
        : salaryMinor +
          autoBonusMinor +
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

/** The employee's own manual lines for a period, ordered by date with undated legacy lines last. */
export function linesInPeriod(
  lines: readonly MonthlyAdjustment[],
  month: string,
  period: AttendancePayrollPeriod,
): MonthlyAdjustment[] {
  return lines
    .filter(
      (line) =>
        line.kind !== 'compensation' &&
        (line.date
          ? isDateInPeriod(line.date, month, period)
          : period === 'all'),
    )
    .sort((left, right) =>
      (left.date ?? '9999').localeCompare(right.date ?? '9999'),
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
 * The employee's own view never shows a fixed-salary rest-day bonus or overtime item that HR has
 * not approved yet, nor HR's salary start-date check: neither the item, nor its review count, nor
 * its reasons. These items contribute nothing to the amounts while hidden, so only the review
 * markers are recomputed from what is left.
 */
export function withoutHeldFixedBonuses<
  TItem extends {
    itemKind: string
    reviewStatus: string
    date: string
    flags: AttendancePayrollFlag[]
  },
  TDay extends {
    date: string
    needsReviewCount: number
    reviewFlags?: AttendancePayrollFlag[]
  },
>(items: readonly TItem[], days: readonly TDay[]) {
  const visible = items.filter(
    (item) =>
      item.itemKind !== 'salary_start_check' &&
      !(
        item.reviewStatus === 'needs_review' &&
        (item.itemKind === 'fixed_rest_day_bonus' ||
          item.itemKind === 'fixed_overtime')
      ),
  )
  const waiting = visible.filter(
    (item) =>
      item.reviewStatus === 'needs_review' &&
      item.itemKind !== 'gps_job_earning',
  )
  return {
    items: visible,
    days: days.map((day) => {
      const onDay = waiting.filter((item) => item.date === day.date)
      return {
        ...day,
        needsReviewCount: onDay.length,
        reviewFlags: [...new Set(onDay.flatMap((item) => item.flags))],
      }
    }),
  }
}
