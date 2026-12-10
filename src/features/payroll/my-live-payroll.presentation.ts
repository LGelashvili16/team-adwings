import type { MyLivePayroll } from './live-payroll.types'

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
