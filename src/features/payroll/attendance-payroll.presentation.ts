import type {
  AttendancePayrollFlag,
  AttendancePayrollReviewStatus,
  HourlyBandKind,
} from './attendance-payroll.types'
import type {
  PayrollAttendanceDecisionAction,
  PayrollAttendanceItemKind,
} from '#/db/schema/payroll/payroll-attendance.schema'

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

export const gpsConflictActionLabels: Record<
  PayrollAttendanceDecisionAction,
  string
> = {
  approved: 'ჩაითვალოს GPS საათებად (+30%)',
  overridden: 'ხელით კორექტირება',
  voided: 'არ ჩაითვალოს GPS-ად (მხოლოდ ხელით დრო)',
  resolved: 'გადაწყვეტილად მონიშვნა',
}

export const gpsConflictActionDescriptions: Record<
  PayrollAttendanceDecisionAction,
  string
> = {
  approved:
    'გადაკვეთილი დრო ავტომატურად გამოიქვითება ხელით დასწრებიდან და დაირიცხება GPS ტარიფით (1.30x) - სამუშაო საათები ორჯერ არ დაითვლება.',
  voided:
    'GPS ზონის დრო არ დაემატება ბონუსსა და სამუშაო საათებს - დარჩება მხოლოდ ხელით დაფიქსირებული დასწრება.',
  overridden:
    'მიუთითეთ GPS ზონის საბოლოო თანხა და საათები. დადებითი მნიშვნელობისას გადაკვეთილი ხელით დრო ავტომატურად გამოიქვითება ჩვეულებრივი საათებიდან.',
  resolved: 'ჩანაწერი მოინიშნება გადაწყვეტილად.',
}

export const hourlyBandLabels: Record<HourlyBandKind, string> = {
  daytime: 'დღის საათები (10:00-21:00 · 1.0x)',
  daytime_excess: 'დღის ზედმეტი საათები (> განრიგი + 2 სთ · 1.0x)',
  evening: 'საღამოს საათები (21:00-00:00 · +10%)',
  night: 'ღამის საათები (00:00-10:00 · +30%)',
  rest_day: 'დასვენების დღე (+30%)',
  gps_job: 'GPS ობიექტი (+20 წთ · +30%)',
}

export const hourlyBandCompactLabels: Record<HourlyBandKind, string> = {
  daytime: 'დღე 1.0x',
  daytime_excess: 'ზედმეტი დღე 1.0x',
  evening: 'საღამო +10%',
  night: 'ღამე +30%',
  rest_day: 'დასვენება +30%',
  gps_job: 'GPS +30%',
}

export const hourlyBandDetails: Record<
  HourlyBandKind,
  {
    title: string
    window: string
    rateLabel: string
    badgeVariant: 'outline' | 'secondary' | 'blue' | 'purple' | 'orange'
  }
> = {
  daytime: {
    title: 'სტანდარტული',
    window: '10:00-21:00',
    rateLabel: '1.0x',
    badgeVariant: 'outline',
  },
  daytime_excess: {
    title: 'დღის ზედმეტი',
    window: '> განრიგი + 2 სთ',
    rateLabel: '1.0x',
    badgeVariant: 'orange',
  },
  evening: {
    title: 'საღამო',
    window: '21:00-00:00',
    rateLabel: '+10%',
    badgeVariant: 'secondary',
  },
  night: {
    title: 'ღამე',
    window: '00:00-10:00',
    rateLabel: '+30%',
    badgeVariant: 'secondary',
  },
  rest_day: {
    title: 'დასვენების დღე',
    window: 'არასამუშაო დღე',
    rateLabel: '+30%',
    badgeVariant: 'blue',
  },
  gps_job: {
    title: 'GPS ობიექტი',
    window: 'უპირატესი ტარიფი',
    rateLabel: '+30%',
    badgeVariant: 'purple',
  },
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
