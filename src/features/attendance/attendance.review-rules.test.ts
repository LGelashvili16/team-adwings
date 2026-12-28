import { describe, expect, it } from 'vitest'
import {
  DEFAULT_EARLY_START_GRACE_MINUTES,
  DEFAULT_LATE_START_GRACE_MINUTES,
  needsSessionReview,
  sessionMetrics,
  startDeviationBeyondGrace,
} from './attendance.rules'
import type { StartGrace } from './attendance.rules'
import {
  attendanceCorrectionSchema,
  attendanceAutoCheckoutSchema,
  attendanceClockUnblockSchema,
  attendanceListSchema,
} from './attendance.schemas'

const start = '2026-11-04T06:00:00Z'
const end = '2026-11-04T15:00:00Z'
const grace: StartGrace = {
  lateStartGraceMinutes: DEFAULT_LATE_START_GRACE_MINUTES,
  earlyStartGraceMinutes: DEFAULT_EARLY_START_GRACE_MINUTES,
}
describe('actual attendance and schedule deviations', () => {
  it.each([
    [
      '2026-11-04T04:00:00Z',
      '2026-11-04T16:00:00Z',
      12 * 3600,
      2 * 3600,
      0,
      0,
      3 * 3600,
    ],
    [
      '2026-11-04T05:00:00Z',
      '2026-11-04T14:00:00Z',
      9 * 3600,
      3600,
      0,
      3600,
      3600,
    ],
    ['2026-11-04T07:00:00Z', '2026-11-04T15:00:00Z', 8 * 3600, 0, 3600, 0, 0],
    [
      '2026-11-04T18:58:00Z',
      '2026-11-04T20:15:00Z',
      77 * 60,
      0,
      12 * 3600 + 58 * 60,
      0,
      77 * 60,
    ],
  ])(
    'measures %s through %s without deducting breaks',
    (
      from,
      to,
      seconds,
      earlyStartSeconds,
      lateSeconds,
      earlySeconds,
      outsideSeconds,
    ) => {
      expect(sessionMetrics(from, to, start, end, to, grace)).toMatchObject({
        seconds,
        earlyStartSeconds,
        lateSeconds,
        earlySeconds,
        outsideSeconds,
      })
    },
  )
  it('counts only actual portions outside the schedule, including sessions wholly before it', () => {
    expect(
      sessionMetrics(
        '2026-11-04T04:00:00Z',
        '2026-11-04T05:00:00Z',
        start,
        end,
        end,
        grace,
      ),
    ).toMatchObject({ earlyStartSeconds: 2 * 3600, outsideSeconds: 3600 })
    expect(
      sessionMetrics(start, null, start, end, '2026-11-04T16:00:00Z', grace),
    ).toMatchObject({ earlySeconds: 0, afterScheduleSeconds: 3600 })
  })
  it('uses whole elapsed seconds and keeps exactly the threshold within grace', () => {
    expect(DEFAULT_LATE_START_GRACE_MINUTES).toBe(15)
    expect(DEFAULT_EARLY_START_GRACE_MINUTES).toBe(5)
    expect(startDeviationBeyondGrace(900, 900)).toBe(0)
    expect(startDeviationBeyondGrace(900.9, 900)).toBe(0)
    expect(startDeviationBeyondGrace(901, 900)).toBe(901)
    expect(startDeviationBeyondGrace(0, 900)).toBe(0)
  })
})

/** Offsets a UTC instant by whole seconds for boundary cases. */
function shift(instant: string, offsetSeconds: number) {
  return new Date(Date.parse(instant) + offsetSeconds * 1000).toISOString()
}

describe('start grace periods', () => {
  it.each([
    ['1 second before the threshold', 899, 0],
    ['exactly at the threshold', 900, 0],
    ['1 second after the threshold', 901, 901],
  ])(
    'treats a clock-in %s of the 15 minute late grace by the full delay',
    (_, offset, lateSeconds) => {
      expect(
        sessionMetrics(shift(start, offset), end, start, end, end, grace),
      ).toMatchObject({ lateSeconds, earlyStartSeconds: 0, outsideSeconds: 0 })
    },
  )
  it('does not mark 10:00:01 as late for a 10:00 Tbilisi start', () => {
    expect(
      sessionMetrics('2026-11-04T06:00:01Z', end, start, end, end, grace)
        .lateSeconds,
    ).toBe(0)
  })
  it.each([
    ['1 second before the threshold', 299, 0, 0],
    ['exactly at the threshold', 300, 0, 0],
    ['1 second after the threshold', 301, 301, 301],
  ])(
    'counts early clock-in time %s of the 5 minute grace as outside the schedule',
    (_, offset, earlyStartSeconds, outsideSeconds) => {
      const metrics = sessionMetrics(
        shift(start, -offset),
        end,
        start,
        end,
        end,
        grace,
      )
      expect(metrics).toMatchObject({
        earlyStartSeconds,
        outsideSeconds,
        lateSeconds: 0,
      })
      // Recorded attendance is never reduced by the grace period.
      expect(metrics.seconds).toBe(9 * 3600 + offset)
    },
  )
  it('keeps time after the schedule as outside time when the early start is within grace', () => {
    expect(
      sessionMetrics(
        shift(start, -240),
        '2026-11-04T16:00:00Z',
        start,
        end,
        '2026-11-04T16:00:00Z',
        grace,
      ),
    ).toMatchObject({ earlyStartSeconds: 0, outsideSeconds: 3600 })
  })
  it('applies both thresholds to an overnight shift crossing local midnight', () => {
    // 22:00 to 07:00 in Asia/Tbilisi (UTC+4).
    const nightStart = '2026-11-04T18:00:00Z'
    const nightEnd = '2026-11-05T03:00:00Z'
    expect(
      sessionMetrics(
        shift(nightStart, 900),
        nightEnd,
        nightStart,
        nightEnd,
        nightEnd,
        grace,
      ),
    ).toMatchObject({ lateSeconds: 0 })
    expect(
      sessionMetrics(
        shift(nightStart, 901),
        nightEnd,
        nightStart,
        nightEnd,
        nightEnd,
        grace,
      ),
    ).toMatchObject({ lateSeconds: 901 })
    expect(
      sessionMetrics(
        shift(nightStart, -300),
        nightEnd,
        nightStart,
        nightEnd,
        nightEnd,
        grace,
      ),
    ).toMatchObject({ earlyStartSeconds: 0, outsideSeconds: 0 })
    expect(
      sessionMetrics(
        shift(nightStart, -301),
        nightEnd,
        nightStart,
        nightEnd,
        nightEnd,
        grace,
      ),
    ).toMatchObject({ earlyStartSeconds: 301, outsideSeconds: 301 })
  })
  it('uses the grace minutes retained on the session, including a disabled grace', () => {
    const custom = { lateStartGraceMinutes: 30, earlyStartGraceMinutes: 10 }
    expect(
      sessionMetrics(shift(start, 1800), end, start, end, end, custom),
    ).toMatchObject({ lateSeconds: 0 })
    expect(
      sessionMetrics(shift(start, 1801), end, start, end, end, custom),
    ).toMatchObject({ lateSeconds: 1801 })
    expect(
      sessionMetrics(shift(start, -600), end, start, end, end, custom),
    ).toMatchObject({ earlyStartSeconds: 0, outsideSeconds: 0 })
    const disabled = { lateStartGraceMinutes: 0, earlyStartGraceMinutes: 0 }
    expect(
      sessionMetrics(shift(start, 1), end, start, end, end, disabled),
    ).toMatchObject({ lateSeconds: 1 })
    expect(
      sessionMetrics(shift(start, -1), end, start, end, end, disabled),
    ).toMatchObject({ earlyStartSeconds: 1, outsideSeconds: 1 })
  })
  it('applies no grace on a day off, where all recorded time is outside the schedule', () => {
    const dayOff = '2026-11-08T06:00:00Z'
    expect(
      sessionMetrics(
        '2026-11-08T06:03:00Z',
        '2026-11-08T07:03:00Z',
        dayOff,
        dayOff,
        '2026-11-08T07:03:00Z',
        grace,
      ),
    ).toMatchObject({
      seconds: 3600,
      lateSeconds: 0,
      earlyStartSeconds: 0,
      outsideSeconds: 3600,
    })
  })
})

describe('session review warning', () => {
  it('uses elapsed session length rather than midnight for the warning', () => {
    expect(
      needsSessionReview('2026-11-04T18:58:00Z', '2026-11-04T20:15:00Z', 16),
    ).toBe(false)
    expect(needsSessionReview(start, '2026-11-04T22:00:00Z', 16)).toBe(true)
  })
  it('validates corrections, page bounds and configurable thresholds', () => {
    const value = {
      sessionId: '019a4fb0-1234-7000-8000-123456789012',
      revision: 1,
      reason: 'დროის გადამოწმება',
      start: '2026-11-04T10:00',
      end: '2026-11-04T19:00',
    }
    expect(attendanceCorrectionSchema.safeParse(value).success).toBe(true)
    // An empty end is a valid shape; the service accepts it only for a running session.
    expect(
      attendanceCorrectionSchema.safeParse({ ...value, end: '' }).success,
    ).toBe(true)
    for (const invalidEnd of [
      '2026-02-30T19:00',
      '2026-11-04T09:00',
      'invalid',
    ])
      expect(
        attendanceCorrectionSchema.safeParse({ ...value, end: invalidEnd })
          .success,
      ).toBe(false)
    const times = {
      eveningCheckoutTime: '19:00',
      morningCheckoutTime: '10:00',
      checkoutAllowanceMinutes: 30,
      restPeriodEndTime: '20:00',
      revision: 0,
    }
    expect(attendanceAutoCheckoutSchema.safeParse(times).success).toBe(true)
    for (const invalid of [
      { checkoutAllowanceMinutes: -1 },
      { checkoutAllowanceMinutes: 241 },
      { checkoutAllowanceMinutes: 1.5 },
      { eveningCheckoutTime: '11:59' },
      { eveningCheckoutTime: '24:00' },
      { eveningCheckoutTime: '7pm' },
      { morningCheckoutTime: '05:59' },
      { morningCheckoutTime: '14:01' },
      { restPeriodEndTime: '11:59' },
      { restPeriodEndTime: '24:00' },
      { restPeriodEndTime: undefined },
    ])
      expect(
        attendanceAutoCheckoutSchema.safeParse({ ...times, ...invalid })
          .success,
      ).toBe(false)
    const unblock = {
      blockId: '0195f7c2-6f3a-7b1e-9c2d-3e4f5a6b7c8d',
      sessionId: '0195f7c2-6f3a-7b1e-9c2d-3e4f5a6b7c8e',
      revision: 1,
      end: '2026-11-05T23:30',
      includeArrival: false,
      arrivedAt: '',
      reason: 'გასვლა დაავიწყდა',
    }
    expect(attendanceClockUnblockSchema.safeParse(unblock).success).toBe(true)
    expect(
      attendanceClockUnblockSchema.safeParse({ ...unblock, reason: ' აბგ ' })
        .success,
    ).toBe(false)
    // The arrival that morning is optional, required once switched on, and not before the end.
    const arrival = { ...unblock, includeArrival: true }
    expect(
      attendanceClockUnblockSchema.safeParse({
        ...arrival,
        arrivedAt: '2026-11-06T09:50',
      }).success,
    ).toBe(true)
    for (const arrivedAt of ['', '2026-11-05T23:00', '09:50'])
      expect(
        attendanceClockUnblockSchema.safeParse({ ...arrival, arrivedAt })
          .success,
      ).toBe(false)
    expect(attendanceListSchema.safeParse({ page: -1 }).success).toBe(false)
  })
})
