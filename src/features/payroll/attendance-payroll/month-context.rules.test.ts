import { describe, expect, it } from 'vitest'
import { isIncompleteSession } from './month-context.rules'

describe('isIncompleteSession', () => {
  const closed = {
    id: 'session',
    workDate: '2026-12-11',
    timezone: 'Asia/Tbilisi',
    startedAt: new Date('2026-12-11T06:00:00Z'),
    endedAt: new Date('2026-12-11T14:00:00Z'),
    autoClosedAt: null,
    scheduleClosedAt: null,
    reviewState: 'pending',
  }
  it('trusts a session the employee clocked out of', () => {
    expect(isIncompleteSession(closed)).toBe(false)
  })
  it('needs review while open or after any automatic checkout', () => {
    expect(isIncompleteSession({ ...closed, endedAt: null })).toBe(true)
    expect(
      isIncompleteSession({ ...closed, autoClosedAt: closed.endedAt }),
    ).toBe(true)
    // Evening automatic checkout: the employee forgot to clock out, so the real departure is unknown.
    expect(
      isIncompleteSession({ ...closed, scheduleClosedAt: closed.endedAt }),
    ).toBe(true)
  })
})
