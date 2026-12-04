import { useEffect, useEffectEvent, useRef } from 'react'
import { SEARCH_DEBOUNCE_MS } from './use-debounced-search-draft'

/**
 * Connects a TanStack Form filter draft to filters committed in the URL, or in
 * local state for a picker whose search does not belong in the URL.
 *
 * - While the draft differs from the URL (`isDraftApplied` is false), the draft
 *   is committed after `delayMs` of inactivity.
 * - `claimNavigation(nextKey)` lets the caller skip navigations that are
 *   already applied or already on their way, and remembers its own commits.
 * - When the URL changes for another reason (Back/Forward, a link, a reset
 *   elsewhere), the form is reset to the URL values. A commit of this form
 *   keeps the draft untouched, so text typed after it is not lost.
 *
 * `appliedKey` must be a stable signature of every committed value the form
 * shows, for example `JSON.stringify` of the normalized search fields.
 */
export function useUrlFilterForm<TValues, TDraft>({
  form,
  appliedKey,
  urlValues,
  draft,
  isDraftApplied,
  onDebouncedCommit,
  delayMs = SEARCH_DEBOUNCE_MS,
}: {
  form: { reset: (values: TValues) => void }
  appliedKey: string
  /** Form values that represent the committed URL state. */
  urlValues: TValues
  /** The current form values; a change restarts the delay. */
  draft: TDraft
  isDraftApplied: boolean
  onDebouncedCommit: (draft: TDraft) => void
  delayMs?: number
}) {
  const pendingKeys = useRef(new Set<string>())
  const previousKey = useRef(appliedKey)

  const restoreFromUrl = useEffectEvent(() => form.reset(urlValues))
  // The form store is imperative state owned by TanStack Form, and the router
  // can change the URL without any event in this component, so following it
  // needs an effect.
  useEffect(() => {
    if (previousKey.current === appliedKey) return
    previousKey.current = appliedKey
    if (pendingKeys.current.delete(appliedKey)) return
    pendingKeys.current.clear()
    restoreFromUrl()
  }, [appliedKey])

  const commitDraft = useEffectEvent(() => onDebouncedCommit(draft))
  // A browser timer is an external system: schedule the delayed commit and
  // cancel it when the draft or the URL changes again, or on unmount.
  useEffect(() => {
    if (isDraftApplied) return
    const timer = setTimeout(commitDraft, delayMs)
    return () => clearTimeout(timer)
  }, [draft, isDraftApplied, appliedKey, delayMs])

  return {
    /** False when `nextKey` is already applied or pending; otherwise records it as this form's own navigation. */
    claimNavigation: (nextKey: string) => {
      if (nextKey === appliedKey || pendingKeys.current.has(nextKey)) {
        return false
      }
      pendingKeys.current.add(nextKey)
      return true
    },
    /** Resets the draft for an explicit reset action and forgets pending commits it supersedes. */
    resetDraft: (values: TValues) => {
      pendingKeys.current.clear()
      form.reset(values)
    },
  }
}
