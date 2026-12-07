import type {
  AttendancePayrollFlag,
  AttendancePayrollReviewStatus,
  HourlyBandKind,
} from './attendance-payroll.types'
import type {
  PayrollAttendanceDecisionAction,
  PayrollAttendanceItemKind,
} from '#/db/schema/payroll/payroll-attendance.schema'
import {
  bandWindowLabel,
  multiplierLabel,
  premiumLabel,
} from './rates/payroll-rates.rules'
import { formatMinutes } from './rates/payroll-rates.presentation'
import type { RateRules } from './rates/payroll-rates.rules'

export const attendancePayrollFlagLabels: Record<
  AttendancePayrollFlag,
  string
> = {
  missing_scheduled_attendance: 'დაგეგმილ დღეს დასწრება არ ფიქსირდება',
  short_rest_day_session: 'დასვენების დღეს 4 საათზე ნაკლები ნამუშევარია',
  incomplete_attendance: 'სესია ღიაა ან ავტომატურად დაიხურა',
  divisor_needs_review: 'არასრული თვე, შეცვლილი ტარიფი ან უცნობი განრიგი',
  excess_daytime_hours: 'დღის საათები აღემატება განრიგი + 2 სთ ზღვარს',
  schedule_unknown: 'ამ თარიღზე სამუშაო განრიგი უცნობია',
  gps_conflict_manual_punch: 'GPS ვიზიტი დაემთხვა ხელით დასწრებას',
  gps_uncertain_visit: 'GPS ვიზიტი დაუსრულებელია ან დაუზუსტებელია',
  stale_override: 'წყარო შეიცვალა - საჭიროა ხელახალი გადამოწმება',
}

export const attendancePayrollStatusPresentation: Record<
  AttendancePayrollReviewStatus,
  {
    label: string
    variant: 'green' | 'yellow' | 'orange' | 'secondary' | 'red'
  }
> = {
  ready: { label: 'მზადაა', variant: 'green' },
  approved: { label: 'დადასტურებული', variant: 'green' },
  overridden: { label: 'შესწორებული', variant: 'orange' },
  resolved: { label: 'გადაწყვეტილი', variant: 'green' },
  voided: { label: 'გაუქმებული', variant: 'secondary' },
  needs_review: { label: 'გადასამოწმებელია', variant: 'yellow' },
}

export const attendancePayrollKindLabels: Record<
  PayrollAttendanceItemKind,
  string
> = {
  fixed_rest_day_bonus: 'დასვენების დღის ბონუსი',
  missing_scheduled_day: 'დასწრების გადამოწმება',
  hourly_earning: 'საათობრივი დარიცხვა',
  gps_job_earning: 'GPS სამუშაო დარიცხვა',
  gps_conflict: 'GPS დასწრების კონფლიქტი',
}

export const attendancePayrollActionLabels: Record<
  PayrollAttendanceDecisionAction,
  string
> = {
  approved: 'დადასტურება',
  overridden: 'კორექტირება',
  voided: 'გაუქმება',
  resolved: 'გადაწყვეტილად მონიშვნა',
}

/** HR choices for a GPS conflict, worded with the GPS rate the item was calculated at. */
export function gpsConflictActionLabels(
  gpsPercent: number,
): Record<PayrollAttendanceDecisionAction, string> {
  return {
    approved: `ჩაითვალოს GPS საათებად (${premiumLabel(gpsPercent)})`,
    overridden: 'ხელით კორექტირება',
    voided: 'არ ჩაითვალოს GPS-ად (მხოლოდ ხელით დრო)',
    resolved: 'გადაწყვეტილად მონიშვნა',
  }
}

export function gpsConflictActionDescriptions(
  gpsPercent: number,
): Record<PayrollAttendanceDecisionAction, string> {
  return {
    approved: `გადაკვეთილი დრო ავტომატურად გამოიქვითება ხელით დასწრებიდან და დაირიცხება GPS ტარიფით (${multiplierLabel(gpsPercent)}x). სამუშაო საათები ორჯერ არ დაითვლება.`,
    voided:
      'GPS ზონის დრო არ დაემატება ბონუსსა და სამუშაო საათებს. დარჩება მხოლოდ ხელით დაფიქსირებული დასწრება.',
    overridden:
      'მიუთითეთ GPS ზონის საბოლოო თანხა და საათები. დადებითი მნიშვნელობისას გადაკვეთილი ხელით დრო ავტომატურად გამოიქვითება ჩვეულებრივი საათებიდან.',
    resolved: 'ჩანაწერი მოინიშნება გადაწყვეტილად.',
  }
}

export type HourlyBandDetail = {
  title: string
  window: string
  rateLabel: string
  badgeVariant: 'outline' | 'secondary' | 'blue' | 'purple' | 'orange'
}

/** Band titles, local time windows and premiums for the rules that apply to the shown month. */
export function hourlyBandDetails(
  rates: RateRules,
): Record<HourlyBandKind, HourlyBandDetail> {
  return {
    daytime: {
      title: 'სტანდარტული',
      window: bandWindowLabel(rates.bands, 'daytime'),
      rateLabel: premiumLabel(100),
      badgeVariant: 'outline',
    },
    daytime_excess: {
      title: 'დღის ზედმეტი',
      window: `> განრიგი + ${formatMinutes(rates.daytimeAllowanceMinutes)}`,
      rateLabel: premiumLabel(100),
      badgeVariant: 'orange',
    },
    evening: {
      title: 'საღამო',
      window: bandWindowLabel(rates.bands, 'evening'),
      rateLabel: premiumLabel(rates.eveningPercent),
      badgeVariant: 'secondary',
    },
    night: {
      title: 'ღამე',
      window: bandWindowLabel(rates.bands, 'night'),
      rateLabel: premiumLabel(rates.nightPercent),
      badgeVariant: 'secondary',
    },
    rest_day: {
      title: 'დასვენების დღე',
      window: 'არასამუშაო დღე',
      rateLabel: premiumLabel(rates.hourlyRestDayPercent),
      badgeVariant: 'blue',
    },
    gps_job: {
      title: 'GPS ობიექტი',
      window: 'უპირატესი ტარიფი',
      rateLabel: premiumLabel(rates.gpsPercent),
      badgeVariant: 'purple',
    },
  }
}

export const attendancePayrollPeriodLabels = {
  all: 'მთელი თვე',
  first: 'პირველი ნახევარი (1-15 რიცხვი)',
  second: 'მეორე ნახევარი (16-დან თვის ბოლომდე)',
} as const

export const attendancePayrollPeriodCompactLabels = {
  all: 'თვე',
  first: '1/2',
  second: '2/2',
} as const
