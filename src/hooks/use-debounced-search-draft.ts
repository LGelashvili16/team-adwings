import { useEffect, useEffectEvent, useState } from 'react'

export const SEARCH_DEBOUNCE_MS = 300

/**
 * Local draft for a search box whose committed value lives elsewhere, usually
 * a validated URL search parameter.
 *
 * - Typing updates the draft immediately and commits it after `delayMs` of
 *   inactivity, so the URL and server query are not updated on every key.
 * - When the committed value changes from outside (Back/Forward, a filter
 *   reset or a link), the draft follows it. That adjustment happens during
 *   render, which React supports for state derived from a changed prop, so no
 *   synchronization effect is needed.
 * - Surrounding whitespace is not meaningful in a search: a draft that equals
 *   the committed value once trimmed counts as applied, so a schema that trims
 *   the URL value does not remove the space a person is still typing.
 * - `commitNow` skips the delay, for example on form submit.
 */
export function useDebouncedSearchDraft({
  value,
  onCommit,
  delayMs = SEARCH_DEBOUNCE_MS,
}: {
  /** The committed value, such as `search.q` from the router. */
  value: string
  onCommit: (draft: string) => void
  delayMs?: number
}) {
  const [draft, setDraft] = useState(value)
  const [committedValue, setCommittedValue] = useState(value)

  const isApplied = draft.trim() === value

  if (value !== committedValue) {
    setCommittedValue(value)
    if (draft.trim() !== value) setDraft(value)
  }

  const commit = useEffectEvent((next: string) => onCommit(next))

  // A browser timer is an external system: this effect schedules the delayed
  // commit and cancels it when the draft changes again, the committed value
  // changes, or the component unmounts.
  useEffect(() => {
    if (isApplied) return
    const timer = setTimeout(() => commit(draft), delayMs)
    return () => clearTimeout(timer)
  }, [draft, value, isApplied, delayMs])

  return {
    draft,
    setDraft,
    commitNow: () => {
      if (!isApplied) onCommit(draft)
    },
  }
}
