import { describe, expect, it } from 'vitest'
import {
  buildAllowanceMeter,
  buildLeaveMeters,
  buildSalaryAdjustmentSummary,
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
  it('combines bonuses and premiums and computes proportional bar shares', () => {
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
    expect(summary.baseRatio).toBeCloseTo(200000 / 250000)
    expect(summary.rewardsRatio).toBeCloseTo(40000 / 250000)
    expect(summary.fineRatio).toBeCloseTo(10000 / 250000)
  })
})
