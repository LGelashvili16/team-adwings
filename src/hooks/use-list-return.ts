import { useEffect, useEffectEvent, useMemo } from 'react'
import {
  useElementScrollRestoration,
  useRouterState,
} from '@tanstack/react-router'
import { z } from 'zod'
import { useHydrated } from './use-hydrated'

const listOriginSchema = z.object({
  search: z.record(z.string(), z.unknown()),
  index: z.number().int().min(0),
})

// Kept in the history entry instead of the URL, so detail links stay short and shareable while a
// page refresh still remembers the list.
declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The list a detail page was opened from: its filters and its history position. */
    listOrigin?: z.infer<typeof listOriginSchema>
  }
}

/**
 * The location of the page on screen. While the next page loads, the router's own location
 * already points there, so a second click would otherwise record or follow the wrong page.
 */
function useShownLocation() {
  return useRouterState({
    select: (state) => state.resolvedLocation ?? state.location,
  })
}

/**
 * Navigation state for links from a list to a detail page. Links inside the detail page pass
 * `state={true}` to keep it.
 */
export function useListLinkState() {
  const location = useShownLocation()
  return useMemo(
    () => ({
      listOrigin: {
        search: { ...location.search },
        index: location.state.__TSR_index,
      },
    }),
    [location],
  )
}

export type ListLinkState = ReturnType<typeof useListLinkState>

/** The list to return to; null when the page was opened from elsewhere, such as a notification. */
export function useListOrigin() {
  // The server cannot see history state, so the first client render must not use it either.
  const hydrated = useHydrated()
  const { state } = useShownLocation()
  // The browser can restore an entry written by an older release, so its shape is checked.
  const origin = listOriginSchema.safeParse(state.listOrigin)
  return hydrated && origin.success ? origin.data : null
}

/**
 * Restores the scroll position of a list whose rows load after the page renders. The router
 * restores it on render, when only the shorter loading placeholder is there to scroll. A list with
 * its own scroll area passes that element's `data-scroll-restoration-id`.
 */
export function useListScrollRestoration(ready: boolean, id = 'app-content') {
  const entry = useElementScrollRestoration({ id })
  const restore = useEffectEvent(() => {
    const content = document.querySelector(
      `[data-scroll-restoration-id="${id}"]`,
    )
    if (content && entry?.scrollY) content.scrollTop = entry.scrollY
  })
  // The external system is the scroll container, which can only move once the rows exist.
  useEffect(() => {
    if (ready) restore()
  }, [ready])
}
