import { useEffect, useState } from 'react'

/** How long an entry keeps its ახალი badge after the thread shows it. */
export const FRESH_ACTIVITY_MS = 12_000

type ActivityEntry = { id: string; own: boolean; unread: boolean }

/**
 * Returns the IDs that currently carry the ახალი badge: entries the server flagged as
 * unread when the thread mounted (new since this account last opened the complaint), and
 * entries by others that arrive live afterwards. The caller remounts the thread per
 * complaint and history page. Later refetches clear the server flag once the detail is
 * acknowledged, so the mount-time snapshot is what keeps those badges visible.
 */
export function useFreshComplaintActivity(
  entries: ReadonlyArray<ActivityEntry>,
) {
  const [known, setKnown] = useState<ReadonlySet<string>>(
    () => new Set(entries.map((entry) => entry.id)),
  )
  const [fresh, setFresh] = useState<ReadonlySet<string>>(
    () =>
      new Set(entries.filter((entry) => entry.unread).map((entry) => entry.id)),
  )
  // Record arrivals while rendering the new list, so the badge shows on the same paint.
  const arrived = entries.filter((entry) => !known.has(entry.id))
  if (arrived.length) {
    setKnown(new Set([...known, ...arrived.map((entry) => entry.id)]))
    const others = arrived.filter((entry) => !entry.own)
    if (others.length)
      setFresh(new Set([...fresh, ...others.map((entry) => entry.id)]))
  }
  useEffect(() => {
    // The timer is the external system: it removes the badges of the current batch.
    // A later arrival restarts it, so badges in a burst disappear together.
    if (!fresh.size) return
    const batch = [...fresh]
    const timer = window.setTimeout(() => {
      setFresh((current) => {
        const next = new Set(current)
        for (const id of batch) next.delete(id)
        return next
      })
    }, FRESH_ACTIVITY_MS)
    return () => window.clearTimeout(timer)
  }, [fresh])
  return fresh
}
