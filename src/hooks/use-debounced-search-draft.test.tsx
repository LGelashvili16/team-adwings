import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDebouncedSearchDraft } from './use-debounced-search-draft'

describe('useDebouncedSearchDraft', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function renderDraft(initialValue: string) {
    const onCommit = vi.fn()
    const hook = renderHook(
      ({ value }: { value: string }) =>
        useDebouncedSearchDraft({ value, onCommit }),
      { initialProps: { value: initialValue } },
    )
    return { ...hook, onCommit }
  }

  it('commits the latest draft once typing pauses', () => {
    const { result, onCommit } = renderDraft('')

    act(() => result.current.setDraft('a'))
    act(() => vi.advanceTimersByTime(200))
    act(() => result.current.setDraft('ab'))
    act(() => vi.advanceTimersByTime(299))
    expect(onCommit).not.toHaveBeenCalled()

    act(() => vi.advanceTimersByTime(1))
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(onCommit).toHaveBeenCalledWith('ab')
  })

  it('follows an external value change and cancels the pending commit', () => {
    const { result, rerender, onCommit } = renderDraft('old')

    act(() => result.current.setDraft('typing'))
    rerender({ value: 'from-history' })
    expect(result.current.draft).toBe('from-history')

    act(() => vi.advanceTimersByTime(1000))
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('does not commit when the draft returns to the committed value', () => {
    const { result, onCommit } = renderDraft('same')

    act(() => result.current.setDraft('sam'))
    act(() => result.current.setDraft('same'))
    act(() => vi.advanceTimersByTime(1000))
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('keeps a trailing space when the committed value comes back trimmed', () => {
    const { result, rerender, onCommit } = renderDraft('')

    act(() => result.current.setDraft('john '))
    act(() => vi.advanceTimersByTime(300))
    expect(onCommit).toHaveBeenCalledWith('john ')

    rerender({ value: 'john' })
    expect(result.current.draft).toBe('john ')
    act(() => vi.advanceTimersByTime(1000))
    expect(onCommit).toHaveBeenCalledTimes(1)
  })

  it('commits immediately on demand and does not commit again after the delay', () => {
    const { result, rerender, onCommit } = renderDraft('')

    act(() => result.current.setDraft('now'))
    act(() => result.current.commitNow())
    expect(onCommit).toHaveBeenCalledWith('now')

    rerender({ value: 'now' })
    act(() => vi.advanceTimersByTime(1000))
    expect(onCommit).toHaveBeenCalledTimes(1)
  })

  it('cancels the pending commit on unmount', () => {
    const { result, unmount, onCommit } = renderDraft('')

    act(() => result.current.setDraft('leaving'))
    unmount()
    act(() => vi.advanceTimersByTime(1000))
    expect(onCommit).not.toHaveBeenCalled()
  })
})
