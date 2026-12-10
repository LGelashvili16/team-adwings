import { describe, expect, it } from 'vitest'
import { createMonthContext } from './month-context.rules'
import { localDateTimeToUtcMs } from './local-time.rules'
import { findSplitSessions } from './split-sessions.rules'
import type { AttendanceSessionInput } from './evaluation.types'

const TZ = 'Asia/Tbilisi'

function at(date: string, clock: string) {
  const [hour, minute] = clock.split(':').map(Number)
  return new Date(localDateTimeToUtcMs(date, hour, minute, 0, TZ))
}

function session(
  id: string,
  start: [string, string],
  end: [string, string] | null,
  reviewState = 'approved',
): AttendanceSessionInput {
  return {
    id,
    workDate: start[0],
    timezone: TZ,
    startedAt: at(...start),
    endedAt: end ? at(...end) : null,
    autoClosedAt: null,
    reviewState,
  }
}

function splitSessions(sessions: AttendanceSessionInput[]) {
  return findSplitSessions(
    createMonthContext({
      month: '2026-12',
      today: '2026-12-09',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [],
      scheduleDays: [],
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions,
      decisionsByKey: new Map(),
    }),
  )
}

describe('findSplitSessions', () => {
  it('returns an overnight session once, with its part on each local day', () => {
    expect(
      splitSessions([
        session('night', ['2026-12-01', '10:00'], ['2026-12-02', '10:00']),
      ]),
    ).toEqual([
      {
        id: 'night',
        startedAt: at('2026-12-01', '10:00').toISOString(),
        endedAt: at('2026-12-02', '10:00').toISOString(),
        parts: [
          { date: '2026-12-01', seconds: 14 * 3600 },
          { date: '2026-12-02', seconds: 10 * 3600 },
        ],
      },
    ])
  })

  it('ignores same-day, midnight-ending, open and rejected sessions', () => {
    expect(
      splitSessions([
        session('day', ['2026-12-03', '09:00'], ['2026-12-03', '18:00']),
        session(
          'to-midnight',
          ['2026-12-04', '18:00'],
          ['2026-12-05', '00:00'],
        ),
        session('open', ['2026-12-05', '22:00'], null),
        session(
          'rejected',
          ['2026-12-06', '22:00'],
          ['2026-12-07', '02:00'],
          'rejected',
        ),
      ]),
    ).toEqual([])
  })

  it('keeps a session that starts in the previous month and orders by start', () => {
    const result = splitSessions([
      session('later', ['2026-12-10', '20:00'], ['2026-12-11', '04:00']),
      session(
        'from-november',
        ['2026-11-30', '22:00'],
        ['2026-12-01', '06:00'],
      ),
    ])
    expect(result.map((entry) => entry.id)).toEqual(['from-november', 'later'])
    expect(result[0]?.parts).toEqual([
      { date: '2026-11-30', seconds: 2 * 3600 },
      { date: '2026-12-01', seconds: 6 * 3600 },
    ])
  })
})
