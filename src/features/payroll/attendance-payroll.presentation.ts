import type {
  AttendancePayrollFlag,
  AttendancePayrollItemKind,
  AttendancePayrollReviewStatus,
  HourlyBandKind,
} from './attendance-payroll.types'
import type { PayrollAttendanceDecisionAction } from '#/db/schema/payroll/payroll-attendance.schema'
import { bandWindowLabel, premiumLabel } from './rates/payroll-rates.rules'
import { formatMinutes } from './rates/payroll-rates.presentation'
import type { RateRules } from './rates/payroll-rates.rules'

export const attendancePayrollFlagLabels: Record<
  AttendancePayrollFlag,
  string
> = {
  missing_scheduled_attendance: 'დაგეგმილ დღეს დასწრება არ ფიქსირდება',
  worked_on_unpaid_day:
    'უხელფასო დღეს დასწრება დაფიქსირდა, თუმცა დღე ხელფასს მაინც აკლდება',
  short_rest_day_session: 'დასვენების დღეს 4 საათზე ნაკლები ნამუშევარია',
  incomplete_attendance:
    'სესია ღიაა ან გასვლა არ დაფიქსირდა და სისტემამ ავტომატურად დაასრულა',
  forgotten_session_uncounted:
    'დავიწყებული სესია 0 საათად ითვლება, სანამ HR შესვლას არ განბლოკავს და საათებს არ გადაამოწმებს',
  divisor_needs_review: 'არასრული თვე, შეცვლილი ტარიფი ან უცნობი განრიგი',
  excess_daytime_hours: 'დღის საათები აღემატება განრიგი + 2 სთ ზღვარს',
  schedule_unknown: 'ამ თარიღზე სამუშაო განრიგი უცნობია',
  gps_uncertain_visit: 'GPS ვიზიტი დაუსრულებელია ან დაუზუსტებელია',
  gps_long_visit:
    'GPS ვიზიტი ზღვარზე გრძელია - შეამოწმეთ, ხომ არ დარჩა ტრეკერი ობიექტზე',
  gps_travel_over_planned:
    'GPS გზამ დაგეგმილზე ბევრად მეტი დრო წაიღო: ანაზღაურდება დაგეგმილი დრო',
  gps_travel_not_returned:
    'მანქანა ოფისში არ დაბრუნებულა: ანაზღაურდება ოფისამდე დაგეგმილი დრო',
  gps_travel_no_distance:
    'მანძილი უცნობია: სამუშაოს კოორდინატები ან HR-ის მანძილი არ არის მითითებული',
  gps_overlapping_visit:
    'GPS ვიზიტი სხვა GPS ვიზიტს ემთხვევა: საერთო დრო მხოლოდ ერთხელ ანაზღაურდება',
  stale_override: 'წყარო შეიცვალა - საჭიროა ხელახალი გადამოწმება',
  attendance_needs_check:
    'დასწრება გადასამოწმებელია: განრიგის გარეთ ნამუშევარი ან ავტომატური დასრულება',
  salary_starts_mid_month:
    'ხელფასის შეთანხმება თვის შუიდან იწყება: გადაამოწმეთ დაწყების თარიღი',
  overtime_needs_approval:
    'ავტომატური თანხა ხელფასში არ ითვლება: ასანაზღაურებლად დაამატეთ ბონუსად ან პრემიად',
  auto_approval_retired:
    'ადრე დადასტურდა, მაგრამ ავტომატური თანხა აღარ ითვლება: დაამატეთ ბონუსად ან უარყავით',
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
  AttendancePayrollItemKind,
  string
> = {
  fixed_rest_day_bonus: 'დასვენების დღის ბონუსი',
  fixed_overtime: 'ზეგანაკვეთური სამუშაო',
  fixed_evening_premium: 'საღამოს და ღამის დანამატი',
  salary_start_check: 'ხელფასის დაწყების თარიღი',
  missing_scheduled_day: 'დასწრების გადამოწმება',
  worked_unpaid_day: 'ნამუშევარი უხელფასო დღე',
  hourly_earning: 'საათობრივი დარიცხვა',
  gps_job_earning: 'GPS სამუშაო',
  gps_travel: 'GPS გზა',
  fixed_gps_travel: 'GPS გზა (ფიქსირებული)',
  business_trip_day: 'მივლინების დღე',
  business_trip_pay: 'მივლინების ანაზღაურება',
}

export const attendancePayrollActionLabels: Record<
  PayrollAttendanceDecisionAction,
  string
> = {
  approved: 'დადასტურება',
  overridden: 'კორექტირება',
  voided: 'გაუქმება',
  resolved: 'გადაწყვეტილად მონიშვნა',
  converted: 'ბონუსად დამატება',
}

export type HourlyBandDetail = {
  title: string
  window: string
  rateLabel: string
  badgeVariant: 'outline' | 'secondary' | 'blue' | 'purple' | 'orange'
}

/** Which counter a band belongs to: clock-in attendance, or the separate GPS job counter. */
export type BandCounter = 'clock' | 'gps'

/**
 * Band titles, local time windows and premiums for the rules that apply to the shown month. The
 * GPS counter has its own bands and premiums, so its segments are labelled from `rates.gps`.
 */
export function hourlyBandDetails(
  rates: RateRules,
  counter: BandCounter = 'clock',
): Record<HourlyBandKind, HourlyBandDetail> {
  const gps = counter === 'gps'
  const bands = gps ? rates.gps.bands : rates.bands
  return {
    daytime: {
      title: 'სტანდარტული',
      window: bandWindowLabel(bands, 'daytime'),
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
      window: bandWindowLabel(bands, 'evening'),
      rateLabel: premiumLabel(
        gps ? rates.gps.eveningPercent : rates.eveningPercent,
      ),
      badgeVariant: 'secondary',
    },
    night: {
      title: 'ღამე',
      window: bandWindowLabel(bands, 'night'),
      rateLabel: premiumLabel(
        gps ? rates.gps.nightPercent : rates.nightPercent,
      ),
      badgeVariant: 'secondary',
    },
    rest_day: {
      title: 'დასვენების დღე',
      window: 'არასამუშაო დღე',
      rateLabel: premiumLabel(
        gps ? rates.gps.restDayPercent : rates.hourlyRestDayPercent,
      ),
      badgeVariant: 'blue',
    },
    gps_allowance: {
      title: 'დამატებითი დრო',
      window: `+${formatMinutes(rates.gps.allowanceMinutes)}, ერთხელ ზონაში ყოფნაზე`,
      rateLabel: 'გასვლის მონაკვეთით',
      badgeVariant: 'purple',
    },
    gps_travel: {
      title: 'გზა',
      window: 'ოფისიდან, სამუშაოებს შორის და უკან',
      rateLabel: premiumLabel(100),
      badgeVariant: 'purple',
    },
    business_trip: {
      title: 'მივლინება',
      window: '8 საათი დღეში',
      rateLabel: `${premiumLabel(100)} / დასვენების დღეს ${premiumLabel(rates.businessTrip.restDayPercent)}`,
      badgeVariant: 'blue',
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
