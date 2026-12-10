import { formatGeorgianDateTime } from '#/lib/date-format'

export function elapsedSeconds(start: string, end: string) {
  return Math.max(0, Math.floor((Date.parse(end) - Date.parse(start)) / 1000))
}

export function formatWorkedTime(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  return [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':')
}

export function formatAttendanceDuration(seconds: number) {
  // Keep the existing upward rounding of partial attendance minutes.
  const minutes = Math.max(0, Math.ceil(seconds / 60))
  return [Math.floor(minutes / 60), minutes % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':')
}

export function formatAttendanceTime(instant: string, timezone: string) {
  return new Intl.DateTimeFormat('ka-GE', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(instant))
}

export function formatAttendanceTimestamp(instant: string, timezone: string) {
  return formatGeorgianDateTime(instant, timezone, true)
}

export function startOfWorkWeek(date: string) {
  const value = new Date(`${date}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7))
  return value.toISOString().slice(0, 10)
}

/** Calendar arithmetic only; the caller supplies a company-local work date. */
export function attendanceWeek(date: string) {
  const start = startOfWorkWeek(date)
  const end = new Date(`${start}T12:00:00Z`)
  end.setUTCDate(end.getUTCDate() + 6)
  return { start, end: end.toISOString().slice(0, 10) }
}
export const DAILY_WORK_TARGET_SECONDS = 8 * 3600
export const DAILY_BREAK_ALLOWANCE_SECONDS = 3600
// Breaks are not automatically clocked out, so the continuous attendance target includes the break allowance.
export const DAILY_ATTENDANCE_TARGET_SECONDS =
  DAILY_WORK_TARGET_SECONDS + DAILY_BREAK_ALLOWANCE_SECONDS
export const DAILY_OVERTIME_NOTICE_SECONDS =
  DAILY_ATTENDANCE_TARGET_SECONDS + 3600
export const DEFAULT_AUTO_CLOSE_HOURS = 14

/** Minutes after the scheduled end at which a fixed monthly salary session closes automatically. */
export const DEFAULT_FIXED_SALARY_CHECKOUT_GRACE_MINUTES = 30
export const MAX_FIXED_SALARY_CHECKOUT_GRACE_MINUTES = 240

/**
 * Earlier automatic checkout for a clock-in. A fixed monthly salary is paid the
 * same however late the session runs, so an open session after the scheduled
 * end is almost always a forgotten checkout. Hourly pay depends on the hours,
 * so hourly, unknown salaries and days without scheduled hours keep only the
 * consecutive hour limit. A clock-in at or after the cutoff (returning to work
 * after an automatic checkout) also keeps only the hour limit.
 */
export function scheduleCheckoutCutoff({
  salaryKind,
  scheduledEnd,
  startedAt,
  graceMinutes,
}: {
  salaryKind: 'monthly' | 'hourly' | null
  /** Scheduled end of the workday; null on a day without scheduled hours. */
  scheduledEnd: Date | null
  startedAt: Date
  graceMinutes: number
}): Date | null {
  if (salaryKind !== 'monthly' || !scheduledEnd) return null
  const cutoff = new Date(scheduledEnd.getTime() + graceMinutes * 60_000)
  return startedAt < cutoff ? cutoff : null
}

/**
 * Start grace periods for schedule deviation labels. They are thresholds, not deductions:
 * - A first clock-in within the late-start grace after the scheduled start is not a late start.
 *   Beyond it, the full delay from the scheduled start is reported, because that is the real delay.
 * - A clock-in within the early-start grace before the scheduled start is neither an early start
 *   nor outside-schedule time. Earlier clock-ins count in full from the actual clock-in.
 * The company configures both in the attendance setting; each session copies them at check-in.
 * Recorded attendance seconds are never changed by these thresholds. The attendanceDays SQL
 * aggregate applies the same rule using the session's copied values.
 */
export const DEFAULT_LATE_START_GRACE_MINUTES = 15
export const DEFAULT_EARLY_START_GRACE_MINUTES = 5
export const MAX_START_GRACE_MINUTES = 60

/** Start grace minutes retained on a session. */
export type StartGrace = {
  lateStartGraceMinutes: number
  earlyStartGraceMinutes: number
}

/** Keep a start deviation only when its whole elapsed seconds exceed the grace period; exactly at the threshold is still within grace. */
export function startDeviationBeyondGrace(
  deviationSeconds: number,
  graceSeconds: number,
) {
  return Math.floor(deviationSeconds) > graceSeconds ? deviationSeconds : 0
}

/** Compare only actual recorded portions of an interval to its retained schedule. No break deduction or approval is inferred. */
export function sessionMetrics(
  startedAt: string,
  endedAt: string | null,
  expectedStartAt: string,
  expectedEndAt: string,
  now: string,
  grace: StartGrace,
) {
  const start = Date.parse(startedAt)
  const end = Date.parse(endedAt ?? now)
  const expectedStart = Date.parse(expectedStartAt)
  const expectedEnd = Date.parse(expectedEndAt)
  const seconds = (milliseconds: number) =>
    Math.max(0, Math.floor(milliseconds / 1000))
  // A day off or rest-day session has no schedule, so all of it is outside the schedule and no grace applies.
  if (expectedStart === expectedEnd)
    return {
      seconds: seconds(end - start),
      earlyStartSeconds: 0,
      lateSeconds: 0,
      earlySeconds: 0,
      afterScheduleSeconds: 0,
      outsideSeconds: seconds(end - start),
    }
  const earlyStartSeconds = startDeviationBeyondGrace(
    seconds(expectedStart - start),
    grace.earlyStartGraceMinutes * 60,
  )
  const before =
    earlyStartSeconds > 0 ? seconds(Math.min(end, expectedStart) - start) : 0
  const after = seconds(end - Math.max(start, expectedEnd))
  return {
    seconds: seconds(end - start),
    earlyStartSeconds,
    lateSeconds: startDeviationBeyondGrace(
      seconds(start - expectedStart),
      grace.lateStartGraceMinutes * 60,
    ),
    earlySeconds: endedAt ? seconds(expectedEnd - end) : 0,
    afterScheduleSeconds: after,
    outsideSeconds: before + after,
  }
}

export function needsSessionReview(
  startedAt: string,
  now: string,
  maxOpenHours: number,
) {
  return elapsedSeconds(startedAt, now) >= maxOpenHours * 3600
}

/**
 * A session waits for a reviewer when the system closed it automatically and nobody has decided
 * it yet, or while it stays open beyond its allowed length. Ordinary sessions also start as
 * `pending`, so the review state alone does not mean anything needs attention.
 */
export function sessionAwaitsReview(
  session: {
    startedAt: string
    endedAt: string | null
    autoClosedAt: string | null
    reviewState: string
    maxOpenHours: number
  },
  now: string,
) {
  if (session.autoClosedAt) return session.reviewState === 'pending'
  return (
    session.endedAt === null &&
    needsSessionReview(session.startedAt, now, session.maxOpenHours)
  )
}

export function formatAttendanceLocalInput(instant: string, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant))
  const get = (type: string) => parts.find((part) => part.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

export function formatAttendanceDateTime(instant: string, timezone: string) {
  return formatGeorgianDateTime(instant, timezone)
}
