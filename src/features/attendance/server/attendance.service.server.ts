import '@tanstack/react-start/server-only'
import {
  BUSINESS_TRIP_ASSISTED_CLOCK_IN_MESSAGE,
  BUSINESS_TRIP_CLOCK_IN_MESSAGE,
  isUserOnBusinessTrip,
  readBusinessTripDays,
} from '#/features/business-trips/server/business-trip-presence.server'
import { tripRangeOn } from '#/features/business-trips/business-trips.rules'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { hasPermission } from '#/lib/authorization/permissions'
import {
  getEmployeeWorkday,
  isRemoteWorkday,
} from '#/features/scheduling/server/scheduling.service.server'
import {
  readApprovedEarlyLeaveTime,
  readAbsencesForAttendance,
  readApprovedLeaveForAttendance,
} from '#/features/leave/server/leave.service.server'
import { workDuringLeaveConfirmations } from '#/features/leave/leave.presentation'
import { readEmployeeRestDayPolicyOnDate } from '#/features/payroll/server/rest-day-policy.repository.server'
import {
  checkInSchema,
  checkOutSchema,
  attendanceCorrectionsSchema,
  employeeSessionListSchema,
} from '../attendance.schemas'
import {
  automaticCheckoutCutoff,
  formatAttendanceTime,
  nightLockEndsAt,
  nightLockWindowStart,
  insideRestPeriod,
  restPeriodWindow,
  startOfWorkWeek,
  zonedWallTimeInstant,
} from '../attendance.rules'
import * as repository from './attendance.repository.server'
import {
  automaticCheckoutTimes,
  sessionSettingSnapshot,
} from './attendance-session-settings.server'
import type { Actor } from '#/lib/authorization/actor'
import type {
  AttendanceOverview,
  ClockBlock,
  NightLock,
} from '../attendance.types'
import {
  authorizeClockAction,
  recordPunch,
} from '#/features/attendance-security/server/attendance-security.service.server'
import type { clockProofSchema } from '#/features/attendance-security/attendance-security.schemas'
import type { ClockSecurityContext } from '#/features/attendance-security/server/attendance-security-context.server'
import type { z } from 'zod'
import { currentActor } from '#/features/attendance-security/server/attendance-security.repository.server'
import {
  readEmployeeGpsZoneVisits,
  readEmployeesInGpsZone,
} from '#/features/gps/server/gps-geofence-presence.service.server'
import { readSalaryKindOnDate } from '#/features/payroll/server/salary-kind.server'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'

export async function getAssistedClockState(actor: Actor, userId: string) {
  return repository.transactAttendance(async (tx) => {
    await currentActor(tx, actor, 'attendance.clock.assist')
    if (actor.id === userId) throw new AuthorizationError()
    const employeeId = await activeEmployee(tx, actor, false, userId)
    const workday = await getEmployeeWorkday(new Date(), employeeId, tx)
    const latest = await repository.latestSession(tx, employeeId)
    const open = await repository.openSession(tx, employeeId)
    const leave = await readApprovedLeaveForAttendance(tx, userId, workday.date)
    return {
      lastSessionId: latest?.id ?? null,
      openSessionId: open?.id ?? null,
      workDate: workday.date,
      nonWorking: workday.kind === 'day_off' || Boolean(leave),
    }
  })
}

export class AttendanceWorkflowError extends Error {}

/**
 * Scheduled hours of `workday`, both null on a day without scheduled hours. An approved early
 * leave inside the shift becomes this day's scheduled end.
 */
async function scheduledInterval(
  tx: repository.AttendanceTransaction,
  subjectUserId: string,
  workday: Awaited<ReturnType<typeof getEmployeeWorkday>>,
) {
  const nonWorkingDay = workday.kind === 'day_off'
  const scheduledStart =
    nonWorkingDay || !workday.startsAt ? null : new Date(workday.startsAt)
  let scheduledEnd =
    nonWorkingDay || !workday.endsAt ? null : new Date(workday.endsAt)
  if (!scheduledStart || !scheduledEnd)
    return { scheduledStart: null, scheduledEnd: null }
  const earlyLeaveTime = await readApprovedEarlyLeaveTime(
    tx,
    subjectUserId,
    workday.date,
  )
  if (earlyLeaveTime) {
    const leaveAt = zonedWallTimeInstant(
      workday.date,
      earlyLeaveTime,
      workday.timezone,
    )
    if (scheduledStart < leaveAt && leaveAt < scheduledEnd)
      scheduledEnd = leaveAt
  }
  return { scheduledStart, scheduledEnd }
}

/**
 * Evening rest period window of `workday` (see restPeriodWindow), or null when it has none. A
 * workday without a configured schedule has none, because clock-in is already refused there.
 * Shared by clock-in, the employee overview, HR's employee page and manual entries.
 */
export async function restPeriodWindowFor(
  tx: repository.AttendanceTransaction,
  subjectUserId: string,
  workday: Awaited<ReturnType<typeof getEmployeeWorkday>>,
) {
  if (workday.kind === 'unconfigured') return null
  const { scheduledEnd } = await scheduledInterval(tx, subjectUserId, workday)
  const { eveningTime, allowanceMinutes, restEndTime } =
    await automaticCheckoutTimes(tx)
  return restPeriodWindow({
    workDate: workday.date,
    timezone: workday.timezone,
    scheduledEnd,
    eveningTime,
    allowanceMinutes,
    restEndTime,
  })
}

/** The rest period in force at `now`, or null. Clock-in enforces it; the overview displays it. */
async function restPeriodFor(
  tx: repository.AttendanceTransaction,
  subjectUserId: string,
  workday: Awaited<ReturnType<typeof getEmployeeWorkday>>,
  now: Date,
) {
  const window = await restPeriodWindowFor(tx, subjectUserId, workday)
  return insideRestPeriod(window, now) ? window : null
}

/**
 * Schedule columns and automatic clock-out of a session that starts at `startedAt` on `workday`:
 * the expected interval (empty on a day without scheduled hours, so every second stays outside
 * the schedule and subject to review), shortened by an approved early leave, and the evening or
 * after-hours cutoff. Shared by clock-in and the arrival HR records when unblocking clock-in.
 */
export async function scheduledSessionValues(
  tx: repository.AttendanceTransaction,
  subjectUserId: string,
  workday: Awaited<ReturnType<typeof getEmployeeWorkday>>,
  startedAt: Date,
) {
  const nonWorkingDay = workday.kind === 'day_off'
  if (
    workday.kind === 'unconfigured' ||
    !workday.effectiveFrom ||
    (!nonWorkingDay && (!workday.startsAt || !workday.endsAt))
  )
    throw new AttendanceWorkflowError(
      'დღეს სამუშაო განრიგი არ არის განსაზღვრული.',
    )
  const { scheduledStart, scheduledEnd } = await scheduledInterval(
    tx,
    subjectUserId,
    workday,
  )
  const { eveningTime, allowanceMinutes, morningTime } =
    await automaticCheckoutTimes(tx)
  // The same early-start grace the session copies decides whether an early arrival is the shift.
  const { earlyStartGraceMinutes } = await sessionSettingSnapshot(tx)
  const cutoff = automaticCheckoutCutoff({
    startedAt,
    timezone: workday.timezone,
    scheduledStart,
    scheduledEnd,
    eveningTime,
    allowanceMinutes,
    morningTime,
    earlyStartGraceMinutes,
  })
  return {
    workDate: workday.date,
    timezone: workday.timezone,
    scheduleEffectiveFrom: workday.effectiveFrom,
    expectedStartAt: scheduledStart ?? startedAt,
    expectedEndAt: scheduledEnd ?? startedAt,
    scheduleCutoffAt: cutoff.at,
    cutoffKind: cutoff.kind,
  }
}

/** Serializable projection of an active block and the session that caused it. */
export function clockBlockView(
  block: NonNullable<Awaited<ReturnType<typeof repository.activeClockBlock>>>,
): ClockBlock {
  return {
    id: block.id,
    blockedAt: block.blockedAt.toISOString(),
    session: {
      id: block.sessionId,
      workDate: block.workDate,
      timezone: block.timezone,
      startedAt: block.startedAt.toISOString(),
      endedAt: block.endedAt?.toISOString() ?? block.blockedAt.toISOString(),
      revision: block.revision,
    },
  }
}
/** Serializable projection of a night clock-out lock still in force. */
export function nightLockView(
  lock: NonNullable<Awaited<ReturnType<typeof repository.activeNightLock>>>,
): NightLock {
  return {
    id: lock.id,
    sessionId: lock.sessionId,
    clockedOutAt: lock.clockedOutAt.toISOString(),
    endsAt: lock.endsAt.toISOString(),
  }
}
async function activeEmployee(
  tx: repository.AttendanceTransaction,
  actor: Actor | null,
  write: boolean,
  subjectUserId = actor?.id,
) {
  if (!actor) throw new AuthorizationError()
  const { identity, person } = await repository.employeeForActor(
    tx,
    subjectUserId!,
    write,
  )
  if (!identity || identity.state !== 'active' || person?.status === 'inactive')
    throw new AuthorizationError()
  if (!person)
    throw new AttendanceWorkflowError(
      'ანგარიში თანამშრომლის ჩანაწერს არ უკავშირდება.',
    )
  return person.id
}
export async function getAttendanceOverview(
  actor: Actor | null,
): Promise<AttendanceOverview> {
  if (!actor) throw new AuthorizationError()
  return repository.transactAttendance(async (tx) => {
    const employeeId = await activeEmployee(tx, actor, false)
    const now = new Date()
    const workday = await getEmployeeWorkday(now, employeeId, tx)
    const remoteWorkday = await isRemoteWorkday(workday, employeeId, tx)
    const restDayPolicy = await readEmployeeRestDayPolicyOnDate(
      tx,
      employeeId,
      workday.date,
    )
    const approvedLeave = await readApprovedLeaveForAttendance(
      tx,
      actor.id,
      workday.date,
    )
    // Today's trip, so the clock card and schedule show a trip day, not a missing one (decision 16).
    const businessTrip = tripRangeOn(
      (
        await readBusinessTripDays(tx, [employeeId], workday.date, workday.date)
      ).get(employeeId),
      workday.date,
    )
    const open = await repository.openSession(tx, employeeId)
    const last = await repository.latestSession(tx, employeeId)
    const block = await repository.activeClockBlock(tx, employeeId)
    const nightLock = await repository.activeNightLock(tx, employeeId, now)
    // Display only, like clockBlockExempt: the clock-out decides from the stored account.
    const lockExempt = hasPermission(actor, 'attendance.correct.all')
    const nightLockFrom =
      open && !lockExempt ? nightLockWindowStart(open) : null
    // Display only: clock-in rechecks it. An open session can always be finished.
    const restPeriod = open
      ? null
      : await restPeriodFor(tx, actor.id, workday, now)
    const recentRaw = await repository.attendanceDays(tx, employeeId, now)
    const recentDates = recentRaw.map((day) => day.date).sort()
    const gpsByDate = new Map<string, EmployeeGpsZoneVisit[]>()
    if (recentDates.length > 0) {
      const gpsRows = await readEmployeeGpsZoneVisits(
        tx,
        [employeeId],
        recentDates[0],
        recentDates[recentDates.length - 1],
      )
      for (const { employeeId: _employeeId, ...visit } of gpsRows) {
        const list = gpsByDate.get(visit.workDate) ?? []
        list.push(visit)
        gpsByDate.set(visit.workDate, list)
      }
    }
    const recent = recentRaw.map((day) => ({
      ...day,
      gpsVisits: gpsByDate.get(day.date) ?? [],
    }))
    // A full list hides older days, so older absences would sit after a silent gap in the dates.
    const recentAbsences = await readAbsencesForAttendance(
      tx,
      actor.id,
      {
        start:
          recentDates.length === repository.RECENT_ATTENDANCE_DAYS
            ? recentDates[0]
            : undefined,
        end: workday.date,
      },
      repository.RECENT_ATTENDANCE_DAYS,
    )
    const weekDays = await repository.attendanceDays(
      tx,
      employeeId,
      now,
      startOfWorkWeek(workday.date),
    )
    const gpsZone = (await readEmployeesInGpsZone(tx, [employeeId])).get(
      employeeId,
    )
    const salaryKind = await readSalaryKindOnDate(tx, employeeId, workday.date)
    return {
      serverNow: now.toISOString(),
      workday,
      remoteWorkday,
      restDayClockInAllowed: restDayPolicy.restDayClockInAllowed,
      approvedLeave,
      businessTrip,
      lastSessionId: last?.id ?? null,
      clockBlock: block ? clockBlockView(block) : null,
      // Display only: the scheduled close decides authoritatively from the stored account.
      clockBlockExempt: lockExempt,
      nightLock: nightLock ? nightLockView(nightLock) : null,
      restPeriod: restPeriod
        ? {
            startsAt: restPeriod.startsAt.toISOString(),
            endsAt: restPeriod.endsAt.toISOString(),
          }
        : null,
      openSession: open
        ? {
            ...open,
            nightLockFrom: nightLockFrom?.toISOString() ?? null,
            startedAt: open.startedAt.toISOString(),
            endedAt: open.endedAt?.toISOString() ?? null,
            expectedEndAt: open.expectedEndAt.toISOString(),
            expectedStartAt: open.expectedStartAt.toISOString(),
            scheduleCutoffAt: open.scheduleCutoffAt?.toISOString() ?? null,
          }
        : null,
      today: recent.find((day) => day.date === workday.date) ?? null,
      recent,
      recentAbsences,
      salaryKind,
      gpsZone: gpsZone
        ? { jobTitle: gpsZone.jobTitle, enteredAt: gpsZone.enteredAt }
        : null,
      week: {
        seconds: weekDays.reduce((sum, day) => sum + day.seconds, 0),
        days: weekDays.length,
        lateSeconds: weekDays.reduce((sum, day) => sum + day.lateSeconds, 0),
        daily: weekDays.map((day) => ({
          date: day.date,
          seconds: day.seconds,
        })),
      },
    }
  })
}
export async function readEmployeeDaySessions(
  actor: Actor | null,
  input: unknown,
) {
  const { date, page } = employeeSessionListSchema.parse(input)
  return repository.transactAttendance(async (tx) => {
    const employeeId = await activeEmployee(tx, actor, false)
    const rows = await repository.employeeDaySessions(
      tx,
      employeeId,
      date,
      page,
    )
    const gpsVisits = (
      await readEmployeeGpsZoneVisits(tx, [employeeId], date, date)
    ).map(({ employeeId: _employeeId, ...visit }) => visit)
    return {
      date,
      serverNow: new Date().toISOString(),
      hasMore: rows.length > 20,
      gpsVisits,
      items: rows.slice(0, 20).map((row) => ({
        ...row,
        startedAt: row.startedAt.toISOString(),
        endedAt: row.endedAt?.toISOString() ?? null,
        originalStartedAt: row.originalStartedAt?.toISOString() ?? null,
        originalEndedAt: row.originalEndedAt?.toISOString() ?? null,
        autoClosedAt: row.autoClosedAt?.toISOString() ?? null,
        scheduleClosedAt: row.scheduleClosedAt?.toISOString() ?? null,
      })),
    }
  })
}
export async function readEmployeeCorrections(
  actor: Actor | null,
  input: unknown,
) {
  const { page } = attendanceCorrectionsSchema.parse(input)
  return repository.transactAttendance(async (tx) => {
    const employeeId = await activeEmployee(tx, actor, false)
    return repository.employeeCorrections(tx, employeeId, page)
  })
}
export async function checkIn(
  actor: Actor | null,
  input: unknown,
  context?: ClockSecurityContext,
  proof?: z.infer<typeof clockProofSchema>,
) {
  if (!actor) throw new AuthorizationError()
  return repository.transactAttendance(async (tx) => {
    // Own punches lock the employee row first, so concurrent punches queue instead of deadlocking.
    // An assisted punch locks the subject's row only after authorization, as before: it never
    // share-locks that row, so it cannot deadlock this way.
    if (!proof?.intent.targetUserId)
      await repository.lockOwnEmployeeForPunch(tx, actor.id)
    const result = checkInSchema.safeParse(input)
    if (!result.success)
      throw new AttendanceWorkflowError(
        'შესვლის მოთხოვნა არასწორია. განაახლეთ გვერდი.',
      )
    const security = await authorizeClockAction(
      tx,
      actor,
      {
        ...proof,
        intent: {
          kind: 'in',
          data: result.data,
          ...(proof?.intent.targetUserId
            ? {
                targetUserId: proof.intent.targetUserId,
                reason: proof.intent.reason,
              }
            : {}),
        },
      },
      context,
    )
    const subjectUserId = security.intent.targetUserId ?? actor.id
    const employeeId = await activeEmployee(tx, actor, true, subjectUserId)
    const existing = await repository.sessionForRequest(
      tx,
      employeeId,
      result.data.requestId,
    )
    if (existing) return existing
    // A forgotten after-hours clock-out blocks every new clock-in, HR-assisted ones included,
    // until HR checks the hours and unblocks. The employee row lock above orders this check
    // against the background task that creates blocks.
    if (await repository.activeClockBlock(tx, employeeId))
      throw new AttendanceWorkflowError(
        security.intent.targetUserId
          ? 'თანამშრომლის შესვლა დაბლოკილია. ჯერ გადაამოწმეთ საათები და განბლოკეთ.'
          : 'სამუშაოს დაწყება დაბლოკილია. მიმართეთ HR-ს.',
      )
    const latest = await repository.latestSession(tx, employeeId)
    if (
      (latest?.id ?? null) !== result.data.expectedLastSessionId ||
      (await repository.openSession(tx, employeeId))
    )
      throw new AttendanceWorkflowError(
        'დასწრების მდგომარეობა შეიცვალა. განაახლეთ გვერდი.',
      )
    const now = security.remoteClockCheckedAt ?? new Date()
    if (latest?.endedAt && now < latest.endedAt)
      throw new AttendanceWorkflowError(
        'დროის აღრიცხვა დროებით მიუწვდომელია. სცადეთ ხელახლა.',
      )
    const workday = await getEmployeeWorkday(now, employeeId, tx)
    // A business trip day is paid as 8 hours automatically, so no clock-in is recorded on it
    // (docs/business-trips/business-trips-tasks.md, decision 18).
    if (await isUserOnBusinessTrip(tx, subjectUserId, workday.date))
      throw new AttendanceWorkflowError(
        security.intent.targetUserId
          ? BUSINESS_TRIP_ASSISTED_CLOCK_IN_MESSAGE
          : BUSINESS_TRIP_CLOCK_IN_MESSAGE,
      )
    // A night clock-out locks every new clock-in for three hours, HR-assisted ones included. The
    // employee row lock taken above orders this check against the clock-out that creates it.
    const nightLock = await repository.activeNightLock(tx, employeeId, now)
    if (nightLock) {
      const until = formatAttendanceTime(
        nightLock.endsAt.toISOString(),
        workday.timezone,
      )
      throw new AttendanceWorkflowError(
        security.intent.targetUserId
          ? `თანამშრომელმა სამუშაო ღამით დაასრულა, ამიტომ ხელახლა დაწყება ${until}-მდე შეზღუდულია. საჭიროების შემთხვევაში ჯერ მოხსენით შეზღუდვა მის დასწრების გვერდზე.`
          : `სამუშაო ღამით დაასრულეთ, ამიტომ ხელახლა დაწყება შესაძლებელია ${until}-დან.`,
      )
    }
    // The evening rest period applies to everyone, HR-assisted punches included. It depends only
    // on the clock and the schedule, so it is rechecked here at the punch instant.
    const restPeriod = await restPeriodFor(tx, subjectUserId, workday, now)
    if (restPeriod) {
      const until = formatAttendanceTime(
        restPeriod.endsAt.toISOString(),
        workday.timezone,
      )
      throw new AttendanceWorkflowError(
        security.intent.targetUserId
          ? `ახლა დასვენების პერიოდია, ამიტომ თანამშრომლის სამუშაოს დაწყება შესაძლებელია ${until}-დან.`
          : `ახლა დასვენების პერიოდია. სამუშაოს დაწყება შესაძლებელია ${until}-დან.`,
      )
    }
    const nonWorkingDay = workday.kind === 'day_off'
    // Self-service clock-in on a configured rest day respects the employee's effective switch.
    // Assisted HR/admin punches and closing already-open sessions remain allowed.
    if (nonWorkingDay && !security.intent.targetUserId) {
      const restDayPolicy = await readEmployeeRestDayPolicyOnDate(
        tx,
        employeeId,
        workday.date,
      )
      if (!restDayPolicy.restDayClockInAllowed)
        throw new AttendanceWorkflowError(
          'დასვენების დღეს სამუშაოს დაწყება თქვენს ანგარიშზე გამორთულია. საჭიროების შემთხვევაში მიმართეთ HR-ს ან ადმინისტრატორს.',
        )
    }
    const approvedLeave = await readApprovedLeaveForAttendance(
      tx,
      subjectUserId,
      workday.date,
      true,
    )
    if (
      (nonWorkingDay || approvedLeave) &&
      result.data.confirmedNonWorkingDate !== workday.date
    )
      throw new AttendanceWorkflowError(
        approvedLeave
          ? workDuringLeaveConfirmations[approvedLeave.kind]
          : 'დაადასტურეთ არასამუშაო დღეს მუშაობის დაწყება.',
      )
    if (
      workday.kind === 'unconfigured' ||
      (!nonWorkingDay && (!workday.startsAt || !workday.endsAt)) ||
      !workday.effectiveFrom
    )
      throw new AttendanceWorkflowError(
        'დღეს სამუშაო განრიგი არ არის განსაზღვრული.',
      )
    const created = await repository.insertSession(tx, {
      employeeId,
      requestId: result.data.requestId,
      ...(await scheduledSessionValues(tx, subjectUserId, workday, now)),
      startedAt: now,
      originalStartedAt: now,
      ...(await sessionSettingSnapshot(tx)),
    })
    if (!created)
      throw new AttendanceWorkflowError(
        'შესვლა ვერ დაფიქსირდა. სცადეთ ხელახლა.',
      )
    await recordPunch(
      tx,
      {
        sessionId: created.id,
        employeeId,
        subjectUserId,
        actorId: actor.id,
        kind: 'in',
        source: security.intent.targetUserId ? 'hr' : 'employee',
        occurredAt: now,
        ip: security.ip,
        deviceId: security.deviceId,
        credentialId: security.credentialId,
        userVerified: security.userVerified,
        reason: security.intent.reason,
      },
      security.networkExemption,
    )
    await signalRealtime(tx, { topic: 'attendance', subjectId: employeeId })
    return created
  })
}
export async function checkOut(
  actor: Actor | null,
  input: unknown,
  context?: ClockSecurityContext,
  proof?: z.infer<typeof clockProofSchema>,
) {
  if (!actor) throw new AuthorizationError()
  return repository.transactAttendance(async (tx) => {
    // Own punches lock the employee row first, so concurrent punches queue instead of deadlocking.
    // An assisted punch locks the subject's row only after authorization, as before: it never
    // share-locks that row, so it cannot deadlock this way.
    if (!proof?.intent.targetUserId)
      await repository.lockOwnEmployeeForPunch(tx, actor.id)
    const result = checkOutSchema.safeParse(input)
    if (!result.success)
      throw new AttendanceWorkflowError('გასვლის მოთხოვნა არასწორია.')
    const security = await authorizeClockAction(
      tx,
      actor,
      {
        ...proof,
        intent: {
          kind: 'out',
          data: result.data,
          ...(proof?.intent.targetUserId
            ? {
                targetUserId: proof.intent.targetUserId,
                reason: proof.intent.reason,
              }
            : {}),
        },
      },
      context,
    )
    const subjectUserId = security.intent.targetUserId ?? actor.id
    const employeeId = await activeEmployee(tx, actor, true, subjectUserId)
    const open = await repository.openSession(tx, employeeId)
    if (!open || open.id !== result.data.sessionId)
      throw new AttendanceWorkflowError(
        'ღია სამუშაო ჩანაწერი ვერ მოიძებნა. განაახლეთ გვერდი.',
      )
    const now = security.remoteClockCheckedAt ?? new Date()
    // Past the cutoff the scheduled task owns the close (and, after hours, the block). A clock-out
    // at the cutoff instant itself ends the session at the same time, so it is still accepted.
    if (open.scheduleCutoffAt && open.scheduleCutoffAt < now)
      throw new AttendanceWorkflowError(
        'სესიის ავტომატური დასრულება მიმდინარეობს. განაახლეთ გვერდი.',
      )
    if (now < open.expectedEndAt && !result.data.confirmEarly)
      throw new AttendanceWorkflowError(
        'დაადასტურეთ სამუშაო დღის ადრე დასრულება.',
      )
    const records = await repository.endSession(tx, employeeId, open.id, now)
    if (records.length !== 1)
      throw new AttendanceWorkflowError(
        'გასვლა ვერ დაფიქსირდა. განაახლეთ გვერდი.',
      )
    // Ending one's own after-hours session at night locks clock-in for three hours. A clock-out by
    // HR is HR's decision, and HR, administrators and owners are exempt, as with the 10:00 block:
    // nobody could lift their own lock.
    const lockEndsAt = security.intent.targetUserId
      ? null
      : nightLockEndsAt(open, now)
    let nightLockEndsAtIso: string | null = null
    if (
      lockEndsAt &&
      !hasPermission(await currentActor(tx, actor), 'attendance.correct.all')
    ) {
      await repository.insertNightLock(tx, {
        employeeId,
        sessionId: open.id,
        clockedOutAt: now,
        endsAt: lockEndsAt,
      })
      nightLockEndsAtIso = lockEndsAt.toISOString()
    }
    await recordPunch(
      tx,
      {
        sessionId: open.id,
        employeeId,
        subjectUserId,
        actorId: actor.id,
        kind: 'out',
        source: security.intent.targetUserId ? 'hr' : 'employee',
        occurredAt: now,
        ip: security.ip,
        deviceId: security.deviceId,
        credentialId: security.credentialId,
        userVerified: security.userVerified,
        reason: security.intent.reason,
      },
      security.networkExemption,
    )
    await signalRealtime(tx, { topic: 'attendance', subjectId: employeeId })
    return { id: open.id, nightLockEndsAt: nightLockEndsAtIso }
  })
}
