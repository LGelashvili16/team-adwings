import { describe, expect, it } from 'vitest'
import {
  attentionMonthStart,
  automaticCheckoutCutoff,
  zonedWallTimeInstant,
  sessionNeedsCheck,
  elapsedSeconds,
  formatAttendanceDuration,
  formatAttendanceDateTime,
  formatAttendanceTime,
  formatWorkedTime,
  startOfWorkWeek,
  attendanceWeek,
  sessionAwaitsReview,
  nightLockEndsAt,
  nightLockWindowStart,
  restPeriodAt,
} from './attendance.rules'

describe('attendance time display and calendar rules', () => {
  it('formats attendance durations as hours and rounded-up minutes without wrapping at 24 hours', () => {
    expect(formatAttendanceDuration(503 * 60)).toBe('08:23')
    expect(formatAttendanceDuration(502 * 60 + 1)).toBe('08:23')
    expect(formatAttendanceDuration(3599)).toBe('01:00')
    expect(formatAttendanceDuration(0)).toBe('00:00')
    expect(formatAttendanceDuration(-1)).toBe('00:00')
    expect(formatAttendanceDuration(25 * 3600 + 60)).toBe('25:01')
  })
  it('keeps hours above 24 and clamps negative time', () => {
    expect(formatWorkedTime(90061)).toBe('25:01:01')
    expect(formatWorkedTime(-1)).toBe('00:00:00')
    expect(elapsedSeconds('2026-11-04T07:00:00Z', '2026-11-04T06:00:00Z')).toBe(
      0,
    )
  })
  it('formats explicit company timezone values rather than host local times', () => {
    expect(formatAttendanceTime('2026-11-04T06:00:00Z', 'Asia/Tbilisi')).toBe(
      '10:00',
    )
    expect(
      formatAttendanceDateTime('2026-11-12T07:18:00Z', 'Asia/Tbilisi'),
    ).toBe('12 ნოემბერი, 2026, 11:18')
    expect(
      formatAttendanceDateTime('2026-12-31T22:05:00Z', 'Asia/Tbilisi'),
    ).toBe('1 იანვარი, 2027, 02:05')
  })
  it('uses ISO Monday weeks across month and year boundaries', () => {
    expect(startOfWorkWeek('2027-01-01')).toBe('2026-12-28')
    expect(startOfWorkWeek('2026-11-08')).toBe('2026-11-02')
  })
})

it('returns complete Monday to Sunday weeks across month and year boundaries', () => {
  expect(attendanceWeek('2026-11-12')).toEqual({
    start: '2026-11-09',
    end: '2026-11-15',
  })
  expect(attendanceWeek('2026-11-15')).toEqual({
    start: '2026-11-09',
    end: '2026-11-15',
  })
  expect(attendanceWeek('2027-01-01')).toEqual({
    start: '2026-12-28',
    end: '2027-01-03',
  })
})

describe('automaticCheckoutCutoff', () => {
  // Tbilisi is UTC+4 all year: 10:00 local is 06:00Z, 18:00 is 14:00Z, 19:00 is 15:00Z.
  const timezone = 'Asia/Tbilisi'
  const defaults = {
    timezone,
    eveningTime: '19:00',
    morningTime: '10:00',
    allowanceMinutes: 15,
    earlyStartGraceMinutes: 5,
  }
  const cutoff = (
    startedAt: string,
    scheduledEnd: string | null,
    scheduledStart: string | null = scheduledEnd
      ? '2026-11-05T06:00:00Z'
      : null,
    allowanceMinutes = 15,
    earlyStartGraceMinutes = 5,
  ) => {
    const result = automaticCheckoutCutoff({
      ...defaults,
      allowanceMinutes,
      earlyStartGraceMinutes,
      startedAt: new Date(startedAt),
      scheduledStart: scheduledStart ? new Date(scheduledStart) : null,
      scheduledEnd: scheduledEnd ? new Date(scheduledEnd) : null,
    })
    return { at: result.at.toISOString(), kind: result.kind }
  }
  it('closes a scheduled day at its end plus the allowance', () => {
    // 10:00-18:00: a forgotten clock-out closes at 18:15, not 19:00.
    expect(cutoff('2026-11-05T06:00:00Z', '2026-11-05T14:00:00Z')).toEqual({
      at: '2026-11-05T14:15:00.000Z',
      kind: 'evening',
    })
    // With no allowance it closes exactly at the scheduled end.
    expect(
      cutoff(
        '2026-11-05T06:00:00Z',
        '2026-11-05T14:00:00Z',
        '2026-11-05T06:00:00Z',
        0,
      ).at,
    ).toBe('2026-11-05T14:00:00.000Z')
  })
  it('never cuts a late shift before its scheduled end', () => {
    // 12:00-20:00 closes at 20:15.
    expect(
      cutoff(
        '2026-11-05T08:00:00Z',
        '2026-11-05T16:00:00Z',
        '2026-11-05T08:00:00Z',
      ),
    ).toEqual({ at: '2026-11-05T16:15:00.000Z', kind: 'evening' })
  })
  it('uses 19:00 on a day without scheduled hours', () => {
    expect(cutoff('2026-11-07T06:00:00Z', null)).toEqual({
      at: '2026-11-07T15:00:00.000Z',
      kind: 'evening',
    })
  })
  it('treats a start at or after the scheduled end as after-hours until 10:00 next morning', () => {
    for (const startedAt of [
      '2026-11-05T14:00:00Z',
      '2026-11-05T14:15:00Z',
      '2026-11-05T15:30:00Z',
    ])
      expect(cutoff(startedAt, '2026-11-05T14:00:00Z')).toEqual({
        at: '2026-11-06T06:00:00.000Z',
        kind: 'after_hours',
      })
    // Clock-out at 18:10, clock-in again at 18:13 after an 18:00 end: the allowance must not
    // close the new session at 18:15, two minutes later.
    expect(cutoff('2026-11-05T14:13:00Z', '2026-11-05T14:00:00Z')).toEqual({
      at: '2026-11-06T06:00:00.000Z',
      kind: 'after_hours',
    })
    // A start just before the end still closes at the end plus the allowance.
    expect(cutoff('2026-11-05T13:59:00Z', '2026-11-05T14:00:00Z')).toEqual({
      at: '2026-11-05T14:15:00.000Z',
      kind: 'evening',
    })
  })
  it('keeps the allowance for an early start before the shift', () => {
    // 08:00 start before a 10:00-18:00 shift closes at 18:15.
    expect(cutoff('2026-11-05T04:00:00Z', '2026-11-05T14:00:00Z')).toEqual({
      at: '2026-11-05T14:15:00.000Z',
      kind: 'evening',
    })
  })
  it('uses the evening time as the after-hours boundary on a day without scheduled hours', () => {
    expect(cutoff('2026-11-07T14:59:00Z', null).kind).toBe('evening')
    expect(cutoff('2026-11-07T15:00:00Z', null)).toEqual({
      at: '2026-11-08T06:00:00.000Z',
      kind: 'after_hours',
    })
  })
  it('treats 00:00 to 05:00 outside the schedule as after-hours closing at 10:00 the same morning', () => {
    expect(cutoff('2026-11-05T22:00:00Z', null)).toEqual({
      at: '2026-11-06T06:00:00.000Z',
      kind: 'after_hours',
    })
    expect(
      cutoff(
        '2026-11-06T00:59:00Z',
        '2026-11-06T14:00:00Z',
        '2026-11-06T06:00:00Z',
      ).kind,
    ).toBe('after_hours')
    expect(
      cutoff(
        '2026-11-06T01:00:00Z',
        '2026-11-06T14:00:00Z',
        '2026-11-06T06:00:00Z',
      ),
    ).toEqual({ at: '2026-11-06T14:15:00.000Z', kind: 'evening' })
  })
  it('never treats a start inside a scheduled night shift as after-hours', () => {
    // Shift 00:00-08:00 Tbilisi; clock-in at 00:10 closes at 08:15.
    expect(
      cutoff(
        '2026-11-05T20:10:00Z',
        '2026-11-06T04:00:00Z',
        '2026-11-05T20:00:00Z',
      ),
    ).toEqual({ at: '2026-11-06T04:15:00.000Z', kind: 'evening' })
    // Arriving an hour before that shift starts is beyond the 5 minute grace: night work.
    expect(
      cutoff(
        '2026-11-05T20:00:00Z',
        '2026-11-06T04:00:00Z',
        '2026-11-05T21:00:00Z',
      ).kind,
    ).toBe('after_hours')
  })
  it('counts an arrival within the early-start grace as the night shift', () => {
    // Shift 01:00-09:00 Tbilisi (21:00Z-05:00Z the evening before in UTC).
    const shift = ['2026-11-06T05:00:00Z', '2026-11-05T21:00:00Z'] as const
    // 00:55 is within the 5 minute grace: the shift, closing at 09:15 with no night lock.
    expect(cutoff('2026-11-05T20:55:00Z', ...shift)).toEqual({
      at: '2026-11-06T05:15:00.000Z',
      kind: 'evening',
    })
    // 00:54 is beyond it, and with no grace even 00:59 is night work closing at 10:00.
    expect(cutoff('2026-11-05T20:54:00Z', ...shift)).toEqual({
      at: '2026-11-06T06:00:00.000Z',
      kind: 'after_hours',
    })
    expect(cutoff('2026-11-05T20:59:00Z', ...shift, 15, 0).kind).toBe(
      'after_hours',
    )
  })
  it('uses the configured times', () => {
    expect(
      automaticCheckoutCutoff({
        timezone,
        eveningTime: '20:30',
        morningTime: '09:00',
        allowanceMinutes: 30,
        earlyStartGraceMinutes: 5,
        startedAt: new Date('2026-11-05T16:45:00Z'),
        scheduledStart: null,
        scheduledEnd: null,
      }),
    ).toEqual({ at: new Date('2026-11-06T05:00:00Z'), kind: 'after_hours' })
  })
  it('converts wall times across daylight saving changes', () => {
    expect(
      zonedWallTimeInstant('2026-01-15', '10:00', 'Europe/Berlin'),
    ).toEqual(new Date('2026-01-15T09:00:00Z'))
    expect(
      zonedWallTimeInstant('2026-03-29', '10:00', 'Europe/Berlin'),
    ).toEqual(new Date('2026-03-29T08:00:00Z'))
  })
})

describe('sessionNeedsCheck', () => {
  // A 09:00-18:00 Tbilisi day, worked exactly to schedule and clocked out by the employee.
  const session = {
    startedAt: '2026-11-05T05:00:00Z',
    endedAt: '2026-11-05T14:00:00Z',
    cutoffKind: 'evening',
    scheduleClosedAt: null,
    expectedStartAt: '2026-11-05T05:00:00Z',
    expectedEndAt: '2026-11-05T14:00:00Z',
    reviewState: 'pending',
    lateStartGraceMinutes: 15,
    earlyStartGraceMinutes: 5,
  }
  it('does not flag an evening automatic checkout by itself', () => {
    // Closed at 18:15, the scheduled end plus the 15-minute allowance; the rest period follows.
    const eveningClose = {
      ...session,
      endedAt: '2026-11-05T14:15:00Z',
      scheduleClosedAt: '2026-11-05T14:15:00Z',
    }
    expect(sessionNeedsCheck(eveningClose)).toBe(false)
  })
  it('flags more than 15 minutes after the scheduled end, but not a few minutes', () => {
    // Stayed until 18:15 and 18:16.
    expect(
      sessionNeedsCheck({ ...session, endedAt: '2026-11-05T14:15:00Z' }),
    ).toBe(false)
    expect(
      sessionNeedsCheck({ ...session, endedAt: '2026-11-05T14:16:00Z' }),
    ).toBe(true)
  })
  it('flags only an arrival more than 35 minutes before the scheduled start', () => {
    // 08:56 is within the 5-minute early grace; 08:40 is 20 minutes early, a common arrival.
    expect(
      sessionNeedsCheck({ ...session, startedAt: '2026-11-05T04:56:00Z' }),
    ).toBe(false)
    expect(
      sessionNeedsCheck({ ...session, startedAt: '2026-11-05T04:40:00Z' }),
    ).toBe(false)
    // 08:25 is exactly 35 minutes early, 08:24 is 36.
    expect(
      sessionNeedsCheck({ ...session, startedAt: '2026-11-05T04:25:00Z' }),
    ).toBe(false)
    expect(
      sessionNeedsCheck({ ...session, startedAt: '2026-11-05T04:24:00Z' }),
    ).toBe(true)
  })
  it('checks early and late time separately instead of adding them up', () => {
    // 30 minutes early and 10 minutes late: each is within its own limit.
    expect(
      sessionNeedsCheck({
        ...session,
        startedAt: '2026-11-05T04:30:00Z',
        endedAt: '2026-11-05T14:10:00Z',
      }),
    ).toBe(false)
  })
  it('ignores open sessions; they are handled by the long-session notice', () => {
    expect(
      sessionNeedsCheck({
        ...session,
        endedAt: null,
        cutoffKind: 'after_hours',
      }),
    ).toBe(false)
  })
  it('flags after-hours and non-working-day sessions until they are decided', () => {
    expect(sessionNeedsCheck(session)).toBe(false)
    expect(sessionNeedsCheck({ ...session, cutoffKind: 'after_hours' })).toBe(
      true,
    )
    expect(
      sessionNeedsCheck({
        ...session,
        expectedEndAt: session.expectedStartAt,
      }),
    ).toBe(true)
    expect(
      sessionNeedsCheck({
        ...session,
        cutoffKind: 'after_hours',
        reviewState: 'approved',
      }),
    ).toBe(false)
  })
})

describe('sessionAwaitsReview', () => {
  const base = {
    startedAt: '2026-11-03T06:00:00Z',
    endedAt: '2026-11-03T15:00:00Z',
    autoClosedAt: null,
    reviewState: 'pending',
    maxOpenHours: 16,
    cutoffKind: 'evening',
    scheduleClosedAt: null,
    expectedStartAt: '2026-11-03T06:00:00Z',
    expectedEndAt: '2026-11-03T15:00:00Z',
    lateStartGraceMinutes: 15,
    earlyStartGraceMinutes: 5,
  }
  const now = '2026-11-04T12:00:00Z'
  it('flags a finished after-hours session the employee closed themselves', () => {
    expect(
      sessionAwaitsReview({ ...base, cutoffKind: 'after_hours' }, now),
    ).toBe(true)
  })
  it('ignores ordinary sessions that merely start as pending', () => {
    expect(sessionAwaitsReview(base, now)).toBe(false)
  })
  it('flags undecided automatic closes only', () => {
    const autoClosed = { ...base, autoClosedAt: '2026-11-03T22:00:00Z' }
    expect(sessionAwaitsReview(autoClosed, now)).toBe(true)
    expect(
      sessionAwaitsReview({ ...autoClosed, reviewState: 'approved' }, now),
    ).toBe(false)
  })
  it('flags open sessions beyond their allowed length', () => {
    const open = { ...base, endedAt: null }
    expect(sessionAwaitsReview(open, '2026-11-03T21:59:59Z')).toBe(false)
    expect(sessionAwaitsReview(open, '2026-11-03T22:00:00Z')).toBe(true)
  })
})

describe('night clock-out lock', () => {
  const tz = 'Asia/Tbilisi'
  const afterHours = {
    cutoffKind: 'after_hours',
    // A 19:30 start closes at 10:00 the next morning.
    scheduleCutoffAt: new Date('2026-11-05T06:00:00Z'),
    timezone: tz,
  }
  it('locks only an after-hours session ended after local midnight, for three hours', () => {
    expect(nightLockWindowStart(afterHours)).toEqual(
      new Date('2026-11-04T20:00:00Z'),
    )
    expect(
      nightLockEndsAt(afterHours, new Date('2026-11-04T19:50:00Z')),
    ).toBeNull()
    expect(
      nightLockEndsAt(afterHours, new Date('2026-11-04T20:10:00Z')),
    ).toEqual(new Date('2026-11-04T23:10:00Z'))
    // The morning loophole: the same session ended at 09:30 locks until 12:30.
    expect(
      nightLockEndsAt(afterHours, new Date('2026-11-05T05:30:00Z')),
    ).toEqual(new Date('2026-11-05T08:30:00Z'))
  })
  it('never locks an ordinary or unclosed session', () => {
    expect(
      nightLockWindowStart({ ...afterHours, cutoffKind: 'evening' }),
    ).toBeNull()
    expect(
      nightLockWindowStart({ ...afterHours, scheduleCutoffAt: null }),
    ).toBeNull()
  })
})

describe('restPeriodAt', () => {
  // Tbilisi is UTC+4 all year: 18:00 local is 14:00Z, 19:00 is 15:00Z, 20:00 is 16:00Z.
  const timezone = 'Asia/Tbilisi'
  const at = (
    now: string,
    scheduledEnd: string | null,
    restEndTime = '20:00',
  ) =>
    restPeriodAt({
      now: new Date(now),
      workDate: '2026-11-05',
      timezone,
      scheduledEnd: scheduledEnd ? new Date(scheduledEnd) : null,
      eveningTime: '19:00',
      allowanceMinutes: 15,
      restEndTime,
    })

  it('ends at the configured rest end time', () => {
    // With 21:00 saved, 20:30 is still rest and 21:00 is open again.
    expect(at('2026-11-05T16:30:00Z', '2026-11-05T14:00:00Z', '21:00')).toEqual(
      {
        startsAt: new Date('2026-11-05T14:15:00Z'),
        endsAt: new Date('2026-11-05T17:00:00Z'),
      },
    )
    expect(
      at('2026-11-05T17:00:00Z', '2026-11-05T14:00:00Z', '21:00'),
    ).toBeNull()
  })

  it('starts at the scheduled end plus the allowance and lasts until 20:00', () => {
    // An 18:00 end with a 15 minute allowance: 18:14 is still open, 18:15 to 19:59 is rest.
    expect(at('2026-11-05T14:14:59Z', '2026-11-05T14:00:00Z')).toBeNull()
    expect(at('2026-11-05T14:15:00Z', '2026-11-05T14:00:00Z')).toEqual({
      startsAt: new Date('2026-11-05T14:15:00Z'),
      endsAt: new Date('2026-11-05T16:00:00Z'),
    })
    expect(at('2026-11-05T15:59:59Z', '2026-11-05T14:00:00Z')).not.toBeNull()
    expect(at('2026-11-05T16:00:00Z', '2026-11-05T14:00:00Z')).toBeNull()
  })

  it('starts at the evening clock-out time on a day without scheduled hours', () => {
    expect(at('2026-11-05T14:59:00Z', null)).toBeNull()
    expect(at('2026-11-05T15:00:00Z', null)?.startsAt).toEqual(
      new Date('2026-11-05T15:00:00Z'),
    )
  })

  it('has no rest period when the shift cutoff is at or after 20:00', () => {
    // A 19:45 end is cut off at 20:00, and a 21:00 end at 21:15.
    expect(at('2026-11-05T15:59:00Z', '2026-11-05T15:45:00Z')).toBeNull()
    expect(at('2026-11-05T16:30:00Z', '2026-11-05T17:00:00Z')).toBeNull()
  })

  it('never blocks the morning before the shift ends', () => {
    expect(at('2026-11-05T05:00:00Z', '2026-11-05T14:00:00Z')).toBeNull()
  })
})

describe('attentionMonthStart', () => {
  it('starts the dashboard attention window on the first day of the current month', () => {
    expect(attentionMonthStart('2026-12-18')).toBe('2026-12-01')
    expect(attentionMonthStart('2027-01-01')).toBe('2027-01-01')
  })
})
