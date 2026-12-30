import { useRouter } from '@tanstack/react-router'
import { BackLink } from '#/components/common/back-link'
import { useListOrigin } from '#/hooks/use-list-return'
import type { ReactElement, ReactNode } from 'react'
import type { z } from 'zod'

/**
 * Returns to a list as it was left: filters, sorting, page and scroll position. The list's links
 * must pass `useListLinkState()` as their `state`.
 */
export function ListBackLink<T>({
  searchSchema,
  renderLink,
  children,
}: {
  /** The list route's own search schema. */
  searchSchema: z.ZodType<T>
  /** Receives null when the page was not opened from the list. */
  renderLink: (search: T | null) => ReactElement
  children: ReactNode
}) {
  const router = useRouter()
  const origin = useListOrigin()
  const search = searchSchema.safeParse(origin?.search)
  return (
    <BackLink
      render={renderLink(origin && search.success ? search.data : null)}
      onClick={(event) => {
        // Going back to the original entry also restores its scroll position. Modified clicks
        // keep the normal link, which opens the same filters in a new tab.
        if (
          !origin ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return
        const steps = origin.index - router.history.location.state.__TSR_index
        if (steps > 0) return
        event.preventDefault()
        // Zero on a second click while the list is still loading; it is already on its way.
        if (steps < 0) router.history.go(steps)
      }}
    >
      {children}
    </BackLink>
  )
}
