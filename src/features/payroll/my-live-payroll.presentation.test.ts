import { describe, expect, it } from 'vitest'
import {
  myLivePayrollBadges,
  myLivePayrollNote,
} from './my-live-payroll.presentation'

const base = {
  final: false,
  inProgress: true,
  needsReviewCount: 0,
  salaryKind: 'monthly' as const,
  salaryMinor: 100000,
  employment: 'confirmed' as const,
}

describe('myLivePayrollBadges', () => {
  it('labels a running month as preliminary', () => {
    expect(myLivePayrollBadges(base)).toEqual([
      { label: 'წინასწარი', variant: 'secondary' },
    ])
    expect(myLivePayrollNote(base)).toContain('არა გაცემული')
  })

  it('adds the pending review count and a missing salary warning', () => {
    expect(
      myLivePayrollBadges({
        ...base,
        needsReviewCount: 2,
        salaryKind: null,
        salaryMinor: null,
      }),
    ).toEqual([
      { label: 'წინასწარი', variant: 'secondary' },
      { label: 'გადამოწმებაშია (2)', variant: 'yellow' },
      { label: 'ხელფასი არ არის განსაზღვრული', variant: 'orange' },
    ])
  })

  it('marks a finished, fully reviewed month as final', () => {
    const view = { ...base, inProgress: false, final: true }
    expect(myLivePayrollBadges(view)).toEqual([
      { label: 'საბოლოო', variant: 'green' },
    ])
    expect(myLivePayrollNote(view)).toContain('დასრულებულია')
  })

  it('explains a finished month that still waits for review', () => {
    expect(
      myLivePayrollNote({ ...base, inProgress: false, needsReviewCount: 1 }),
    ).toContain('გადამოწმებაშია')
  })
})
