import { useEffect } from 'react'
import { acknowledgeLeave } from '../leave.functions'
import type { LeaveItem } from '../leave.types'

/**
 * The requester's own list acknowledges the reviewed revisions it is displaying. This effect
 * synchronizes the server-side seen receipt (an external system) with what is on screen; it
 * runs again only when a refetch shows different unread revisions. Queries stay read-only,
 * and the list is not refetched afterwards so its row dots stay visible during this visit.
 */
export function useAcknowledgeOwnLeave(
  items: ReadonlyArray<LeaveItem> | undefined,
  enabled: boolean,
) {
  const unread = enabled
    ? (items ?? [])
        .filter((item) => item.unread)
        .map((item) => `${item.id}:${item.revision}`)
        .join(',')
    : ''
  useEffect(() => {
    if (!unread) return
    const displayed = unread.split(',').map((entry) => {
      const [id, revision] = entry.split(':')
      return { id, revision: Number(revision) }
    })
    async function acknowledge() {
      try {
        await acknowledgeLeave({ data: { items: displayed } })
      } catch {
        // Keep the sidebar dot on failure; the next visit retries the idempotent receipt.
      }
    }
    void acknowledge()
  }, [unread])
}
