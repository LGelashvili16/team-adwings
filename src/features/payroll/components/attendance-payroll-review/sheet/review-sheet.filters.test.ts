import { describe, expect, it } from 'vitest'
import { getMonthCalendarWeeks } from '#/features/payroll/attendance-payroll.calendar'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollItem,
} from '#/features/payroll/attendance-payroll.types'
import {
  countEntriesByStatus,
  filterReviewItems,
  filterWorkedOnlyDays,
  findWorkedOnlyDays,
  groupEntriesByWeek,
  matchesDayCategory,
  matchesItemCategory,
} from './review-sheet.filters'

function buildItem(
  overrides: Partial<AttendancePayrollItem> = {},
): AttendancePayrollItem {
  return {
    itemKey: 'item-1',
    itemKind: 'hourly_earning',
    date: '2026-11-02',
    title: 'საათობრივი',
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

function buildDay(
  overrides: Partial<AttendancePayrollDailySummary> = {},
): AttendancePayrollDailySummary {
  return {
    date: '2026-11-02',
    scheduleKind: 'scheduled',
    employed: true,
    scheduledSeconds: 28800,
    fulfilledShift: false,
    standardSeconds: 0,
    standardAmountMinor: 0,
    eveningSeconds: 0,
    eveningAmountMinor: 0,
    nightSeconds: 0,
    nightAmountMinor: 0,
    restDaySeconds: 0,
    restDayAmountMinor: 0,
    gpsSeconds: 0,
    gpsAmountMinor: 0,
    pendingGpsSeconds: 0,
    pendingGpsAmountMinor: 0,
    gpsWaitingCount: 0,
    totalWorkedSeconds: 0,
    earnedMinor: 0,
    autoBonusMinor: 0,
    hourlyEarnedMinor: 0,
    needsReviewCount: 0,
    itemCount: 0,
    hasMissingAttendance: false,
    hasGps: false,
    ...overrides,
  }
}

const noFilters = {
  selectedDate: null,
  status: 'all',
  category: 'all',
} as const

describe('review sheet categories', () => {
  it('matches evening and night items by their hourly band segments', () => {
    const nightItem = buildItem({
      formula: {
        segments: [{ band: 'night', seconds: 600, amountMinor: 100 }],
      },
    } as Partial<AttendancePayrollItem>)
    expect(matchesItemCategory(nightItem, 'evening_night')).toBe(true)
    expect(matchesItemCategory(buildItem(), 'evening_night')).toBe(false)
  })

  it('treats fixed rest-day bonuses and missing attendance flags as their categories', () => {
    expect(
      matchesItemCategory(
        buildItem({ itemKind: 'fixed_rest_day_bonus' }),
        'rest_day',
      ),
    ).toBe(true)
    expect(
      matchesItemCategory(
        buildItem({ flags: ['incomplete_attendance'] }),
        'missing',
      ),
    ).toBe(true)
    expect(
      matchesItemCategory(buildItem({ itemKind: 'gps_job_earning' }), 'gps'),
    ).toBe(true)
  })

  it('matches worked days by GPS time and day-off schedules', () => {
    expect(matchesDayCategory(buildDay({ gpsSeconds: 60 }), 'gps')).toBe(true)
    expect(
      matchesDayCategory(buildDay({ scheduleKind: 'day_off' }), 'rest_day'),
    ).toBe(true)
    expect(matchesDayCategory(buildDay(), 'missing')).toBe(false)
  })
})

describe('review sheet entry filtering', () => {
  const items = [
    buildItem({
      itemKey: 'a',
      date: '2026-11-02',
      reviewStatus: 'needs_review',
    }),
    buildItem({ itemKey: 'b', date: '2026-11-03', reviewStatus: 'ready' }),
    buildItem({ itemKey: 'c', date: '2026-11-03', reviewStatus: 'overridden' }),
    buildItem({ itemKey: 'd', date: '2026-11-10', reviewStatus: 'voided' }),
  ]
  const days = [
    buildDay({ date: '2026-11-02', totalWorkedSeconds: 3600 }),
    buildDay({
      date: '2026-11-04',
      totalWorkedSeconds: 7200,
      earnedMinor: 500,
    }),
    buildDay({ date: '2026-11-05', totalWorkedSeconds: 0 }),
  ]

  it('keeps only worked days that have no reviewable item', () => {
    expect(findWorkedOnlyDays(items, days).map((day) => day.date)).toEqual([
      '2026-11-04',
    ])
  })

  it('counts statuses for the selected day while ignoring status and category filters', () => {
    const workedOnly = findWorkedOnlyDays(items, days)
    expect(countEntriesByStatus(items, workedOnly, null)).toEqual({
      all: 5,
      needs_review: 1,
      done: 4,
    })
    expect(countEntriesByStatus(items, workedOnly, '2026-11-03')).toEqual({
      all: 2,
      needs_review: 0,
      done: 2,
    })
  })

  it('splits entries into waiting and done, with worked-only days counted as done', () => {
    const done = { ...noFilters, status: 'done' } as const
    const waiting = { ...noFilters, status: 'needs_review' } as const
    expect(filterReviewItems(items, done).map((item) => item.itemKey)).toEqual([
      'b',
      'c',
      'd',
    ])
    expect(
      filterReviewItems(items, waiting).map((item) => item.itemKey),
    ).toEqual(['a'])
    expect(filterWorkedOnlyDays(days, done)).toHaveLength(3)
    expect(filterWorkedOnlyDays(days, waiting)).toEqual([])
    expect(filterWorkedOnlyDays(days, noFilters)).toHaveLength(3)
  })

  it('groups entries by calendar week, sorts them by date and excludes voided items from totals', () => {
    const weeks = getMonthCalendarWeeks('2026-11')
    const groups = groupEntriesByWeek(
      weeks,
      items,
      findWorkedOnlyDays(items, days),
    )

    expect(groups.map((group) => group.week.weekNumber)).toEqual([2, 3])
    const [firstWeek, secondWeek] = groups
    expect(firstWeek.entries.map((entry) => entry.date)).toEqual([
      '2026-11-02',
      '2026-11-03',
      '2026-11-03',
      '2026-11-04',
    ])
    expect(firstWeek.needsReviewCount).toBe(1)
    expect(firstWeek.totalSeconds).toBe(3 * 3600 + 7200)
    expect(firstWeek.totalAmountMinor).toBe(3 * 1000 + 500)
    expect(secondWeek.totalAmountMinor).toBe(0)
  })
})
