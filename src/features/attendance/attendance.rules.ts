import { formatGeorgianDateTime } from '#/lib/date-format'
import type { Permission } from '#/lib/authorization/permissions'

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
/** Long-session notice threshold copied to sessions; it never closes a session. */
export const DEFAULT_AUTO_CLOSE_HOURS = 14

/** Default company-local evening automatic clock-out time. */
export const DEFAULT_EVENING_CHECKOUT_TIME = '19:00'
/** Default company-local morning automatic clock-out time for after-hours sessions. */
export const DEFAULT_MORNING_CHECKOUT_TIME = '10:00'
/** Minutes after a scheduled end before a forgotten clock-out closes on a scheduled day. */
export const DEFAULT_CHECKOUT_ALLOWANCE_MINUTES = 15
/** Fixed end of the early-morning after-hours window that starts at midnight. Not a setting. */
export const AFTER_HOURS_EARLY_MORNING_END = '05:00'

export type AutomaticCheckoutKind = 'evening' | 'after_hours'

/** Instant of a company-local wall time. DST gaps resolve forward, as Intl offsets do. */
export function zonedWallTimeInstant(
  date: string,
  wallTime: string,
  timezone: string,
) {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = wallTime.split(':').map(Number)
  const wall = Date.UTC(year, month - 1, day, hour, minute)
  const offset = (instant: number) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(instant))
    const part = (type: string) =>
      Number(parts.find((item) => item.type === type)?.value)
    return (
      Date.UTC(
        part('year'),
        part('month') - 1,
        part('day'),
        part('hour'),
        part('minute'),
        part('second'),
      ) -
      Math.floor(instant / 1000) * 1000
    )
  }
  // A second pass corrects the guess when the first offset belongs to the other side of a DST change.
  const guess = wall - offset(wall)
  return new Date(wall - offset(guess))
}

function nextCalendarDate(date: string) {
  const value = new Date(`${date}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() + 1)
  return value.toISOString().slice(0, 10)
}

/**
 * Automatic clock-out captured when a session starts. Everyone shares the same rule, whatever
 * their salary kind:
 * - On a scheduled day the evening cutoff is the scheduled end (the employee's own schedule, or an
 *   approved early leave time) plus the allowance, so a forgotten clock-out pays at most the
 *   allowance and a late shift is never cut off mid-shift. On a day without scheduled hours it is
 *   the evening clock-out time. A session that starts before the shift ends (or, without a
 *   schedule, before the evening time) closes there, with no block.
 * - A session that starts at or after the scheduled end (without a schedule, at or after the
 *   evening time), or between 00:00 and 05:00, is an after-hours session. It closes at the next
 *   morning clock-out time (the same morning for an early-morning start), always needs review, and
 *   blocks clock-in if the server has to close it. The allowance only covers a session that was
 *   already running when the shift ended: a clock-in at 19:13 after a 19:00 end would otherwise
 *   get the 19:15 cutoff and be closed two minutes later.
 * - A session that starts inside the day's scheduled hours is never after-hours, so a shift
 *   scheduled to start between 00:00 and 05:00 is an ordinary working session. Since 2026-12-18
 *   an arrival within the early-start grace before the scheduled start counts as inside too, so
 *   coming in five minutes early for a 01:00 shift is that shift, not night work closing at the
 *   morning time with a possible night lock.
 */
export function automaticCheckoutCutoff({
  startedAt,
  timezone,
  scheduledStart,
  scheduledEnd,
  eveningTime,
  allowanceMinutes,
  morningTime,
  earlyStartGraceMinutes,
}: {
  startedAt: Date
  timezone: string
  /** Scheduled start of the workday; null on a day without scheduled hours. */
  scheduledStart: Date | null
  /** Scheduled end of the workday; null on a day without scheduled hours. */
  scheduledEnd: Date | null
  /** Company-local HH:MM evening clock-out time, used on days without scheduled hours. */
  eveningTime: string
  /** Minutes after a scheduled end before the evening cutoff. */
  allowanceMinutes: number
  /** Company-local HH:MM morning clock-out time, after the 05:00 window. */
  morningTime: string
  /** Minutes before the scheduled start during which an arrival belongs to the shift. */
  earlyStartGraceMinutes: number
}): { at: Date; kind: AutomaticCheckoutKind } {
  const local = formatAttendanceLocalInput(startedAt.toISOString(), timezone)
  const localDate = local.slice(0, 10)
  const evening =
    scheduledStart && scheduledEnd
      ? new Date(scheduledEnd.getTime() + allowanceMinutes * 60_000)
      : zonedWallTimeInstant(localDate, eveningTime, timezone)
  const insideSchedule =
    scheduledStart !== null &&
    scheduledEnd !== null &&
    scheduledStart.getTime() - earlyStartGraceMinutes * 60_000 <=
      startedAt.getTime() &&
    startedAt < scheduledEnd
  if (insideSchedule) return { at: evening, kind: 'evening' }
  if (local.slice(11, 16) < AFTER_HOURS_EARLY_MORNING_END)
    return {
      at: zonedWallTimeInstant(localDate, morningTime, timezone),
      kind: 'after_hours',
    }
  const afterHoursFrom = scheduledStart && scheduledEnd ? scheduledEnd : evening
  if (startedAt < afterHoursFrom) return { at: evening, kind: 'evening' }
  return {
    at: zonedWallTimeInstant(
      nextCalendarDate(localDate),
      morningTime,
      timezone,
    ),
    kind: 'after_hours',
  }
}

/** Default company-local end of the evening rest period; HR changes it in the attendance rules. */
export const DEFAULT_REST_PERIOD_END_TIME = '20:00'

type RestPeriodInput = {
  /** Company-local workday the employee would clock in on. */
  workDate: string
  timezone: string
  /** Scheduled end of the workday; null on a day without scheduled hours. */
  scheduledEnd: Date | null
  /** Company-local HH:MM evening clock-out time, used on days without scheduled hours. */
  eveningTime: string
  /** Minutes after a scheduled end before the evening cutoff. */
  allowanceMinutes: number
  /** Company-local HH:MM end of the rest period (setting, default 20:00). */
  restEndTime: string
}

/**
 * Evening rest period of a workday during which nobody can start work (decided on 2026-12-18),
 * or null when the day has none. It begins where a session running at the end of the day closes
 * automatically, so it shares that cutoff: the scheduled end (already shortened by an approved
 * early leave) plus the allowance, or the evening clock-out time on a day without scheduled hours.
 * It lasts until the rest end time on the same workday. A shift ending so late that its cutoff is
 * at or after that time has no rest period, and clock-in then starts an after-hours session.
 */
export function restPeriodWindow({
  workDate,
  timezone,
  scheduledEnd,
  eveningTime,
  allowanceMinutes,
  restEndTime,
}: RestPeriodInput): { startsAt: Date; endsAt: Date } | null {
  const startsAt = scheduledEnd
    ? new Date(scheduledEnd.getTime() + allowanceMinutes * 60_000)
    : zonedWallTimeInstant(workDate, eveningTime, timezone)
  const endsAt = zonedWallTimeInstant(workDate, restEndTime, timezone)
  return startsAt < endsAt ? { startsAt, endsAt } : null
}

/** True when `instant` falls inside the rest period window (start included, end excluded). */
export function insideRestPeriod(
  window: { startsAt: Date; endsAt: Date } | null,
  instant: Date,
) {
  return (
    window !== null && window.startsAt <= instant && instant < window.endsAt
  )
}

/** The rest period in force at `now`, or null outside it. */
export function restPeriodAt({
  now,
  ...input
}: RestPeriodInput & { now: Date }) {
  const window = restPeriodWindow(input)
  return insideRestPeriod(window, now) ? window : null
}

/**
 * Time after the scheduled end a finished session may have before it needs a check, so a few
 * minutes after the end never floods the review list. With the default 15-minute checkout
 * allowance a punched session cannot pass it (the evening cutoff closes it at the end plus the
 * allowance and the rest period follows); it is reached by manual entries, corrections, or a
 * longer allowance.
 */
export const AFTER_SCHEDULE_CHECK_MINUTES = 15

/**
 * Time before the scheduled start a finished session may have before it needs a check (decided
 * on 2026-12-18). Coming in early is common and already shows as the early-start label, so only
 * an arrival more than 35 minutes early asks a reviewer. It counts like the early-start label:
 * nothing within the early-start grace, beyond it the full time from the actual clock-in. There
 * is no company setting for it.
 */
export const EARLY_ARRIVAL_CHECK_MINUTES = 35

/**
 * A finished session a reviewer should check, until it is decided:
 * - an after-hours session, even when the employee clocked out on time (for example at 09:50
 *   before the 10:00 block);
 * - a session on a day without scheduled hours (a day off; clock-in is refused on an
 *   unconfigured day);
 * - more than EARLY_ARRIVAL_CHECK_MINUTES before the scheduled start;
 * - more than AFTER_SCHEDULE_CHECK_MINUTES after the scheduled end.
 * Early and late time are checked separately, not added up. An evening automatic checkout is not
 * flagged since 2026-12-18: it ends the day at the scheduled end plus the allowance, the rest
 * period follows, and work after it needs a manual entry. Payroll still treats that close as
 * incomplete attendance for its own review (isIncompleteSession). Automatically closed
 * after-hours sessions are handled by sessionAwaitsReview. sessionNeedsCheckSql in
 * server/attendance-review-sql.server.ts is the one SQL copy, used by the directory `needs-check`
 * filter, the review digest and the dashboard count; change it together with this rule.
 */
export function sessionNeedsCheck(
  session: {
    startedAt: string
    endedAt: string | null
    cutoffKind: string | null
    expectedStartAt: string
    expectedEndAt: string
    reviewState: string
  } & StartGrace,
) {
  if (session.reviewState !== 'pending' || !session.endedAt) return false
  if (
    session.cutoffKind === 'after_hours' ||
    session.expectedStartAt === session.expectedEndAt
  )
    return true
  const { outsideSeconds, afterScheduleSeconds } = sessionMetrics(
    session.startedAt,
    session.endedAt,
    session.expectedStartAt,
    session.expectedEndAt,
    session.endedAt,
    session,
  )
  // outsideSeconds is the early part (beyond the grace) plus the part after the scheduled end.
  const beforeScheduleSeconds = outsideSeconds - afterScheduleSeconds
  return (
    beforeScheduleSeconds > EARLY_ARRIVAL_CHECK_MINUTES * 60 ||
    afterScheduleSeconds > AFTER_SCHEDULE_CHECK_MINUTES * 60
  )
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
 * A session waits for a reviewer when the system closed it at the morning cutoff (autoClosedAt)
 * and nobody has decided it yet, when it was finished outside the schedule (see
 * sessionNeedsCheck; an evening automatic checkout alone does not count), or while it stays
 * open beyond its long-session threshold. Ordinary sessions also start as `pending`, so the
 * review state alone does not mean anything needs attention. sessionAwaitsReviewSql is its SQL
 * copy for the dashboard count.
 */
export function sessionAwaitsReview(
  session: {
    startedAt: string
    endedAt: string | null
    autoClosedAt: string | null
    reviewState: string
    maxOpenHours: number
    cutoffKind: string | null
    expectedStartAt: string
    expectedEndAt: string
  } & StartGrace,
  now: string,
) {
  if (session.autoClosedAt) return session.reviewState === 'pending'
  if (session.endedAt !== null) return sessionNeedsCheck(session)
  return needsSessionReview(session.startedAt, now, session.maxOpenHours)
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

/** Hours an employee cannot start work after ending an after-hours session at night. */
export const NIGHT_CLOCK_OUT_LOCK_HOURS = 3

/**
 * Instant from which ending this session starts the night clock-out lock (decided on 2026-12-15),
 * or null when the session can never create it. Only an after-hours session counts: scheduled
 * night shifts and ordinary shift sessions are never after-hours. Its window runs from local
 * midnight of the morning it would close automatically until that morning clock-out. So before
 * midnight an employee may end and start after-hours sessions freely, a session ended after
 * midnight locks, and a previous evening's session ended in the morning locks too.
 */
export function nightLockWindowStart(session: {
  cutoffKind: string | null
  scheduleCutoffAt: Date | null
  timezone: string
}) {
  if (session.cutoffKind !== 'after_hours' || !session.scheduleCutoffAt)
    return null
  const closingDate = formatAttendanceLocalInput(
    session.scheduleCutoffAt.toISOString(),
    session.timezone,
  ).slice(0, 10)
  return zonedWallTimeInstant(closingDate, '00:00', session.timezone)
}

/** End of the lock a clock-out at `clockOutAt` starts, or null when it starts none. */
export function nightLockEndsAt(
  session: Parameters<typeof nightLockWindowStart>[0],
  clockOutAt: Date,
) {
  const windowStart = nightLockWindowStart(session)
  if (!windowStart || clockOutAt < windowStart) return null
  return new Date(clockOutAt.getTime() + NIGHT_CLOCK_OUT_LOCK_HOURS * 3_600_000)
}

/**
 * Grants for the dashboard's blocked and awaiting-review cards: company-wide readers who may
 * also correct and unblock anyone's attendance, which are HR, administrators and owners.
 */
export const attendanceAttentionPermissions = [
  'manage.access',
  'attendance.read.all',
  'attendance.correct.all',
] as const satisfies ReadonlyArray<Permission>

/** Employees listed on each dashboard attention card; the totals still count everyone. */
export const ATTENTION_PREVIEW_LIMIT = 5

/**
 * First work date the dashboard's awaiting-review card counts: the first day of the company's
 * current month. Older undecided records stay in the attendance directory and payroll. The
 * blocked card has no window, because a block stops the employee whatever its month.
 */
export function attentionMonthStart(today: string) {
  return `${today.slice(0, 7)}-01`
}
