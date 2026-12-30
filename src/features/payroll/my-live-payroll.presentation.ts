import type { AttendancePayrollFlag } from './attendance-payroll.types'
import type { MyLivePayroll } from './live-payroll.types'

/**
 * Why a day of the employee's own payroll is still being checked, in their words. These are
 * facts about their own record; reviewers' notes and names stay internal.
 */
export const employeeReviewReasonLabels: Record<AttendancePayrollFlag, string> =
  {
    missing_scheduled_attendance: 'სამუშაო დღეს დასწრება არ დაფიქსირდა.',
    worked_on_unpaid_day:
      'დამტკიცებულ უხელფასო დღეს იმუშავეთ. HR ამოწმებს, ანაზღაურდება თუ არა ეს დღე.',
    short_rest_day_session: 'დასვენების დღეს 4 საათზე ნაკლები იმუშავეთ.',
    incomplete_attendance:
      'გასვლა არ დაფიქსირდა და სესია სისტემამ ავტომატურად დაასრულა, ან სესია ჯერ ღიაა.',
    forgotten_session_uncounted:
      'სამუშაო საათების შემდეგ დაწყებულ სესიაზე გასვლა არ დააფიქსირეთ, ამიტომ ის არ ჩაითვალა. ითვლება მხოლოდ რეალურად ნამუშევარი განრიგის საათები. HR გადაამოწმებს.',
    divisor_needs_review: 'თვის ხელფასის გაანგარიშება დაზუსტებას საჭიროებს.',
    excess_daytime_hours:
      'დღის საათები განრიგს და დასაშვებ დამატებით დროს აღემატება.',
    schedule_unknown: 'ამ დღის სამუშაო განრიგი არ არის განსაზღვრული.',
    gps_uncertain_visit: 'GPS ვიზიტი დაზუსტებას საჭიროებს.',
    gps_long_visit: 'GPS ვიზიტი ჩვეულებრივზე გრძელია და მოწმდება.',
    gps_travel_over_planned: 'GPS გზა მოწმდება.',
    gps_travel_not_returned: 'GPS გზა მოწმდება.',
    gps_travel_no_distance: 'GPS გზა მოწმდება.',
    gps_overlapping_visit:
      'GPS ზონები ერთმანეთს ემთხვევა: საერთო დრო ერთხელ ითვლება.',
    stale_override: 'ჩანაწერი შეიცვალა და თავიდან მოწმდება.',
    attendance_needs_check:
      'ნამუშევარი დრო განრიგის გარეთაა ან სესია ავტომატურად დასრულდა.',
    overtime_needs_approval: 'დამატებითი ანაზღაურება განხილვაშია.',
    auto_approval_retired: 'დამატებითი ანაზღაურება განხილვაშია.',
    salary_starts_mid_month: 'ხელფასის დაწყების თარიღი მოწმდება.',
  }

export type MyLivePayrollBadge = {
  label: string
  variant: 'yellow' | 'orange' | 'green' | 'secondary'
}

type StatusSource = Pick<
  MyLivePayroll,
  | 'final'
  | 'inProgress'
  | 'needsReviewCount'
  | 'salaryKind'
  | 'salaryMinor'
  | 'employment'
>

/**
 * Badges for the employee's own month. Everything is **წინასწარი** until the month has ended
 * and nothing waits for review, so a live figure never reads as a settled or paid amount.
 */
export function myLivePayrollBadges(view: StatusSource): MyLivePayrollBadge[] {
  const badges: MyLivePayrollBadge[] = [
    view.final
      ? { label: 'საბოლოო', variant: 'green' }
      : { label: 'წინასწარი', variant: 'secondary' },
  ]
  if (view.needsReviewCount > 0)
    badges.push({
      label: `გადამოწმებაშია (${view.needsReviewCount})`,
      variant: 'yellow',
    })
  if (view.salaryKind === null && view.employment !== 'not_employed')
    badges.push({ label: 'ხელფასი არ არის განსაზღვრული', variant: 'orange' })
  else if (view.salaryMinor === null && view.employment !== 'not_employed')
    badges.push({ label: 'ხელფასი ჯერ ვერ გამოითვალა', variant: 'orange' })
  return badges
}

/** One sentence on why the amount may still change, or that it is settled. */
export function myLivePayrollNote(view: StatusSource) {
  if (view.employment === 'not_employed')
    return 'ამ თვეში დასაქმების პერიოდი არ გაქვთ.'
  if (view.final)
    return 'თვე დასრულებულია და ყველა ჩანაწერი გადამოწმებულია. გაცემის თარიღს ბუღალტერია გაცნობებთ.'
  if (view.inProgress)
    return 'თვე ჯერ არ დასრულებულა. თანხა ახალი სამუშაო დროის დაფიქსირებისას იზრდება და შეიძლება შეიცვალოს. ეს გამომუშავებული თანხაა და არა გაცემული.'
  return 'თვე დასრულდა, მაგრამ ზოგი ჩანაწერი ჯერ გადამოწმებაშია. თანხა შეიძლება შეიცვალოს.'
}
