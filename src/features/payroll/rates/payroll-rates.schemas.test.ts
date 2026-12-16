import { describe, expect, it } from 'vitest'
import { DEFAULT_PAYROLL_RATE_RULES } from './payroll-rates.rules'
import {
  payrollGpsTravelRulesSchema,
  payrollRateBandsSchema,
  payrollRateRulesSchema,
  payrollRatesSearchSchema,
  savePayrollRatesSchema,
} from './payroll-rates.schemas'

describe('payroll rate schemas', () => {
  it('accepts the default rules and a night band crossing midnight', () => {
    expect(
      payrollRateRulesSchema.safeParse(DEFAULT_PAYROLL_RATE_RULES).success,
    ).toBe(true)
    expect(
      payrollRateBandsSchema.safeParse({
        daytimeStart: '06:00',
        eveningStart: '18:00',
        nightStart: '22:00',
      }).success,
    ).toBe(true)
  })

  it('bounds the GPS travel speed, buffer, road factor and review threshold with Georgian messages', () => {
    const travel = DEFAULT_PAYROLL_RATE_RULES.gpsTravel
    expect(
      payrollGpsTravelRulesSchema.safeParse({ ...travel, enabled: true })
        .success,
    ).toBe(true)
    const slow = payrollGpsTravelRulesSchema.safeParse({
      ...travel,
      citySpeedKmh: 10,
    })
    expect(slow.error?.issues[0]?.message).toBe(
      'სიჩქარე 20 კმ/სთ-ზე ნაკლები ვერ იქნება.',
    )
    for (const invalid of [
      { bufferMinutes: 121 },
      { roadFactorPercent: 90 },
      { reviewThresholdMinutes: 5 },
      { highwaySpeedKmh: 100.5 },
      { highwaySpeedKmh: 151 },
    ])
      expect(
        payrollGpsTravelRulesSchema.safeParse({ ...travel, ...invalid })
          .success,
      ).toBe(false)
  })

  it('rejects bands out of order, overlapping or off the 15-minute grid', () => {
    const outOfOrder = payrollRateBandsSchema.safeParse({
      daytimeStart: '10:00',
      eveningStart: '02:00',
      nightStart: '21:00',
    })
    expect(outOfOrder.success).toBe(false)
    expect(
      payrollRateBandsSchema.safeParse({
        daytimeStart: '10:00',
        eveningStart: '10:00',
        nightStart: '00:00',
      }).success,
    ).toBe(false)
    const offGrid = payrollRateBandsSchema.safeParse({
      daytimeStart: '10:10',
      eveningStart: '21:00',
      nightStart: '00:00',
    })
    expect(offGrid.success).toBe(false)
    expect(offGrid.error?.issues[0]?.message).toBe(
      'დრო უნდა იყოს 15 წუთის ჯერადი.',
    )
  })

  it('bounds percentages and minutes with Georgian messages', () => {
    const tooLow = payrollRateRulesSchema.safeParse({
      ...DEFAULT_PAYROLL_RATE_RULES,
      eveningPercent: 90,
    })
    expect(tooLow.error?.issues[0]?.message).toBe(
      'კოეფიციენტი 100%-ზე ნაკლები ვერ იქნება.',
    )
    expect(
      payrollRateRulesSchema.safeParse({
        ...DEFAULT_PAYROLL_RATE_RULES,
        gpsAllowanceMinutes: 121,
      }).success,
    ).toBe(false)
    expect(
      payrollRateRulesSchema.safeParse({
        ...DEFAULT_PAYROLL_RATE_RULES,
        extra: true,
      }).success,
    ).toBe(false)
  })

  it('keeps the GPS long visit limit between 1 hour and 48 hours', () => {
    const limit = (gpsLongVisitMinutes: number) =>
      payrollRateRulesSchema.safeParse({
        ...DEFAULT_PAYROLL_RATE_RULES,
        gpsLongVisitMinutes,
      })
    expect(limit(60).success).toBe(true)
    expect(limit(2880).success).toBe(true)
    expect(limit(59).error?.issues[0]?.message).toBe(
      'ზღვარი 60 წუთზე ნაკლები ვერ იქნება.',
    )
    expect(limit(2881).error?.issues[0]?.message).toBe(
      'მნიშვნელობა 2880 წუთს ვერ გადააჭარბებს.',
    )
  })

  it('accepts an empty reason but rejects a short one and an invalid start month', () => {
    const base = {
      effectiveMonth: '2027-01',
      rules: DEFAULT_PAYROLL_RATE_RULES,
      reason: 'ახალი კოლექტიური შეთანხმება',
      expectedVersion: 0,
    }
    expect(savePayrollRatesSchema.safeParse(base).success).toBe(true)
    expect(
      savePayrollRatesSchema.safeParse({ ...base, reason: '  ' }).data?.reason,
    ).toBe('')
    const { reason: _omitted, ...withoutReason } = base
    expect(savePayrollRatesSchema.safeParse(withoutReason).data?.reason).toBe(
      '',
    )
    expect(
      savePayrollRatesSchema.safeParse({ ...base, reason: 'ok' }).success,
    ).toBe(false)
    expect(
      savePayrollRatesSchema.safeParse({ ...base, effectiveMonth: '2027-13' })
        .success,
    ).toBe(false)
  })

  it('falls back to the first history page for malformed URLs', () => {
    expect(payrollRatesSearchSchema.parse({ historyPage: 'x' })).toEqual({
      historyPage: 1,
    })
    expect(payrollRatesSearchSchema.parse({ historyPage: '3' })).toEqual({
      historyPage: 3,
    })
  })
})
