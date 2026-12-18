import { describe, expect, it } from 'vitest'
import { getMonthCalendarWeeks } from '#/features/payroll/attendance-payroll.calendar'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import {
  countReviewProgress,
  defaultExpandedDate,
  groupWeekEntriesByDay,
  nextWaitingDate,
} from './review-sheet.days'
import type { ReviewDayGroup } from './review-sheet.days'
import { groupEntriesByWeek } from './review-sheet.filters'
import { resolveStatusFilter } from './review-sheet.view'

function buildItem(
  overrides: Partial<AttendancePayrollItem>,
): AttendancePayrollItem {
  return {
    itemKey: 'item',
    itemKind: 'hourly_earning',
    date: '2026-12-01',
    title: '',
    note: '',
    sourceHash: 'hash',
    calculatedSeconds: 3600,
    effectiveSeconds: 3600,
    calculatedAmountMinor: 1000,
    effectiveAmountMinor: 1000,
    flags: [],
    reviewStatus: 'ready',
    stage: 'salary',
    formula: {},
    decision: null,
    ...overrides,
  }
}

function day(date: string, needsReviewCount: number): ReviewDayGroup {
  return {
    date,
    entries: [],
    needsReviewCount,
    workedSeconds: 0,
    amountMinor: 0,
    kindLabels: [],
  }
}

describe('groupWeekEntriesByDay', () => {
  it('merges a day’s items into one row with its worked time and non-voided pay', () => {
    const week = groupEntriesByWeek(
      getMonthCalendarWeeks('2026-12'),
      [
        buildItem({ itemKey: 'a', reviewStatus: 'needs_review' }),
        buildItem({
          itemKey: 'b',
          itemKind: 'fixed_overtime',
          effectiveAmountMinor: 4115,
          reviewStatus: 'needs_review',
        }),
        buildItem({
          itemKey: 'c',
          itemKind: 'fixed_overtime',
          effectiveAmountMinor: 9999,
          reviewStatus: 'voided',
        }),
        buildItem({ itemKey: 'd', date: '2026-12-02' }),
      ],
      [],
    ).at(0)
    if (!week) throw new Error('expected the first week')
    const dailyByDate = new Map([['2026-12-01', { totalWorkedSeconds: 50400 }]])

    const days = groupWeekEntriesByDay(week, dailyByDate)

    expect(days.map((entry) => entry.date)).toEqual([
      '2026-12-01',
      '2026-12-02',
    ])
    expect(days[0]).toMatchObject({
      needsReviewCount: 2,
      // Taken from the day, not the sum of item hours, which would count overtime twice.
      workedSeconds: 50400,
      amountMinor: 1000 + 4115,
      kindLabels: ['საათობრივი დარიცხვა', 'ზეგანაკვეთური სამუშაო'],
    })
    expect(days[0]?.entries).toHaveLength(3)
  })
})

describe('day navigation', () => {
  const days = [
    day('2026-12-01', 0),
    day('2026-12-02', 2),
    day('2026-12-03', 0),
    day('2026-12-04', 1),
  ]

  it('opens the first waiting day, or the only day shown', () => {
    expect(defaultExpandedDate(days)).toBe('2026-12-02')
    expect(defaultExpandedDate([day('2026-12-09', 0)])).toBe('2026-12-09')
    expect(
      defaultExpandedDate([day('2026-12-09', 0), day('2026-12-10', 0)]),
    ).toBeNull()
  })

  it('moves on to the next waiting day after the current one, wrapping around', () => {
    expect(nextWaitingDate(days, '2026-12-02')).toBe('2026-12-04')
    expect(nextWaitingDate(days, '2026-12-04')).toBe('2026-12-02')
    expect(nextWaitingDate([day('2026-12-02', 1)], '2026-12-02')).toBeNull()
  })
})

describe('review progress and default status', () => {
  it('counts decided items against everything that needed a decision', () => {
    expect(
      countReviewProgress([
        { reviewStatus: 'needs_review', decision: null },
        { reviewStatus: 'approved', decision: { version: 1 } },
        { reviewStatus: 'ready', decision: null },
        // A stale decision waits again.
        { reviewStatus: 'needs_review', decision: { version: 1 } },
      ]),
    ).toEqual({ decided: 1, total: 3 })
  })

  it('opens on waiting items until none are left, and keeps an explicit choice', () => {
    expect(resolveStatusFilter(null, 3)).toBe('needs_review')
    expect(resolveStatusFilter(null, 0)).toBe('all')
    expect(resolveStatusFilter('done', 3)).toBe('done')
  })
})
