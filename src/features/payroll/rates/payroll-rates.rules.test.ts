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
import {
  changedRuleCount,
  rateDifferences,
  rateSectionOfField,
} from './payroll-rates.presentation'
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

describe('GPS travel rules', () => {
  it('reads versions saved before paid travel existed with travel on (decision 9)', () => {
    const { gpsTravel: _added, ...stored } = DEFAULT_PAYROLL_RATE_RULES
    expect(normalizeStoredRateRules(stored).gpsTravel).toEqual({
      enabled: true,
      citySpeedKmh: 65,
      highwaySpeedKmh: 100,
      bufferMinutes: 0,
      roadFactorPercent: 130,
      reviewThresholdMinutes: 60,
    })
  })
})

describe('business trip rules', () => {
  it('reads versions saved before business trips existed as 30 GEL a day and 130% on rest days', () => {
    const { businessTrip: _added, ...stored } = DEFAULT_PAYROLL_RATE_RULES
    expect(normalizeStoredRateRules(stored).businessTrip).toEqual({
      dailyAllowanceMinor: 3000,
      restDayPercent: 130,
    })
  })

  it('treats a changed daily money as a real change', () => {
    expect(
      rateRulesEqual(DEFAULT_PAYROLL_RATE_RULES, {
        ...DEFAULT_PAYROLL_RATE_RULES,
        businessTrip: { dailyAllowanceMinor: 4000, restDayPercent: 130 },
      }),
    ).toBe(false)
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
        gps: {
          allowanceMinutes: 20,
          restDayPercent: 130,
          nightPercent: 130,
          eveningPercent: 110,
          bands: {
            nightStart: '00:00',
            eveningStart: '21:00',
            daytimeStart: '10:00',
          },
        },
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
        fixedOvertimePercent: 100,
        gpsLongVisitMinutes: 720,
        gpsTravel: {
          reviewThresholdMinutes: 60,
          roadFactorPercent: 130,
          bufferMinutes: 0,
          highwaySpeedKmh: 100,
          citySpeedKmh: 65,
          enabled: true,
        },
        businessTrip: { restDayPercent: 130, dailyAllowanceMinor: 3000 },
        daytimeAllowanceMinutes: 120,
      }),
    ) as RateRules
    expect(rateRulesEqual(reordered, DEFAULT_PAYROLL_RATE_RULES)).toBe(true)
    expect(
      rateRulesEqual(
        {
          ...DEFAULT_PAYROLL_RATE_RULES,
          gpsTravel: {
            ...DEFAULT_PAYROLL_RATE_RULES.gpsTravel,
            enabled: false,
          },
        },
        DEFAULT_PAYROLL_RATE_RULES,
      ),
    ).toBe(false)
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

describe('GPS rules', () => {
  it('reads versions saved before GPS had its own rules from that version', () => {
    const {
      gps: _added,
      fixedRestDayBasis: _basis,
      ...base
    } = DEFAULT_PAYROLL_RATE_RULES
    const legacy = {
      ...base,
      bands: {
        daytimeStart: '09:00',
        eveningStart: '20:00',
        nightStart: '23:00',
      },
      eveningPercent: 115,
      nightPercent: 135,
      hourlyRestDayPercent: 140,
      gpsPercent: 150,
      gpsAllowanceMinutes: 25,
    }
    expect(normalizeStoredRateRules(legacy).gps).toEqual({
      bands: {
        daytimeStart: '09:00',
        eveningStart: '20:00',
        nightStart: '23:00',
      },
      eveningPercent: 115,
      nightPercent: 135,
      restDayPercent: 140,
      allowanceMinutes: 25,
    })
    expect(normalizeStoredRateRules(base).gps).toEqual(
      DEFAULT_PAYROLL_RATE_RULES.gps,
    )
  })

  it('treats a GPS change as a real change that only managers see', () => {
    const changed: RateRules = {
      ...DEFAULT_PAYROLL_RATE_RULES,
      gps: {
        ...DEFAULT_PAYROLL_RATE_RULES.gps,
        bands: {
          ...DEFAULT_PAYROLL_RATE_RULES.gps.bands,
          eveningStart: '20:00',
        },
        allowanceMinutes: 30,
      },
    }
    expect(rateRulesEqual(changed, DEFAULT_PAYROLL_RATE_RULES)).toBe(false)
    expect(
      rateDifferences(DEFAULT_PAYROLL_RATE_RULES, changed, 'hourly'),
    ).toEqual([])
    const labels = rateDifferences(
      DEFAULT_PAYROLL_RATE_RULES,
      changed,
      'all',
    ).map((difference) => difference.label)
    // Moving the evening start changes both the daytime and evening windows.
    expect(labels).toHaveLength(3)
    expect(labels.every((label) => label.includes('GPS'))).toBe(true)
  })
})

describe('changedRuleCount', () => {
  const rules = DEFAULT_PAYROLL_RATE_RULES
  it('counts edits only in the group they belong to', () => {
    const edited: RateRules = {
      ...rules,
      eveningPercent: 125,
      bands: { ...rules.bands, nightStart: '23:00' },
      gps: { ...rules.gps, allowanceMinutes: 30 },
    }
    expect(changedRuleCount('clock', rules, edited)).toBe(2)
    expect(changedRuleCount('gps', rules, edited)).toBe(1)
    expect(changedRuleCount('fixed', rules, edited)).toBe(0)
    expect(changedRuleCount('review', rules, edited)).toBe(0)
  })
  it('counts a cleared number field and a changed basis as edits', () => {
    const edited: RateRules = {
      ...rules,
      fixedRestDayBasis: 'hour',
      shortRestDayMinutes: Number.NaN,
    }
    expect(changedRuleCount('fixed', rules, edited)).toBe(1)
    expect(changedRuleCount('review', rules, edited)).toBe(1)
  })
})

describe('rateSectionOfField', () => {
  it('maps form field names to the editor tab that shows them', () => {
    expect(rateSectionOfField('rules.bands.eveningStart')).toBe('clock')
    expect(rateSectionOfField('rules.hourlyRestDayPercent')).toBe('clock')
    expect(rateSectionOfField('rules.gps.bands.nightStart')).toBe('gps')
    expect(rateSectionOfField('rules.gps.allowanceMinutes')).toBe('gps')
    expect(rateSectionOfField('rules.fixedRestDayBasis')).toBe('fixed')
    expect(rateSectionOfField('rules.shortRestDayMinutes')).toBe('review')
    expect(rateSectionOfField('effectiveMonth')).toBeNull()
    expect(rateSectionOfField('reason')).toBeNull()
  })
})

describe('fixed overtime percent', () => {
  it('reads versions saved before it existed as 100%', () => {
    const { fixedOvertimePercent: _omitted, ...stored } =
      DEFAULT_PAYROLL_RATE_RULES
    expect(normalizeStoredRateRules(stored).fixedOvertimePercent).toBe(100)
    expect(
      normalizeStoredRateRules({ ...stored, fixedOvertimePercent: 150 })
        .fixedOvertimePercent,
    ).toBe(150)
  })
})

describe('GPS long visit review limit', () => {
  it('reads versions saved before it existed as 12 hours', () => {
    const { gpsLongVisitMinutes: _omitted, ...stored } =
      DEFAULT_PAYROLL_RATE_RULES
    expect(normalizeStoredRateRules(stored).gpsLongVisitMinutes).toBe(720)
    expect(
      normalizeStoredRateRules({ ...stored, gpsLongVisitMinutes: 600 })
        .gpsLongVisitMinutes,
    ).toBe(600)
  })
  it('is a review limit that counts as a change and shows only to managers', () => {
    const edited: RateRules = {
      ...DEFAULT_PAYROLL_RATE_RULES,
      gpsLongVisitMinutes: 600,
    }
    expect(rateRulesEqual(edited, DEFAULT_PAYROLL_RATE_RULES)).toBe(false)
    expect(changedRuleCount('review', DEFAULT_PAYROLL_RATE_RULES, edited)).toBe(
      1,
    )
    expect(rateSectionOfField('rules.gpsLongVisitMinutes')).toBe('review')
    expect(rateDifferences(DEFAULT_PAYROLL_RATE_RULES, edited)).toEqual([
      { label: 'GPS გრძელი ვიზიტის ზღვარი', before: '12 სთ', after: '10 სთ' },
    ])
    expect(
      rateDifferences(DEFAULT_PAYROLL_RATE_RULES, edited, 'hourly'),
    ).toEqual([])
  })
})
