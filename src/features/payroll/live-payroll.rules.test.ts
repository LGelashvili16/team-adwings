import { describe, expect, it } from 'vitest'
import {
  isLivePayrollFinal,
  adjustmentsInPeriod,
  isDateInPeriod,
  livePayrollAmounts,
  livePayrollNeedsAttention,
  undatedAdjustmentIssue,
  ownPayrollView,
} from './live-payroll.rules'
import type {
  AttendancePayrollBreakdown,
  AttendancePayrollDailySummary,
  AttendancePayrollFlag,
  AttendancePayrollItem,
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
  it('adds the manual lines to the salary and subtracts fines', () => {
    expect(
      livePayrollAmounts({
        breakdown,
        adjustments: {
          bonusMinor: 1000,
          premiumMinor: 2000,
          fineMinor: 500,
          undatedCount: 0,
        },
      }),
    ).toEqual({
      salaryMinor: 233000,
      totalMinor: 235500,
    })
  })

  it('leaves salary and total unknown when the fixed base cannot be calculated', () => {
    const result = livePayrollAmounts({
      breakdown: { ...breakdown, fixedBaseNeedsConfirmation: true },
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

describe('ownPayrollView', () => {
  const item = (
    itemKind: AttendancePayrollItem['itemKind'],
    reviewStatus: AttendancePayrollItem['reviewStatus'],
    flags: AttendancePayrollFlag[],
    date = '2026-12-02',
    seconds: { calculated: number; effective: number } = {
      calculated: 0,
      effective: 0,
    },
  ) =>
    ({
      itemKind,
      reviewStatus,
      date,
      flags,
      calculatedSeconds: seconds.calculated,
      effectiveSeconds: seconds.effective,
    }) as AttendancePayrollItem
  const summary = (
    date: string,
    overrides: Partial<AttendancePayrollDailySummary>,
  ) =>
    ({
      date,
      salaryKind: 'monthly',
      scheduleKind: 'scheduled',
      totalWorkedSeconds: 0,
      restDayAmountMinor: 0,
      earnedMinor: 0,
      autoBonusMinor: 0,
      needsReviewCount: 0,
      reviewFlags: [],
      ...overrides,
    }) as AttendancePayrollDailySummary

  it('removes every automatic fixed extra and keeps only their hours', () => {
    const result = ownPayrollView({
      items: [
        item('fixed_overtime', 'approved', [], '2026-12-02', {
          calculated: 5400,
          effective: 5400,
        }),
        item('fixed_evening_premium', 'needs_review', [
          'overtime_needs_approval',
        ]),
        item('fixed_rest_day_bonus', 'resolved', [], '2026-12-05'),
        item('missing_scheduled_day', 'needs_review', [
          'incomplete_attendance',
        ]),
        item('salary_start_check', 'needs_review', ['salary_starts_mid_month']),
      ],
      days: [
        summary('2026-12-02', {
          totalWorkedSeconds: 10.5 * 3600,
          needsReviewCount: 3,
        }),
        summary('2026-12-05', {
          scheduleKind: 'day_off',
          totalWorkedSeconds: 3 * 3600,
        }),
      ],
      salaryKind: 'monthly',
    })

    expect(result.items.map((entry) => entry.itemKind)).toEqual([
      'missing_scheduled_day',
    ])
    expect(result.needsReviewCount).toBe(1)
    expect(result.days[0]).toMatchObject({
      extraWorkedSeconds: 5400,
      needsReviewCount: 1,
      reviewFlags: ['incomplete_attendance'],
    })
    expect(result.days[1]).toMatchObject({ extraWorkedSeconds: 3 * 3600 })
    expect(result.extraWorkedSeconds).toBe(5400 + 3 * 3600)
  })

  it('uses HR-corrected overtime hours, keeps declined hours and leaves hourly days untouched', () => {
    const hourlyDay = summary('2026-12-03', {
      salaryKind: 'hourly',
      earnedMinor: 18000,
      restDayAmountMinor: 0,
    })
    const result = ownPayrollView({
      items: [
        item('fixed_overtime', 'needs_review', [], '2026-12-02', {
          calculated: 7200,
          effective: 3600,
        }),
        item('fixed_overtime', 'voided', [], '2026-12-04', {
          calculated: 1800,
          effective: 0,
        }),
      ],
      days: [summary('2026-12-02', {}), hourlyDay, summary('2026-12-04', {})],
      salaryKind: 'monthly',
    })
    expect(result.days[0].extraWorkedSeconds).toBe(3600)
    expect(result.days[1]).toEqual({ ...hourlyDay, needsReviewCount: 0 })
    expect(result.days[2].extraWorkedSeconds).toBe(1800)
    expect(result.extraWorkedSeconds).toBe(3600 + 1800)
  })

  it('counts GPS travel as hours only: fixed travel joins the extra hours, approved hourly travel is reported', () => {
    const result = ownPayrollView({
      items: [
        item('fixed_gps_travel', 'needs_review', [], '2026-12-02', {
          calculated: 3240,
          effective: 3240,
        }),
        // A leg HR declined, for example nobody of this crew was in the vehicle, is left out.
        item('fixed_gps_travel', 'voided', [], '2026-12-04', {
          calculated: 1800,
          effective: 0,
        }),
        item('gps_travel', 'needs_review', ['gps_travel_over_planned']),
      ],
      days: [
        summary('2026-12-02', {}),
        summary('2026-12-03', {
          salaryKind: 'hourly',
          gpsTravelSeconds: 1500,
        }),
        summary('2026-12-04', {}),
      ],
      salaryKind: 'monthly',
    })
    expect(result.items.map((entry) => entry.itemKind)).toEqual(['gps_travel'])
    // Waiting GPS travel never holds the employee's day "in review".
    expect(result.needsReviewCount).toBe(0)
    expect(result.days[0].extraWorkedSeconds).toBe(3240)
    expect(result.days[2].extraWorkedSeconds).toBe(0)
    expect(result.extraWorkedSeconds).toBe(3240)
    expect(result.travelSeconds).toBe(3240 + 1500)
  })

  it('reports no extra hours without fixed-salary days', () => {
    expect(
      ownPayrollView({
        items: [],
        days: [summary('2026-12-03', { salaryKind: 'hourly' })],
        salaryKind: 'hourly',
      }).extraWorkedSeconds,
    ).toBeNull()
  })
})
