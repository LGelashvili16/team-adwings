import { describe, expect, it } from 'vitest'
import {
  formatCalendarWeekHeading,
  formatCalendarWeekOption,
  formatGeorgianWeekdayDate,
  getMonthCalendarWeeks,
  resolveReviewDateRange,
  sliceAttendancePayrollSummary,
} from './attendance-payroll.calendar'
import { evaluateAttendancePayrollMonth } from './attendance-payroll/evaluate-month.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'

function buildSchedule(
  month: string,
  days: number,
  restDays: number[] = [],
): EmployeeScheduleDay[] {
  return Array.from({ length: days }, (_, index) => {
    const day = index + 1
    const date = `${month}-${String(day).padStart(2, '0')}`
    if (restDays.includes(day)) {
      return {
        date,
        kind: 'day_off',
        hours: null,
        source: 'company',
        workLocation: 'onsite',
        employeeVersion: 1,
        companyEffectiveFrom: '2026-01-01',
        timezone: 'Asia/Tbilisi',
      }
    }
    return {
      date,
      kind: 'scheduled',
      hours: { start: '10:00', end: '18:00' },
      source: 'company',
      workLocation: 'onsite',
      employeeVersion: 1,
      companyEffectiveFrom: '2026-01-01',
      timezone: 'Asia/Tbilisi',
    }
  })
}

describe('attendance-payroll calendar helpers', () => {
  it('splits November 2026 into 6 Monday-Sunday calendar weeks clipped to the month', () => {
    const weeks = getMonthCalendarWeeks('2026-11')
    expect(weeks).toHaveLength(6)

    // Nov 1, 2026 is Sunday -> slot 6
    expect(weeks[0].weekNumber).toBe(1)
    expect(weeks[0].startDate).toBe('2026-11-01')
    expect(weeks[0].endDate).toBe('2026-11-01')
    expect(weeks[0].days[6].date).toBe('2026-11-01')
    expect(weeks[0].days[0].date).toBeNull()

    // Nov 2-8 is Mon-Sun
    expect(weeks[1].startDate).toBe('2026-11-02')
    expect(weeks[1].endDate).toBe('2026-11-08')
    expect(weeks[1].days.map((d) => d.dayOfMonth)).toEqual([
      2, 3, 4, 5, 6, 7, 8,
    ])

    // Nov 30 is Monday -> slot 0
    expect(weeks[5].startDate).toBe('2026-11-30')
    expect(weeks[5].endDate).toBe('2026-11-30')
    expect(weeks[5].days[0].date).toBe('2026-11-30')
    expect(weeks[5].days[1].date).toBeNull()
  })

  it('formats Georgian weekday dates and week options cleanly', () => {
    const weeks = getMonthCalendarWeeks('2026-11')
    expect(formatCalendarWeekOption(weeks[0])).toMatch(/^კვირა 1 \(1 /)
    expect(formatCalendarWeekOption(weeks[1])).toMatch(/^კვირა 2 \(2-8 /)
    expect(formatCalendarWeekHeading(weeks[1])).toMatch(/^კვირა 2 · 2-8 /)
    expect(formatGeorgianWeekdayDate('2026-11-05')).toContain('ხუთშაბათი')
    expect(formatGeorgianWeekdayDate('2026-11-05')).toContain('5')
  })

  it('falls back gracefully when a week number exceeds a month week count', () => {
    // Feb 2026 has 5 calendar weeks (Feb 1 Sun .. Feb 28 Sat).
    const range = resolveReviewDateRange('2026-02', 'first', 6)
    expect(range.activeWeek).toBeNull()
    expect(range.activePeriod).toBe('first')
    expect(range.startDate).toBe('2026-02-01')
    expect(range.endDate).toBe('2026-02-15')
  })

  it('reconciles first-half and second-half fixed and hourly slices with the full month', () => {
    const scheduleDays = buildSchedule(
      '2026-11',
      30,
      [1, 7, 8, 14, 15, 21, 22, 28, 29],
    )

    // Hourly employee with work in both halves (Nov 5 daytime + evening, Nov 18 daytime + night, Nov 21 rest day)
    const hourlyEval = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-30',
      timezone: 'Asia/Tbilisi',
      employmentConfirmed: true,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      salaryTerms: [
        {
          version: 1,
          effectiveFrom: '2026-01-01',
          kind: 'hourly',
          amountBasis: 'net',
          amountMinor: 2000,
          currency: 'GEL',
        },
      ],
      scheduleDays,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 's1',
          workDate: '2026-11-05',
          timezone: 'Asia/Tbilisi',
          startedAt: new Date('2026-11-05T10:00:00+04:00'),
          endedAt: new Date('2026-11-05T22:00:00+04:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        {
          id: 's2',
          workDate: '2026-11-18',
          timezone: 'Asia/Tbilisi',
          startedAt: new Date('2026-11-18T10:00:00+04:00'),
          endedAt: new Date('2026-11-18T18:00:00+04:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        {
          id: 's3',
          workDate: '2026-11-21',
          timezone: 'Asia/Tbilisi',
          startedAt: new Date('2026-11-21T10:00:00+04:00'),
          endedAt: new Date('2026-11-21T15:00:00+04:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    const source = {
      month: '2026-11',
      salaryKind: 'hourly' as const,
      hasMixedSalaryKinds: false,
      fixedProrationComplete: false,
      proratedFixedMinor: 0,
      firstHalfProratedFixedMinor: 0,
      breakdown: hourlyEval.breakdown,
      dailySummaries: hourlyEval.dailySummaries,
      items: hourlyEval.items,
    }

    const first = sliceAttendancePayrollSummary(source, 'first')
    const second = sliceAttendancePayrollSummary(source, 'second')
    const week2 = sliceAttendancePayrollSummary(source, 'all', 2)

    expect(
      first.breakdown.totalWorkedSeconds + second.breakdown.totalWorkedSeconds,
    ).toBe(hourlyEval.breakdown.totalWorkedSeconds)
    expect(
      (first.breakdown.totalEarnedMinor ?? 0) +
        (second.breakdown.totalEarnedMinor ?? 0),
    ).toBe(hourlyEval.breakdown.totalEarnedMinor)
    expect(first.breakdown.eveningSeconds).toBe(3600)
    expect(second.breakdown.eveningSeconds).toBe(0)
    expect(first.breakdown.restDaySeconds).toBe(0)
    expect(second.breakdown.restDaySeconds).toBe(5 * 3600)
    // Week 2 (Nov 2-8) has only Nov 5's 12-hour session
    expect(week2.breakdown.totalWorkedSeconds).toBe(12 * 3600)
    expect(
      week2.days.find((d) => d.date === '2026-11-05')?.totalWorkedSeconds,
    ).toBe(12 * 3600)

    // Fixed monthly employee with odd tetri base (220001) -> floor(base / 2) for 1/2, remainder for 2/2
    const fixedEval = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-30',
      timezone: 'Asia/Tbilisi',
      employmentConfirmed: true,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      salaryTerms: [
        {
          version: 1,
          effectiveFrom: '2026-01-01',
          kind: 'monthly',
          amountBasis: 'net',
          amountMinor: 220001,
          currency: 'GEL',
        },
      ],
      scheduleDays,
      approvedLeaves: [],
      restDayPolicyTimeline: [
        {
          version: 1,
          effectiveFrom: '2026-01-01',
          restDayClockInAllowed: true,
          autoRestDayBonusEnabled: true,
        },
      ],
      sessions: [
        {
          id: 'f1',
          workDate: '2026-11-07',
          timezone: 'Asia/Tbilisi',
          startedAt: new Date('2026-11-07T10:00:00+04:00'),
          endedAt: new Date('2026-11-07T16:00:00+04:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    const fixedSource = {
      month: '2026-11',
      salaryKind: 'monthly' as const,
      hasMixedSalaryKinds: false,
      fixedProrationComplete: false,
      proratedFixedMinor: 0,
      firstHalfProratedFixedMinor: 0,
      breakdown: fixedEval.breakdown,
      dailySummaries: fixedEval.dailySummaries,
      items: fixedEval.items,
    }

    const fixedFirst = sliceAttendancePayrollSummary(fixedSource, 'first')
    const fixedSecond = sliceAttendancePayrollSummary(fixedSource, 'second')

    expect(fixedFirst.breakdown.standardAmountMinor).toBe(110000)
    expect(fixedSecond.breakdown.standardAmountMinor).toBe(110001)
    expect(
      (fixedFirst.breakdown.totalEarnedMinor ?? 0) +
        (fixedSecond.breakdown.totalEarnedMinor ?? 0),
    ).toBe(fixedEval.breakdown.totalEarnedMinor)
    // The rest-day bonus on Nov 7 belongs only to the first half; it is held until approved.
    const isBonus = (item: { itemKind: string }) =>
      item.itemKind === 'fixed_rest_day_bonus'
    expect(fixedFirst.items.some(isBonus)).toBe(true)
    expect(fixedSecond.items.some(isBonus)).toBe(false)
  })

  it('narrows salaryKind and hasMixedSalaryKinds per half-month and week inside a mid-month transition', () => {
    // December 2026: weekdays are all days except Sat/Sun (5,6,12,13,19,20,26,27).
    const scheduleDays = buildSchedule(
      '2026-12',
      31,
      [5, 6, 12, 13, 19, 20, 26, 27],
    )
    const mixedEval = evaluateAttendancePayrollMonth({
      month: '2026-12',
      today: '2026-12-31',
      timezone: 'Asia/Tbilisi',
      employmentConfirmed: true,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      salaryTerms: [
        {
          version: 1,
          effectiveFrom: '2026-01-01',
          kind: 'hourly',
          amountBasis: 'net',
          amountMinor: 2000,
          currency: 'GEL',
        },
        {
          version: 2,
          effectiveFrom: '2026-12-16',
          kind: 'monthly',
          amountBasis: 'net',
          amountMinor: 230000,
          currency: 'GEL',
        },
      ],
      scheduleDays,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'h-dec-3',
          workDate: '2026-12-03',
          timezone: 'Asia/Tbilisi',
          startedAt: new Date('2026-12-03T10:00:00+04:00'),
          endedAt: new Date('2026-12-03T18:00:00+04:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        {
          id: 'f-dec-22',
          workDate: '2026-12-22',
          timezone: 'Asia/Tbilisi',
          startedAt: new Date('2026-12-22T10:00:00+04:00'),
          endedAt: new Date('2026-12-22T18:00:00+04:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    const source = {
      month: '2026-12',
      salaryKind: 'monthly' as const,
      hasMixedSalaryKinds: mixedEval.hasMixedSalaryKinds,
      fixedProrationComplete: mixedEval.fixedProrationComplete,
      proratedFixedMinor: mixedEval.proratedFixedMinor,
      firstHalfProratedFixedMinor: mixedEval.firstHalfProratedFixedMinor,
      breakdown: mixedEval.breakdown,
      dailySummaries: mixedEval.dailySummaries,
      items: mixedEval.items,
    }

    // Whole month is mixed
    const full = sliceAttendancePayrollSummary(source, 'all')
    expect(full.hasMixedSalaryKinds).toBe(true)

    // 1/2 (Dec 1-15) is purely hourly
    const first = sliceAttendancePayrollSummary(source, 'first')
    expect(first.hasMixedSalaryKinds).toBe(false)
    expect(first.salaryKind).toBe('hourly')
    expect(first.breakdown.totalEarnedMinor).toBe(16000)

    // 2/2 (Dec 16-31) is purely monthly (prorated fixed base)
    const second = sliceAttendancePayrollSummary(source, 'second')
    expect(second.hasMixedSalaryKinds).toBe(false)
    expect(second.salaryKind).toBe('monthly')
    expect(second.breakdown.standardAmountMinor).toBe(
      mixedEval.proratedFixedMinor,
    )
    expect(second.breakdown.totalEarnedMinor).toBe(mixedEval.proratedFixedMinor)

    // Week 1 (Dec 1-6) is purely hourly
    const week1 = sliceAttendancePayrollSummary(source, 'all', 1)
    expect(week1.hasMixedSalaryKinds).toBe(false)
    expect(week1.salaryKind).toBe('hourly')
    expect(week1.breakdown.totalEarnedMinor).toBe(16000)

    // Week 3 (Dec 14-20) crosses Dec 16 -> mixed
    const week3 = sliceAttendancePayrollSummary(source, 'all', 3)
    expect(week3.hasMixedSalaryKinds).toBe(true)

    // Week 4 (Dec 21-27) is purely monthly -> reports fixed tariff (null weekly earned), not 0
    const week4 = sliceAttendancePayrollSummary(source, 'all', 4)
    expect(week4.hasMixedSalaryKinds).toBe(false)
    expect(week4.salaryKind).toBe('monthly')
    expect(week4.breakdown.standardAmountMinor).toBeNull()
    expect(week4.breakdown.totalEarnedMinor).toBeNull()
  })
})
