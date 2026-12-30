import { describe, expect, it } from 'vitest'
import { leaveKindSchema } from './leave.schemas'
import {
  formatLeaveDate,
  lastLeaveDayNote,
  leaveKindGroups,
  leaveNotificationTitle,
} from './leave.presentation'

describe('Georgian vacation dates', () => {
  it('displays the full Georgian month and preserves calendar dates', () => {
    expect(formatLeaveDate('2026-11-10')).toBe('10 ნოემბერი 2026')
    expect(formatLeaveDate('2027-01-01')).toBe('1 იანვარი 2027')
    expect(formatLeaveDate('2028-02-29')).toBe('29 თებერვალი 2028')
  })
})

describe('request type groups', () => {
  it('offers every request type exactly once', () => {
    expect(leaveKindGroups.flatMap((group) => [...group.kinds]).sort()).toEqual(
      [...leaveKindSchema.options].sort(),
    )
  })
})

describe('last day note', () => {
  it('counts the end date as leave and names the first day after it', () => {
    expect(lastLeaveDayNote('vacation', '2026-12-28')).toBe(
      '28 დეკემბერი შვებულების ბოლო დღეა და ისიც შვებულებაში ითვლება. 29 დეკემბერი უკვე აღარ შედის.',
    )
    expect(lastLeaveDayNote('sick_leave', '2026-12-31')).toContain(
      '1 იანვარი უკვე აღარ შედის.',
    )
  })
  it('explains the rule before a date is chosen', () => {
    expect(lastLeaveDayNote('unpaid_leave', '')).toBe(
      'დასრულების თარიღი შვებულების ბოლო დღეა და ისიც შვებულებაში ითვლება.',
    )
  })
})

describe('leave notification titles', () => {
  it('names the request type instead of a generic absence', () => {
    expect(leaveNotificationTitle('vacation', 'approved')).toBe(
      'შვებულების მოთხოვნა დამტკიცდა',
    )
    expect(leaveNotificationTitle('day_off', 'rejected')).toBe(
      'Day off-ის მოთხოვნა უარყოფილია',
    )
    expect(leaveNotificationTitle('day_off', 'modified')).toBe(
      'Day off-ის თარიღი შეიცვალა',
    )
    expect(leaveNotificationTitle('unpaid_day_off', 'modified')).toBe(
      'უხელფასო Day off-ის თარიღი შეიცვალა',
    )
    expect(leaveNotificationTitle('sick_leave', 'closed')).toBe(
      'ბიულეტენის დასრულება დაფიქსირდა',
    )
    for (const kind of ['day_off', 'vacation', 'sick_leave'] as const)
      for (const action of [
        'created',
        'approved',
        'rejected',
        'modified',
        'cancelled',
        'closed',
      ] as const)
        expect(leaveNotificationTitle(kind, action)).not.toContain('არყოფნ')
  })
})
