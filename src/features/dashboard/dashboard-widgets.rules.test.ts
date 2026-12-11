import { describe, expect, it } from 'vitest'
import {
  buildAllowanceMeter,
  buildLeaveMeters,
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
