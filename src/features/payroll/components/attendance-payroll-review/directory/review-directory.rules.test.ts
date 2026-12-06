import { describe, expect, it } from 'vitest'
import {
  countActiveReviewFilters,
  describeEmptyDirectory,
} from './review-directory.rules'

const baseSearch = {
  q: '',
  period: 'all',
  week: undefined,
  onlyFlagged: false,
  page: 1,
} as const

describe('countActiveReviewFilters', () => {
  it('ignores whitespace-only search text and counts each narrowing filter', () => {
    expect(countActiveReviewFilters({ ...baseSearch, q: '   ' })).toBe(0)
    expect(
      countActiveReviewFilters({
        ...baseSearch,
        q: 'ნინო',
        onlyFlagged: true,
        period: 'first',
        week: 2,
      }),
    ).toBe(4)
  })
})

describe('describeEmptyDirectory', () => {
  it('names the narrowest scope when only flagged records are requested', () => {
    const flagged = { onlyFlagged: true, query: '', period: 'first' } as const
    expect(describeEmptyDirectory({ ...flagged, hasWeek: true })).toBe(
      'არჩეულ კვირაში გადასამოწმებელი ჩანაწერები არ არის',
    )
    expect(describeEmptyDirectory({ ...flagged, hasWeek: false })).toBe(
      'არჩეულ პერიოდში გადასამოწმებელი ჩანაწერები არ არის',
    )
    expect(
      describeEmptyDirectory({ ...flagged, period: 'all', hasWeek: false }),
    ).toBe('გადასამოწმებელი ჩანაწერები არ არის')
  })

  it('distinguishes an unmatched search from an empty month', () => {
    const unflagged = {
      onlyFlagged: false,
      hasWeek: false,
      period: 'all',
    } as const
    expect(describeEmptyDirectory({ ...unflagged, query: 'ნინო' })).toBe(
      'შესაბამისი თანამშრომელი არ მოიძებნა',
    )
    expect(describeEmptyDirectory({ ...unflagged, query: '' })).toBe(
      'ამ თვეში გამოთვლები ჯერ არ არის',
    )
  })
})
