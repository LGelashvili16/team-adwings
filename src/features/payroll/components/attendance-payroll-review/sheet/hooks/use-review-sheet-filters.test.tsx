import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useReviewSheetFilters } from './use-review-sheet-filters'

describe('useReviewSheetFilters', () => {
  it('starts from the initial week and ignores the initial period when a week is given', () => {
    const { result } = renderHook(() =>
      useReviewSheetFilters({
        initialPeriod: 'second',
        initialWeek: 2,
        initialDate: '2026-11-05',
      }),
    )
    expect(result.current.filters).toMatchObject({
      period: 'all',
      week: 2,
      selectedDate: '2026-11-05',
    })
    expect(result.current.hasActiveFilters).toBe(true)
  })

  it('clears the week and selected day when a half-month period is chosen', () => {
    const { result } = renderHook(() =>
      useReviewSheetFilters({ initialWeek: 2, initialDate: '2026-11-05' }),
    )
    act(() => result.current.selectPeriod('first'))
    expect(result.current.filters).toMatchObject({
      period: 'first',
      week: null,
      selectedDate: null,
    })
  })

  it('resets the period when a week is chosen and keeps it when weeks are cleared', () => {
    const { result } = renderHook(() =>
      useReviewSheetFilters({ initialPeriod: 'second' }),
    )
    act(() => result.current.selectWeek(3))
    expect(result.current.filters).toMatchObject({ period: 'all', week: 3 })

    act(() => result.current.selectPeriod('first'))
    act(() => result.current.selectWeek(null))
    expect(result.current.filters).toMatchObject({
      period: 'first',
      week: null,
    })
  })

  it('drops the week and day but keeps the half and review filters when the month changes', () => {
    const { result } = renderHook(() =>
      useReviewSheetFilters({ initialWeek: 2, initialDate: '2026-11-05' }),
    )
    act(() => {
      result.current.setStatus('needs_review')
      result.current.changeMonth()
    })
    expect(result.current.filters).toMatchObject({
      period: 'all',
      week: null,
      selectedDate: null,
      status: 'needs_review',
    })

    act(() => {
      result.current.selectPeriod('second')
      result.current.changeMonth()
    })
    expect(result.current.filters.period).toBe('second')
  })

  it('toggles a selected day and resets every filter', () => {
    const { result } = renderHook(() => useReviewSheetFilters({}))
    expect(result.current.hasActiveFilters).toBe(false)

    act(() => result.current.toggleDate('2026-11-04'))
    expect(result.current.filters.selectedDate).toBe('2026-11-04')
    act(() => result.current.toggleDate('2026-11-04'))
    expect(result.current.filters.selectedDate).toBeNull()

    act(() => {
      result.current.setStatus('needs_review')
      result.current.setCategory('gps')
    })
    expect(result.current.hasActiveFilters).toBe(true)
    act(() => result.current.resetFilters())
    expect(result.current.filters).toEqual({
      period: 'all',
      week: null,
      selectedDate: null,
      status: 'all',
      category: 'all',
    })
  })
})
