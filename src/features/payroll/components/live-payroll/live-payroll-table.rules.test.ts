import { describe, expect, it } from 'vitest'
import {
  countActiveLivePayrollFilters,
  describeEmptyLivePayroll,
} from './live-payroll-table.rules'

describe('countActiveLivePayrollFilters', () => {
  it('ignores whitespace-only search text and counts each narrowing filter', () => {
    const base = { q: '   ', onlyFlagged: false, period: 'all' } as const
    expect(countActiveLivePayrollFilters(base)).toBe(0)
    expect(
      countActiveLivePayrollFilters({
        q: 'ნინო',
        onlyFlagged: true,
        period: 'first',
      }),
    ).toBe(3)
  })
})

describe('describeEmptyLivePayroll', () => {
  it('names the period when only flagged salaries are requested', () => {
    expect(
      describeEmptyLivePayroll({
        onlyFlagged: true,
        query: '',
        period: 'second',
      }),
    ).toBe('არჩეულ პერიოდში გადასამოწმებელი ხელფასები არ არის')
    expect(
      describeEmptyLivePayroll({ onlyFlagged: true, query: '', period: 'all' }),
    ).toBe('გადასამოწმებელი ხელფასები არ არის')
  })

  it('distinguishes an unmatched search from an empty month', () => {
    expect(
      describeEmptyLivePayroll({
        onlyFlagged: false,
        query: 'ნინო',
        period: 'all',
      }),
    ).toBe('შესაბამისი თანამშრომელი არ მოიძებნა')
    expect(
      describeEmptyLivePayroll({
        onlyFlagged: false,
        query: '',
        period: 'all',
      }),
    ).toBe('ამ თვეში ხელფასები ჯერ არ არის')
  })
})
