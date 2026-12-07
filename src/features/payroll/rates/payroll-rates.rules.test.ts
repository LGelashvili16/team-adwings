import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAYROLL_RATE_RULES,
  bandAtLocalMinute,
  bandBoundaryMinutes,
  bandWindowLabel,
  earliestRateMonth,
  nextMonth,
  normalizeStoredRateRules,
  premiumLabel,
  rateRulesEqual,
  resolveRateRulesForMonth,
} from './payroll-rates.rules'
import { rateDifferences } from './payroll-rates.presentation'
import type { RateRules } from './payroll-rates.rules'

const withEvening = (eveningPercent: number): RateRules => ({
  ...DEFAULT_PAYROLL_RATE_RULES,
  eveningPercent,
})

describe('resolveRateRulesForMonth', () => {
  it('falls back to the built-in rules before any change starts', () => {
    const timeline = [
      { version: 1, effectiveMonth: '2027-01', rules: withEvening(115) },
    ]
    expect(resolveRateRulesForMonth([], '2026-12')).toEqual({
      rules: DEFAULT_PAYROLL_RATE_RULES,
      version: null,
    })
    expect(resolveRateRulesForMonth(timeline, '2026-12').version).toBeNull()
  })

  it('uses the latest change starting on or before the month', () => {
    const timeline = [
      { version: 2, effectiveMonth: '2027-03', rules: withEvening(120) },
      { version: 1, effectiveMonth: '2027-01', rules: withEvening(115) },
    ]
    expect(resolveRateRulesForMonth(timeline, '2027-01').version).toBe(1)
    expect(resolveRateRulesForMonth(timeline, '2027-02').version).toBe(1)
    expect(
      resolveRateRulesForMonth(timeline, '2027-05').rules.eveningPercent,
    ).toBe(120)
  })

  it('lets the newer version win when two changes start in the same month', () => {
    const timeline = [
      { version: 4, effectiveMonth: '2027-01', rules: withEvening(125) },
      { version: 3, effectiveMonth: '2027-01', rules: withEvening(115) },
    ]
    expect(
      resolveRateRulesForMonth(timeline, '2027-01').rules.eveningPercent,
    ).toBe(125)
  })
})

describe('band classification', () => {
  it('matches the original fixed bands by default', () => {
    const { bands } = DEFAULT_PAYROLL_RATE_RULES
    expect(bandAtLocalMinute(bands, 9 * 60 + 59)).toBe('night')
    expect(bandAtLocalMinute(bands, 10 * 60)).toBe('daytime')
    expect(bandAtLocalMinute(bands, 20 * 60 + 59)).toBe('daytime')
    expect(bandAtLocalMinute(bands, 21 * 60)).toBe('evening')
    expect(bandAtLocalMinute(bands, 0)).toBe('night')
  })

  it('supports a night band that crosses midnight', () => {
    const bands = {
      daytimeStart: '06:00',
      eveningStart: '18:00',
      nightStart: '22:00',
    }
    expect(bandAtLocalMinute(bands, 5 * 60 + 45)).toBe('night')
    expect(bandAtLocalMinute(bands, 6 * 60)).toBe('daytime')
    expect(bandAtLocalMinute(bands, 18 * 60)).toBe('evening')
    expect(bandAtLocalMinute(bands, 22 * 60)).toBe('night')
    expect(bandAtLocalMinute(bands, 23 * 60 + 59)).toBe('night')
    expect(bandBoundaryMinutes(bands)).toEqual([0, 360, 1080, 1320])
    expect(bandWindowLabel(bands, 'night')).toBe('22:00-06:00')
  })
})

describe('change windows and labels', () => {
  it('allows the current month only while none of its pay is issued', () => {
    expect(earliestRateMonth('2026-12', false)).toBe('2026-12')
    expect(earliestRateMonth('2026-12', true)).toBe('2027-01')
    expect(nextMonth('2026-12')).toBe('2027-01')
  })

  it('formats premiums and lists only the fields an audience is paid by', () => {
    expect(premiumLabel(100)).toBe('1.0x')
    expect(premiumLabel(115)).toBe('+15%')
    const after: RateRules = {
      ...DEFAULT_PAYROLL_RATE_RULES,
      bands: { ...DEFAULT_PAYROLL_RATE_RULES.bands, eveningStart: '20:00' },
      eveningPercent: 115,
      fixedRestDayBonusPercent: 150,
      shortRestDayMinutes: 180,
    }
    expect(
      rateDifferences(DEFAULT_PAYROLL_RATE_RULES, after).map((d) => d.label),
    ).toHaveLength(5)
    expect(
      rateDifferences(DEFAULT_PAYROLL_RATE_RULES, after, 'monthly'),
    ).toEqual([
      {
        label: 'დასვენების დღის ბონუსი (ფიქსირებული)',
        before: '+30%',
        after: '+50%',
      },
    ])
    const hourly = rateDifferences(
      DEFAULT_PAYROLL_RATE_RULES,
      after,
      'hourly',
    ).map((d) => d.label)
    expect(hourly).toContain('საღამოს საათები')
    expect(hourly).not.toContain('მოკლე ცვლის ზღვარი')
  })
})

describe('fixed rest-day bonus basis', () => {
  it('reads versions saved before the basis existed as per-day pricing', () => {
    const { fixedRestDayBasis: _added, ...stored } = DEFAULT_PAYROLL_RATE_RULES
    expect(normalizeStoredRateRules(stored).fixedRestDayBasis).toBe('day')
    expect(
      normalizeStoredRateRules({ ...stored, fixedRestDayBasis: 'hour' })
        .fixedRestDayBasis,
    ).toBe('hour')
  })

  it('treats a basis change as a real change shown to fixed-salary employees only', () => {
    const hourly: RateRules = {
      ...DEFAULT_PAYROLL_RATE_RULES,
      fixedRestDayBasis: 'hour',
    }
    expect(rateRulesEqual(hourly, DEFAULT_PAYROLL_RATE_RULES)).toBe(false)
    expect(
      rateDifferences(DEFAULT_PAYROLL_RATE_RULES, hourly, 'monthly'),
    ).toEqual([
      {
        label: 'დასვენების დღის ბონუსის გამოთვლა',
        before: 'სრული დღე',
        after: 'ნამუშევარი საათები',
      },
    ])
    expect(
      rateDifferences(DEFAULT_PAYROLL_RATE_RULES, hourly, 'hourly'),
    ).toEqual([])
  })
})

describe('rateRulesEqual', () => {
  it('ignores key order, as PostgreSQL jsonb reorders stored keys', () => {
    const reordered = JSON.parse(
      JSON.stringify({
        shortRestDayMinutes: 240,
        gpsPercent: 130,
        bands: {
          nightStart: '00:00',
          eveningStart: '21:00',
          daytimeStart: '10:00',
        },
        nightPercent: 130,
        eveningPercent: 110,
        hourlyRestDayPercent: 130,
        fixedRestDayBonusPercent: 130,
        fixedRestDayBasis: 'day',
        gpsAllowanceMinutes: 20,
        daytimeAllowanceMinutes: 120,
      }),
    ) as RateRules
    expect(rateRulesEqual(reordered, DEFAULT_PAYROLL_RATE_RULES)).toBe(true)
    expect(rateRulesEqual(withEvening(115), DEFAULT_PAYROLL_RATE_RULES)).toBe(
      false,
    )
    expect(
      rateRulesEqual(
        {
          ...DEFAULT_PAYROLL_RATE_RULES,
          bands: { ...DEFAULT_PAYROLL_RATE_RULES.bands, nightStart: '23:00' },
        },
        DEFAULT_PAYROLL_RATE_RULES,
      ),
    ).toBe(false)
  })
})
