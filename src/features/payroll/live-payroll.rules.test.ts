import { describe, expect, it } from 'vitest'
import {
  isLivePayrollFinal,
  linesInPeriod,
  adjustmentsInPeriod,
  isDateInPeriod,
  livePayrollAmounts,
  livePayrollNeedsAttention,
  undatedAdjustmentIssue,
  withoutHeldFixedBonuses,
} from './live-payroll.rules'
import type {
  AttendancePayrollBreakdown,
  AttendancePayrollFlag,
} from './attendance-payroll.types'
import type { MonthlyAdjustment } from './monthly.schemas'

const lines: MonthlyAdjustment[] = [
  { kind: 'bonus', date: '2026-11-15', amountMinor: 1000, reason: '' },
  { kind: 'premium', date: '2026-11-16', amountMinor: 2000, reason: '' },
  { kind: 'fine', date: '2026-11-30', amountMinor: 300, reason: 'დაგვიანება' },
  { kind: 'compensation', date: '2026-11-30', amountMinor: 9000, reason: '' },
  { kind: 'bonus', amountMinor: 500, reason: 'ძველი ჩანაწერი' },
]

describe('isDateInPeriod', () => {
  it('places day 15 in the first half and day 16 in the second', () => {
    expect(isDateInPeriod('2026-11-15', '2026-11', 'first')).toBe(true)
    expect(isDateInPeriod('2026-11-16', '2026-11', 'first')).toBe(false)
    expect(isDateInPeriod('2026-11-16', '2026-11', 'second')).toBe(true)
    expect(isDateInPeriod('2026-12-01', '2026-11', 'all')).toBe(false)
  })
})

describe('adjustmentsInPeriod', () => {
  it('filters by line date, skips compensation and counts undated lines in the whole month only', () => {
    expect(adjustmentsInPeriod(lines, '2026-11', 'all')).toEqual({
      bonusMinor: 1500,
      premiumMinor: 2000,
      fineMinor: 300,
      undatedCount: 1,
    })
    expect(adjustmentsInPeriod(lines, '2026-11', 'first')).toEqual({
      bonusMinor: 1000,
      premiumMinor: 0,
      fineMinor: 0,
      undatedCount: 1,
    })
    expect(adjustmentsInPeriod(lines, '2026-11', 'second')).toEqual({
      bonusMinor: 0,
      premiumMinor: 2000,
      fineMinor: 300,
      undatedCount: 1,
    })
  })
})

describe('undatedAdjustmentIssue', () => {
  const legacy: MonthlyAdjustment = {
    kind: 'bonus',
    amountMinor: 500,
    reason: 'ძველი ჩანაწერი',
  }

  it('keeps an untouched undated line but rejects a new or edited one', () => {
    expect(undatedAdjustmentIssue([legacy], [legacy])).toBeNull()
    expect(undatedAdjustmentIssue([], [legacy])).toBe(
      'მიუთითეთ თითოეული ჩანაწერის თარიღი.',
    )
    expect(
      undatedAdjustmentIssue([legacy], [{ ...legacy, amountMinor: 600 }]),
    ).not.toBeNull()
    // One legacy line cannot be duplicated into two.
    expect(undatedAdjustmentIssue([legacy], [legacy, legacy])).not.toBeNull()
  })
})

const breakdown = {
  totalEarnedMinor: 233000,
  fixedBaseNeedsConfirmation: false,
} as AttendancePayrollBreakdown

describe('livePayrollAmounts', () => {
  it('separates the attendance bonus from salary and subtracts fines from the total', () => {
    expect(
      livePayrollAmounts({
        breakdown,
        autoBonusMinor: 13000,
        adjustments: {
          bonusMinor: 1000,
          premiumMinor: 2000,
          fineMinor: 500,
          undatedCount: 0,
        },
      }),
    ).toEqual({
      salaryMinor: 220000,
      attendanceBonusMinor: 13000,
      totalMinor: 235500,
    })
  })

  it('leaves salary and total unknown when the fixed base cannot be calculated', () => {
    const result = livePayrollAmounts({
      breakdown: { ...breakdown, fixedBaseNeedsConfirmation: true },
      autoBonusMinor: 0,
      adjustments: {
        bonusMinor: 1000,
        premiumMinor: 0,
        fineMinor: 0,
        undatedCount: 0,
      },
    })
    expect(result.salaryMinor).toBeNull()
    expect(result.totalMinor).toBeNull()
  })
})

describe('livePayrollNeedsAttention', () => {
  it('flags pending reviews, missing salary, unconfirmed employment and undated lines', () => {
    const ready = {
      needsReviewCount: 0,
      breakdown,
      salaryKind: 'monthly' as const,
      employment: 'confirmed' as const,
      undatedCount: 0,
    }
    expect(livePayrollNeedsAttention(ready)).toBe(false)
    expect(livePayrollNeedsAttention({ ...ready, needsReviewCount: 1 })).toBe(
      true,
    )
    expect(livePayrollNeedsAttention({ ...ready, salaryKind: null })).toBe(true)
    expect(livePayrollNeedsAttention({ ...ready, employment: 'unknown' })).toBe(
      true,
    )
    expect(livePayrollNeedsAttention({ ...ready, undatedCount: 2 })).toBe(true)
  })
})

describe('linesInPeriod', () => {
  const periodLines: MonthlyAdjustment[] = [
    {
      kind: 'fine',
      date: '2026-11-20',
      amountMinor: 500,
      reason: 'დაგვიანება',
    },
    { kind: 'bonus', amountMinor: 1000, reason: 'ძველი' },
    { kind: 'bonus', date: '2026-11-03', amountMinor: 2000, reason: '' },
    { kind: 'compensation', date: '2026-11-04', amountMinor: 9000, reason: '' },
  ]

  it('orders the month by date, puts undated lines last and leaves out compensation', () => {
    expect(
      linesInPeriod(periodLines, '2026-11', 'all').map(
        (line) => line.amountMinor,
      ),
    ).toEqual([2000, 500, 1000])
  })

  it('keeps only dated lines of the chosen half', () => {
    expect(
      linesInPeriod(periodLines, '2026-11', 'first').map(
        (line) => line.amountMinor,
      ),
    ).toEqual([2000])
    expect(
      linesInPeriod(periodLines, '2026-11', 'second').map(
        (line) => line.amountMinor,
      ),
    ).toEqual([500])
  })
})

describe('isLivePayrollFinal', () => {
  const settled = {
    inProgress: false,
    needsReviewCount: 0,
    salaryMinor: 100000,
    employment: 'confirmed' as const,
    undatedCount: 0,
  }

  it('is final only after the month ends with nothing left to decide', () => {
    expect(isLivePayrollFinal(settled)).toBe(true)
    expect(isLivePayrollFinal({ ...settled, inProgress: true })).toBe(false)
    expect(isLivePayrollFinal({ ...settled, needsReviewCount: 1 })).toBe(false)
    expect(isLivePayrollFinal({ ...settled, salaryMinor: null })).toBe(false)
    expect(isLivePayrollFinal({ ...settled, employment: 'unknown' })).toBe(
      false,
    )
    expect(isLivePayrollFinal({ ...settled, undatedCount: 1 })).toBe(false)
  })
})

describe('withoutHeldFixedBonuses', () => {
  it('hides pending fixed bonuses and their review markers from the employee', () => {
    const item = (itemKind: string, reviewStatus: string, flags: string[]) => ({
      itemKind,
      reviewStatus,
      date: '2026-12-02',
      flags: flags as AttendancePayrollFlag[],
    })
    const result = withoutHeldFixedBonuses(
      [
        item('fixed_overtime', 'needs_review', ['overtime_needs_approval']),
        item('fixed_rest_day_bonus', 'approved', []),
        item('missing_scheduled_day', 'needs_review', [
          'incomplete_attendance',
        ]),
        item('salary_start_check', 'needs_review', [
          'salary_starts_mid_month',
        ]),
      ],
      [
        {
          date: '2026-12-02',
          needsReviewCount: 2,
          reviewFlags: [
            'overtime_needs_approval',
            'incomplete_attendance',
          ] as AttendancePayrollFlag[],
        },
      ],
    )
    expect(result.items.map((entry) => entry.itemKind)).toEqual([
      'fixed_rest_day_bonus',
      'missing_scheduled_day',
    ])
    expect(result.days).toEqual([
      {
        date: '2026-12-02',
        needsReviewCount: 1,
        reviewFlags: ['incomplete_attendance'],
      },
    ])
  })
})
