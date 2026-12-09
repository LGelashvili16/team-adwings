import type { SplitAttendanceSession } from '#/features/payroll/attendance-payroll.types'

type DatedEntry = { date: string }

/** Marks the bar of a session strip that the chain bracket between two cards points at. */
export const SESSION_ANCHOR_ATTRIBUTE = 'data-session-anchor'

/** One overnight session joining two neighbouring cards of a run. */
export type SessionChainLink = {
  sessionId: string
  fromDate: string
  toDate: string
}

/** Cards that overnight sessions link card to card, with the sessions that join them. */
export type SessionChainRun<TEntry> = {
  entries: TEntry[]
  links: SessionChainLink[]
}

/** Key of two neighbouring cards joined by one overnight session, earlier date first. */
export function sessionChainKey(fromDate: string, toDate: string) {
  return `${fromDate}>${toDate}`
}

/** The session on the first card whose very next part is on the second card, if any. */
function continuingSessionId(
  from: DatedEntry,
  fromSessions: readonly SplitAttendanceSession[],
  to: DatedEntry,
  toSessions: readonly SplitAttendanceSession[],
): string | null {
  const session = fromSessions.find((candidate) => {
    const index = candidate.parts.findIndex((part) => part.date === from.date)
    return (
      index >= 0 &&
      candidate.parts.at(index + 1)?.date === to.date &&
      toSessions.some((other) => other.id === candidate.id)
    )
  })
  return session?.id ?? null
}

/**
 * Splits a week's ordered cards into runs: a run holds cards that one overnight session links
 * card to card, so they render as a single chain instead of separate cards. Each card's sessions
 * are only those it prices, so a day's unrelated cards never join a chain. Also returns the keys
 * of the joined pairs so the session strips can drop their now redundant "continues" links.
 */
export function chainEntriesBySession<TEntry extends DatedEntry>(
  entries: readonly TEntry[],
  sessionsFor: (entry: TEntry) => readonly SplitAttendanceSession[],
): { runs: SessionChainRun<TEntry>[]; links: Set<string> } {
  const runs: SessionChainRun<TEntry>[] = []
  const links = new Set<string>()
  let previous: { entry: TEntry; run: SessionChainRun<TEntry> } | null = null
  for (const entry of entries) {
    const sessionId = previous
      ? continuingSessionId(
          previous.entry,
          sessionsFor(previous.entry),
          entry,
          sessionsFor(entry),
        )
      : null
    if (previous && sessionId) {
      previous.run.entries.push(entry)
      previous.run.links.push({
        sessionId,
        fromDate: previous.entry.date,
        toDate: entry.date,
      })
      links.add(sessionChainKey(previous.entry.date, entry.date))
      previous = { entry, run: previous.run }
      continue
    }
    const run: SessionChainRun<TEntry> = { entries: [entry], links: [] }
    runs.push(run)
    previous = { entry, run }
  }
  return { runs, links }
}
