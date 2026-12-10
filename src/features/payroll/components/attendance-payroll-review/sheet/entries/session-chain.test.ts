import { describe, expect, it } from 'vitest'
import type { SplitAttendanceSession } from '#/features/payroll/attendance-payroll.types'
import { chainEntriesBySession, sessionChainKey } from './session-chain'

const overnight: SplitAttendanceSession = {
  id: 'night',
  startedAt: '2026-12-01T07:16:00Z',
  endedAt: '2026-12-01T21:16:00Z',
  parts: [
    { date: '2026-12-01', seconds: 45840 },
    { date: '2026-12-02', seconds: 4560 },
  ],
}

type Entry = { key: string; date: string; sessions: SplitAttendanceSession[] }

const entry = (
  key: string,
  date: string,
  sessions: SplitAttendanceSession[] = [],
): Entry => ({ key, date, sessions })

const keys = (runs: Array<{ entries: Entry[] }>) =>
  runs.map((run) => run.entries.map((e) => e.key))

describe('chainEntriesBySession', () => {
  it('joins the two days of one overnight session', () => {
    const { runs, links } = chainEntriesBySession(
      [
        entry('a', '2026-12-01', [overnight]),
        entry('b', '2026-12-02', [overnight]),
        entry('c', '2026-12-03'),
      ],
      (e) => e.sessions,
    )
    expect(keys(runs)).toEqual([['a', 'b'], ['c']])
    expect(links.has(sessionChainKey('2026-12-01', '2026-12-02'))).toBe(true)
    expect(runs[0]?.links).toEqual([
      { sessionId: 'night', fromDate: '2026-12-01', toDate: '2026-12-02' },
    ])
  })

  it('keeps cards apart when the next card does not price that session', () => {
    const { runs, links } = chainEntriesBySession(
      [entry('a', '2026-12-01', [overnight]), entry('gps', '2026-12-02')],
      (e) => e.sessions,
    )
    expect(keys(runs)).toEqual([['a'], ['gps']])
    expect(links.size).toBe(0)
  })

  it('does not chain when another card sits between the two parts', () => {
    const { runs } = chainEntriesBySession(
      [
        entry('a', '2026-12-01', [overnight]),
        entry('other', '2026-12-01'),
        entry('b', '2026-12-02', [overnight]),
      ],
      (e) => e.sessions,
    )
    expect(keys(runs)).toEqual([['a'], ['other'], ['b']])
  })
})
