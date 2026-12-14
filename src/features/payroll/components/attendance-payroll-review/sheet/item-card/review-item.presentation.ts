import { formatAttendanceTime } from '#/features/attendance/attendance.rules'
import { isCountedGpsItem } from '#/features/payroll/attendance-payroll/gps-counted.rules'
import { hourlyBandDetails } from '#/features/payroll/attendance-payroll.presentation'
import type {
  AttendancePayrollItem,
  AttendancePayrollReviewStatus,
} from '#/features/payroll/attendance-payroll.types'
import type { BreakdownRowData } from '#/features/payroll/components/attendance-payroll-day-breakdown'
import { premiumLabel } from '#/features/payroll/rates/payroll-rates.rules'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import type { ReviewEntryTone } from '../entries/review-entry-card'

/** Accent of the day card: yellow waits for review, orange was changed by HR, green is settled. */
export function reviewCardTone(
  status: AttendancePayrollReviewStatus,
): ReviewEntryTone {
  switch (status) {
    case 'needs_review':
      return 'attention'
    case 'overridden':
      return 'adjusted'
    case 'ready':
    case 'approved':
    case 'resolved':
      return 'settled'
    case 'voided':
      return 'voided'
  }
}

/** The premium an item was calculated with. Items keep their own multiplier, so old months read correctly. */
function itemMultiplierPercent(
  item: AttendancePayrollItem,
  fallbackPercent: number,
) {
  return item.formula.multiplierPercent ?? fallbackPercent
}

export function reviewItemSubtitle(item: AttendancePayrollItem): string | null {
  if (item.decision?.note) return item.decision.note
  if (item.itemKind === 'gps_job_earning' && item.formula.jobTitle) {
    return isCountedGpsItem(item)
      ? `ობიექტი: ${item.formula.jobTitle} · ხელფასში ჩაითვალა`
      : `ობიექტი: ${item.formula.jobTitle} · ხელფასს დადასტურების შემდეგ დაემატება`
  }
  if (item.itemKind === 'salary_start_check') {
    return `ფიქსირებული ხელფასი ${item.date}-დან ითვლება. თუ თანამშრომელი ამ ხელფასით თვის დასაწყისიდან მუშაობდა, შეცვალეთ ხელფასის დაწყების თარიღი.`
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
   * An undecided fixed-salary rest-day bonus or overtime item is held out of totals until HR
   * decides, so its calculated values are shown muted instead.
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
    (item.itemKind === 'fixed_rest_day_bonus' ||
      item.itemKind === 'fixed_overtime')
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

/** Builds band rows for the item's breakdown table from band segments or the rest-day bonus. */
export function buildReviewItemBreakdownRows(
  item: AttendancePayrollItem,
  display: ReviewItemDisplay,
  rates: RateRules,
): BreakdownRowData[] {
  if (item.formula.segments?.length) {
    // GPS visits are priced with the GPS counter's own bands, so label them from its rules.
    const bands = hourlyBandDetails(
      rates,
      item.itemKind === 'gps_job_earning' ? 'gps' : 'clock',
    )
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
  if (item.itemKind === 'fixed_overtime') {
    return [
      {
        key: 'fixed_overtime',
        title: 'ზეგანაკვეთური სამუშაო',
        window: 'განრიგზე მეტი დრო',
        rateLabel: premiumLabel(
          itemMultiplierPercent(item, rates.fixedOvertimePercent),
        ),
        badgeVariant: 'orange',
        seconds: display.seconds ?? 0,
        amountMinor: display.amountMinor,
        muted: display.isHeldForApproval,
      },
    ]
  }
  if (item.itemKind === 'gps_job_earning') {
    // No priced time: the visit is still on site, or an earlier overlapping visit pays it all.
    const fullyShared =
      Boolean(item.formula.confirmedExitAt) &&
      (item.formula.sharedGpsSeconds ?? 0) > 0
    return [
      {
        key: item.itemKind,
        title: 'GPS ობიექტი',
        window: fullyShared
          ? 'მთელი დრო სხვა GPS ვიზიტით ანაზღაურდება'
          : 'ვიზიტი ჯერ არ დასრულებულა',
        rateLabel: 'GPS წესებით',
        badgeVariant: 'purple',
        seconds: display.seconds ?? 0,
        amountMinor: display.amountMinor,
        muted: true,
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
