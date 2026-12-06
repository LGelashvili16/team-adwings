import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUrlFilterForm } from './use-url-filter-form'

type Props = { appliedQuery: string; draft: string }

function renderFilterForm(initial: Props) {
  const reset = vi.fn()
  const onDebouncedCommit = vi.fn()
  const hook = renderHook(
    ({ appliedQuery, draft }: Props) =>
      useUrlFilterForm({
        form: { reset },
        appliedKey: appliedQuery,
        urlValues: { q: appliedQuery },
        draft,
        isDraftApplied: draft.trim() === appliedQuery,
        onDebouncedCommit,
      }),
    { initialProps: initial },
  )
  return { ...hook, reset, onDebouncedCommit }
}

describe('useUrlFilterForm', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('commits a changed draft once typing pauses', () => {
    const { rerender, onDebouncedCommit } = renderFilterForm({
      appliedQuery: '',
      draft: '',
    })

    rerender({ appliedQuery: '', draft: 'ni' })
    act(() => vi.advanceTimersByTime(200))
    rerender({ appliedQuery: '', draft: 'nino' })
    act(() => vi.advanceTimersByTime(299))
    expect(onDebouncedCommit).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(1))
    expect(onDebouncedCommit).toHaveBeenCalledOnce()
    expect(onDebouncedCommit).toHaveBeenCalledWith('nino')
  })

  it('skips navigations that are already applied or pending', () => {
    const { result } = renderFilterForm({ appliedQuery: 'a', draft: 'a' })

    expect(result.current.claimNavigation('a')).toBe(false)
    expect(result.current.claimNavigation('b')).toBe(true)
    expect(result.current.claimNavigation('b')).toBe(false)
  })

  it('keeps the draft after its own commit but restores it after external navigation', () => {
    const { result, rerender, reset } = renderFilterForm({
      appliedQuery: '',
      draft: 'nin',
    })

    result.current.claimNavigation('nin')
    rerender({ appliedQuery: 'nin', draft: 'nino' })
    expect(reset).not.toHaveBeenCalled()

    rerender({ appliedQuery: 'from-history', draft: 'nino' })
    expect(reset).toHaveBeenCalledWith({ q: 'from-history' })
  })

  it('forgets pending commits on an explicit reset', () => {
    const { result, reset } = renderFilterForm({ appliedQuery: '', draft: '' })

    result.current.claimNavigation('pending')
    result.current.resetDraft({ q: '' })

    expect(reset).toHaveBeenCalledWith({ q: '' })
    expect(result.current.claimNavigation('pending')).toBe(true)
  })
})
