import { describe, expect, it, vi } from 'vitest'

vi.mock('./attendance.functions', () => ({ readMyAttendance: vi.fn() }))

const { untilClockInUnlocks } = await import('./attendance.queries')

const response = (
  serverNow: string,
  locks: {
    nightLock?: { endsAt: string }
    restPeriod?: { endsAt: string }
  } = {},
) => ({
  serverNow,
  nightLock: locks.nightLock ?? null,
  restPeriod: locks.restPeriod ?? null,
})

describe('untilClockInUnlocks', () => {
  const receivedAt = 1_000_000

  it('polls every minute without a lock', () => {
    expect(
      untilClockInUnlocks(response('2026-11-05T15:30:00Z'), receivedAt),
    ).toBe(60_000)
    expect(untilClockInUnlocks(undefined, receivedAt)).toBe(60_000)
  })

  it('refetches just after the rest period ends, measured from server time', () => {
    // At 19:59:30 local, 30 seconds remain; 10 seconds have passed since the response arrived.
    const data = response('2026-11-05T15:59:30Z', {
      restPeriod: { endsAt: '2026-11-05T16:00:00Z' },
    })
    expect(untilClockInUnlocks(data, receivedAt, receivedAt + 10_000)).toBe(
      21_000,
    )
  })

  it('ignores a device clock that is far ahead of the server', () => {
    const data = response('2026-11-05T15:59:30Z', {
      restPeriod: { endsAt: '2026-11-05T16:00:00Z' },
    })
    // receivedAt is the device time of the response, so only the elapsed time counts.
    const skewedReceivedAt = Date.parse('2026-11-05T17:00:00Z')
    expect(untilClockInUnlocks(data, skewedReceivedAt, skewedReceivedAt)).toBe(
      31_000,
    )
  })

  it('ignores a rest period that already ended, as on HR pages after 20:00', () => {
    const data = response('2026-11-05T16:30:00Z', {
      restPeriod: { endsAt: '2026-11-05T16:00:00Z' },
    })
    expect(untilClockInUnlocks(data, receivedAt, receivedAt)).toBe(60_000)
  })

  it('waits for the earlier of the night lock and the rest period', () => {
    const data = response('2026-11-05T15:59:50Z', {
      nightLock: { endsAt: '2026-11-05T18:00:00Z' },
      restPeriod: { endsAt: '2026-11-05T16:00:00Z' },
    })
    expect(untilClockInUnlocks(data, receivedAt, receivedAt)).toBe(11_000)
  })
})
