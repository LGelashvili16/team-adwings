import { formatAttendanceTime } from '#/features/attendance/attendance.rules'
import {
  attendancePayrollActionLabels,
  gpsConflictActionLabels,
  hourlyBandDetails,
} from '#/features/payroll/attendance-payroll.presentation'
import type {
  AttendancePayrollItem,
  AttendancePayrollReviewStatus,
} from '#/features/payroll/attendance-payroll.types'
import type { BreakdownRowData } from '#/features/payroll/components/attendance-payroll-day-breakdown'
import {
  DEFAULT_PAYROLL_RATE_RULES,
  premiumLabel,
} from '#/features/payroll/rates/payroll-rates.rules'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'

export function reviewCardBorderClass(
  status: AttendancePayrollReviewStatus,
): string {
  switch (status) {
    case 'needs_review':
      return 'border-badge-yellow-foreground/55 dark:border-badge-yellow-foreground/45'
    case 'overridden':
      return 'border-badge-orange-foreground/55 dark:border-badge-orange-foreground/45'
    case 'ready':
    case 'approved':
    case 'resolved':
      return 'border-badge-green-foreground/35 dark:border-badge-green-foreground/35'
    case 'voided':
      return 'border-border bg-muted/20 opacity-80'
  }
}

/** The premium an item was calculated with. Items keep their own multiplier, so old months read correctly. */
export function itemMultiplierPercent(
  item: AttendancePayrollItem,
  fallbackPercent: number,
) {
  return item.formula.multiplierPercent ?? fallbackPercent
}

/** GPS conflicts use wording that explains what each HR choice does to the overlapping manual time. */
export function decisionActionLabels(item: AttendancePayrollItem) {
  return item.itemKind === 'gps_conflict'
    ? gpsConflictActionLabels(
        itemMultiplierPercent(item, DEFAULT_PAYROLL_RATE_RULES.gpsPercent),
      )
    : attendancePayrollActionLabels
}

export function reviewItemSubtitle(item: AttendancePayrollItem): string | null {
  if (item.decision?.note) return item.decision.note
  if (
    (item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_conflict') &&
    item.formula.jobTitle
  ) {
    return item.itemKind === 'gps_conflict'
      ? `ობიექტი: ${item.formula.jobTitle} · კონფლიქტი ხელით დასწრებასთან`
      : `ობიექტი: ${item.formula.jobTitle}`
  }
  if (item.itemKind === 'missing_scheduled_day') {
    return item.flags.includes('incomplete_attendance')
      ? 'სამუშაო დღის დასწრება ღიაა ან ავტომატურად დაიხურა'
      : 'დაგეგმილ სამუშაო დღეს დასწრება არ დაფიქსირდა'
  }
  return null
}

export type ReviewItemDisplay = {
  /**
   * An undecided GPS conflict or hour-based rest-day bonus is held out of totals until HR decides,
   * so its calculated values are shown muted instead.
   */
  isHeldForApproval: boolean
  isOverridden: boolean
  isVoided: boolean
  isFlagged: boolean
  amountMinor: number | null
  seconds: number | null
}

export function resolveReviewItemDisplay(
  item: AttendancePayrollItem,
): ReviewItemDisplay {
  const isHeldForApproval =
    item.reviewStatus === 'needs_review' &&
    (item.itemKind === 'gps_conflict' ||
      (item.itemKind === 'fixed_rest_day_bonus' &&
        item.formula.restDayBasis === 'hour'))
  return {
    isHeldForApproval,
    isOverridden:
      item.reviewStatus === 'overridden' &&
      item.calculatedAmountMinor !== null &&
      item.calculatedAmountMinor !== item.effectiveAmountMinor,
    isVoided: item.reviewStatus === 'voided',
    isFlagged: item.reviewStatus === 'needs_review',
    amountMinor: isHeldForApproval
      ? item.calculatedAmountMinor
      : item.effectiveAmountMinor,
    seconds: isHeldForApproval ? item.calculatedSeconds : item.effectiveSeconds,
  }
}

/** Builds band rows for the item's breakdown table from hourly segments, the rest-day bonus or the GPS visit. */
export function buildReviewItemBreakdownRows(
  item: AttendancePayrollItem,
  display: ReviewItemDisplay,
  rates: RateRules,
): BreakdownRowData[] {
  if (item.formula.segments?.length) {
    const bands = hourlyBandDetails(rates)
    return item.formula.segments.map((segment, index) => {
      const band = bands[segment.band]
      return {
        key: `${segment.band}-${index}`,
        title: band.title,
        window: band.window,
        rateLabel: premiumLabel(segment.multiplierPercent),
        badgeVariant: band.badgeVariant,
        seconds: segment.seconds,
        amountMinor: segment.amountMinor,
      }
    })
  }
  if (item.itemKind === 'fixed_rest_day_bonus') {
    return [
      {
        key: 'fixed_rest_day_bonus',
        title: 'დასვენების დღის ბონუსი',
        window:
          item.formula.restDayBasis === 'hour'
            ? 'ნამუშევარი საათები'
            : 'არასამუშაო დღე',
        rateLabel: premiumLabel(
          itemMultiplierPercent(item, rates.fixedRestDayBonusPercent),
        ),
        badgeVariant: 'blue',
        seconds: display.seconds ?? 0,
        amountMinor: display.amountMinor,
        muted: display.isHeldForApproval,
      },
    ]
  }
  if (item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_conflict') {
    const allowanceMinutes = item.formula.allowanceMinutes ?? 0
    return [
      {
        key: item.itemKind,
        title: 'GPS ობიექტი',
        window:
          allowanceMinutes > 0
            ? `+${allowanceMinutes} წთ დანამატი`
            : display.isHeldForApproval
              ? 'კონფლიქტის გადამოწმება'
              : 'ობიექტზე დრო',
        rateLabel: premiumLabel(itemMultiplierPercent(item, rates.gpsPercent)),
        badgeVariant: 'purple',
        seconds: display.seconds ?? 0,
        amountMinor: display.amountMinor,
        muted: display.isHeldForApproval,
      },
    ]
  }
  return []
}

/** Formats a clock interval in the company timezone; an open interval ends with "current". */
export function formatTimeRange(
  startedAt: string,
  endedAt: string | null | undefined,
  timezone: string,
): string {
  const end = endedAt ? formatAttendanceTime(endedAt, timezone) : 'მიმდინარე'
  return `${formatAttendanceTime(startedAt, timezone)} - ${end}`
}
