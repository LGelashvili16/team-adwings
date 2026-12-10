import { describe, expect, it } from 'vitest'
import { formatLeaveDate, leaveNotificationTitle } from './leave.presentation'

describe('Georgian vacation dates', () => {
  it('displays the full Georgian month and preserves calendar dates', () => {
    expect(formatLeaveDate('2026-11-10')).toBe('10 ნოემბერი 2026')
    expect(formatLeaveDate('2027-01-01')).toBe('1 იანვარი 2027')
    expect(formatLeaveDate('2028-02-29')).toBe('29 თებერვალი 2028')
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
