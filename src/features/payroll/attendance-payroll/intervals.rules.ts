/** Half-open UTC interval in epoch milliseconds: includes `startMs`, excludes `endMs`. */
export type UtcInterval = {
  startMs: number
  endMs: number
}

/** Subtracts a set of UTC exclusion intervals from [startMs, endMs], returning non-overlapping remaining intervals and exact subtracted seconds. */
export function subtractIntervals(
  startMs: number,
  endMs: number,
  exclusions: readonly UtcInterval[],
): { remaining: UtcInterval[]; subtractedSeconds: number } {
  if (endMs <= startMs) return { remaining: [], subtractedSeconds: 0 }
  const relevant = exclusions
    .map((ex) => ({
      startMs: Math.max(startMs, ex.startMs),
      endMs: Math.min(endMs, ex.endMs),
    }))
    .filter((ex) => ex.endMs > ex.startMs)
    .sort((a, b) => a.startMs - b.startMs)
  if (relevant.length === 0) {
    return { remaining: [{ startMs, endMs }], subtractedSeconds: 0 }
  }
  const merged: UtcInterval[] = [{ ...relevant[0] }]
  for (let i = 1; i < relevant.length; i++) {
    const prev = merged[merged.length - 1]
    const curr = relevant[i]
    if (curr.startMs <= prev.endMs) {
      prev.endMs = Math.max(prev.endMs, curr.endMs)
    } else {
      merged.push({ ...curr })
    }
  }
  const remaining: UtcInterval[] = []
  let cursor = startMs
  let subtractedMs = 0
  for (const ex of merged) {
    if (ex.startMs > cursor) {
      remaining.push({ startMs: cursor, endMs: ex.startMs })
    }
    subtractedMs += ex.endMs - ex.startMs
    cursor = Math.max(cursor, ex.endMs)
  }
  if (cursor < endMs) {
    remaining.push({ startMs: cursor, endMs })
  }
  return {
    remaining,
    subtractedSeconds: Math.round(subtractedMs / 1000),
  }
}

/** Exact closed duration of a session in whole seconds; open sessions count as zero. */
export function closedSessionSeconds(session: {
  startedAt: Date
  endedAt: Date | null
}) {
  if (!session.endedAt) return 0
  return Math.max(
    0,
    Math.round(
      (session.endedAt.getTime() - session.startedAt.getTime()) / 1000,
    ),
  )
}
