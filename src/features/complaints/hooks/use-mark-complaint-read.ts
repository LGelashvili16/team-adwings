import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { acknowledgeComplaint } from '../complaints.functions'
import { complaintKeys } from '../complaints.queries'

/**
 * The mounted detail sheet acknowledges the revision it is displaying for the signed-in
 * account only. This effect synchronizes the server-side read receipt (an external system)
 * with what is on screen: it runs when the sheet opens and again when a live update shows a
 * newer revision. Queries, loaders and prefetches stay read-only.
 */
export function useMarkComplaintRead(
  actorId: string,
  id: string,
  revision: number | undefined,
) {
  const client = useQueryClient()
  useEffect(() => {
    if (revision === undefined) return
    const displayed = revision
    async function acknowledge() {
      try {
        const result = await acknowledgeComplaint({
          data: { id, revision: displayed },
        })
        if (result.ok)
          void client.invalidateQueries({
            queryKey: [...complaintKeys.all(actorId), 'list'],
          })
      } catch {
        // Keep the unread dot on failure; reopening the complaint retries the idempotent receipt.
      }
    }
    void acknowledge()
  }, [actorId, id, revision, client])
}
