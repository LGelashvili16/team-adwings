import { describe, expect, it } from 'vitest'
import {
  buildAllowanceMeter,
  buildLeaveMeters,
  buildSalaryAdjustmentSummary,
  buildSalaryPayoutTrend,
} from './dashboard-widgets.rules'

describe('buildAllowanceMeter', () => {
  it('fills 100% when no days are used and shrinks as days are consumed', () => {
    expect(buildAllowanceMeter(4, 4)).toMatchObject({
      remaining: 4,
      annual: 4,
      used: 0,
      extra: 0,
      fillRatio: 1,
      percent: 100,
    })
    expect(buildAllowanceMeter(3, 4)).toMatchObject({
      remaining: 3,
      used: 1,
      fillRatio: 0.75,
      percent: 75,
    })
    expect(buildAllowanceMeter(0, 4)).toMatchObject({
      remaining: 0,
      used: 4,
      fillRatio: 0,
      percent: 0,
    })
  })

  it('caps carried-over balances at 100% without negative usage', () => {
    expect(buildAllowanceMeter(30, 24)).toMatchObject({
      remaining: 30,
      annual: 24,
      capacity: 30,
      used: 0,
      extra: 6,
      fillRatio: 1,
      percent: 100,
    })
    expect(buildAllowanceMeter(0, 0)).toMatchObject({
      fillRatio: 0,
      percent: 0,
    })
  })

  it('builds both day-off and vacation meters from a balance snapshot', () => {
    const meters = buildLeaveMeters({
      annualDays: 4,
      remainingDays: 2,
      vacationAnnualDays: 24,
      vacationRemainingDays: 18,
      includedDayOffDays: 4,
      revision: 1,
      year: 2026,
      resetYearly: true,
    })
    expect(meters.dayOff.percent).toBe(50)
    expect(meters.vacation.percent).toBe(75)
  })
})

describe('buildSalaryAdjustmentSummary', () => {
  it('combines bonuses and premiums and keeps the published total', () => {
    const summary = buildSalaryAdjustmentSummary({
      month: '2026-11',
      amountBasis: 'net',
      baseMinor: 200000,
      bonusMinor: 30000,
      premiumMinor: 10000,
      compensationMinor: 0,
      fineMinor: 10000,
      totalMinor: 230000,
    })
    expect(summary.rewardsMinor).toBe(40000)
    expect(summary.fineMinor).toBe(10000)
    expect(summary.totalMinor).toBe(230000)
  })
})

describe('buildSalaryPayoutTrend', () => {
  it('orders the latest six payouts oldest first and scales them to the largest', () => {
    const statements = [
      { month: '2026-11', totalMinor: 300000 },
      { month: '2026-10', totalMinor: 250000 },
      { month: '2026-09', totalMinor: 150000 },
      { month: '2026-08', totalMinor: 0 },
      { month: '2026-07', totalMinor: -5000 },
      { month: '2026-06', totalMinor: 200000 },
      { month: '2026-05', totalMinor: 999999 },
    ]

    const trend = buildSalaryPayoutTrend(statements)

    expect(trend.months.map((entry) => entry.month)).toEqual([
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
    ])
    expect(trend.months.map((entry) => entry.ratio)).toEqual([
      2 / 3,
      0,
      0,
      0.5,
      2.5 / 3,
      1,
    ])
    expect(trend.changePercent).toBe(20)
  })

  it('reports no change without a positive previous payout', () => {
    expect(
      buildSalaryPayoutTrend([{ month: '2026-11', totalMinor: 100000 }])
        .changePercent,
    ).toBeNull()
    expect(
      buildSalaryPayoutTrend([
        { month: '2026-11', totalMinor: 100000 },
        { month: '2026-10', totalMinor: 0 },
      ]).changePercent,
    ).toBeNull()
  })

  it('rounds a falling payout to one decimal place', () => {
    expect(
      buildSalaryPayoutTrend([
        { month: '2026-11', totalMinor: 200000 },
        { month: '2026-10', totalMinor: 300000 },
      ]).changePercent,
    ).toBe(-33.3)
  })
})
