import { describe, expect, it } from 'vitest'
import {
  addNonWorkingDaysSchema,
  nonWorkingDayRangeFormSchema,
  nonWorkingDaysYearSchema,
  removeNonWorkingDaySchema,
} from './company-non-working-days.schemas'
import { countRangeDays, datesInRange } from './company-non-working-days.rules'
import { formatDateRange } from './company-non-working-days.presentation'

describe('non-working day ranges', () => {
  it('expands an inclusive range across month and year ends', () => {
    expect(datesInRange('2026-12-31', '2027-01-02')).toEqual([
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ])
    expect(datesInRange('2027-01-01', '2027-01-01')).toEqual(['2027-01-01'])
    expect(countRangeDays('2027-01-02', '2027-01-01')).toBe(0)
    expect(datesInRange('2027-01-01', '2027-12-31')).toHaveLength(40)
  })

  it('labels single days and ranges compactly', () => {
    expect(formatDateRange('2027-01-01', '2027-01-01')).toBe('1 იანვარი 2027')
    expect(formatDateRange('2027-01-01', '2027-01-02')).toBe(
      '1 - 2 იანვარი 2027',
    )
    expect(formatDateRange('2026-12-31', '2027-01-02')).toBe(
      '31 დეკემბერი 2026 - 2 იანვარი 2027',
    )
  })
})

describe('non-working day input', () => {
  const day = { date: '2027-01-01', name: '  ახალი წელი  ' }

  it('trims names and accepts a bounded list of distinct dates', () => {
    expect(addNonWorkingDaysSchema.parse({ days: [day] })).toEqual({
      days: [{ date: '2027-01-01', name: 'ახალი წელი' }],
    })
  })

  it('rejects duplicates, empty or oversized lists, bad names and unknown keys', () => {
    for (const input of [
      { days: [] },
      { days: [day, day] },
      { days: [{ ...day, name: 'ა' }] },
      { days: [{ ...day, name: 'ა'.repeat(101) }] },
      { days: [{ ...day, date: '2027-02-30' }] },
      { days: [{ ...day, date: '1999-12-31' }] },
      { days: [day], extra: true },
      {
        days: Array.from({ length: 41 }, (_, index) => ({
          date: `2027-01-${String((index % 28) + 1).padStart(2, '0')}`,
          name: 'დღე',
        })),
      },
    ])
      expect(addNonWorkingDaysSchema.safeParse(input).success).toBe(false)
    expect(
      addNonWorkingDaysSchema.safeParse({ days: [{ ...day, name: 'ა' }] }).error
        ?.issues[0].message,
    ).toBe('დასახელება უნდა შეიცავდეს მინიმუმ 2 სიმბოლოს.')
  })

  it('accepts a single day or a forward range of at most 40 days in the form', () => {
    const form = (startDate: string, endDate: string) =>
      nonWorkingDayRangeFormSchema.safeParse({
        range: { startDate, endDate },
        name: 'საახალწლო დასვენება',
      })
    expect(form('2027-01-01', '2027-01-01').success).toBe(true)
    expect(form('2027-01-01', '2027-02-09').success).toBe(true)
    expect(form('2027-01-01', '2027-02-10').error?.issues[0].message).toBe(
      'ერთდროულად მაქსიმუმ 40 დღის მონიშვნაა შესაძლებელი.',
    )
    expect(form('2027-01-02', '2027-01-01').error?.issues[0].message).toBe(
      'დასრულების თარიღი დაწყებაზე ადრე ვერ იქნება.',
    )
  })

  it('validates identifiers and years', () => {
    expect(removeNonWorkingDaySchema.safeParse({ id: 'nope' }).success).toBe(
      false,
    )
    expect(nonWorkingDaysYearSchema.safeParse({ year: 2027 }).success).toBe(
      true,
    )
    expect(nonWorkingDaysYearSchema.safeParse({ year: 2027.5 }).success).toBe(
      false,
    )
    expect(nonWorkingDaysYearSchema.safeParse({ year: 1999 }).success).toBe(
      false,
    )
  })
})
