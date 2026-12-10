import { describe, expect, it } from 'vitest'
import { amountForOverrideSeconds } from './override-amount.rules'

const hourlyItem = {
  itemKind: 'hourly_earning' as const,
  // 12:43:34 priced at 260.52 GEL across daytime and evening bands.
  calculatedSeconds: 45814,
  calculatedAmountMinor: 26052,
  formula: {},
}

describe('amountForOverrideSeconds', () => {
  it('scales the calculated amount so the band mix is kept', () => {
    expect(amountForOverrideSeconds(hourlyItem, 45814)).toBe(26052)
    expect(amountForOverrideSeconds(hourlyItem, 36000)).toBe(20471)
    expect(amountForOverrideSeconds(hourlyItem, 0)).toBe(0)
  })

  it('offers nothing when pay does not depend on hours', () => {
    expect(
      amountForOverrideSeconds(
        { ...hourlyItem, itemKind: 'missing_scheduled_day' },
        3600,
      ),
    ).toBeNull()
    expect(
      amountForOverrideSeconds(
        { ...hourlyItem, itemKind: 'fixed_rest_day_bonus' },
        3600,
      ),
    ).toBeNull()
    expect(
      amountForOverrideSeconds({ ...hourlyItem, calculatedSeconds: 0 }, 3600),
    ).toBeNull()
  })

  it('scales an hourly rest-day bonus', () => {
    expect(
      amountForOverrideSeconds(
        {
          itemKind: 'fixed_rest_day_bonus',
          calculatedSeconds: 7200,
          calculatedAmountMinor: 4000,
          formula: { restDayBasis: 'hour' },
        },
        3600,
      ),
    ).toBe(2000)
  })
})
