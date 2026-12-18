import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  isNull,
  lte,
  ilike,
  or,
  sql,
} from 'drizzle-orm'
import {
  attendanceClockBlock,
  attendanceReviewer,
  attendanceSession,
  businessTrip,
  businessTripMember,
  employee,
  employeeSalaryTerm,
  gpsJobVisit,
  gpsJobVisitCrew,
  user,
} from '#/db/schema'
import { effectiveEmploymentStatus } from '#/features/employees/server/employment-status.server'
import type { z } from 'zod'
import { DEFAULT_COMPANY_ATTENDANCE_PAGE_SIZE } from '../company-attendance.schemas'
import {
  AFTER_SCHEDULE_CHECK_MINUTES,
  EARLY_ARRIVAL_CHECK_MINUTES,
} from '../attendance.rules'
import type {
  companyAttendanceListSchema,
  companyAttendanceUserSchema,
} from '../company-attendance.schemas'
import type { AttendanceTransaction } from './attendance.repository.server'
import {
  awaitingClockUnblockSql,
  countedSessionSecondsSql,
  gpsDepartureSql,
} from './attendance-counted-time.server'

export const COMPANY_ATTENDANCE_PAGE_SIZE = DEFAULT_COMPANY_ATTENDANCE_PAGE_SIZE

function assignedEmployee(reviewerId: string) {
  return sql<boolean>`${user.id} <> ${reviewerId} and exists (select 1 from ${attendanceReviewer} where ${attendanceReviewer.reviewerId} = ${reviewerId} and ${attendanceReviewer.employeeId} = ${employee.id})`
}

export async function isAssignedReviewer(
  tx: AttendanceTransaction,
  reviewerId: string,
  employeeId: string | null,
) {
  if (!employeeId) return false
  return Boolean(
    (
      await tx
        .select({ employeeId: attendanceReviewer.employeeId })
        .from(attendanceReviewer)
        .where(
          and(
            eq(attendanceReviewer.reviewerId, reviewerId),
            eq(attendanceReviewer.employeeId, employeeId),
          ),
        )
        .limit(1)
    ).length,
  )
}

export async function companyAttendanceUsers(
  tx: AttendanceTransaction,
  input: z.infer<typeof companyAttendanceListSchema>,
  reviewerId: string | undefined,
  summary: {
    date: string
    isToday: boolean
    now: string
    canReadAttendance: boolean
  },
) {
  // Treat SQL LIKE metacharacters as literal search text.
  const pattern = `%${input.q.replace(/[\\%_]/g, '\\$&')}%`
  const name = sql<string>`coalesce(${employee.fullName}, ${user.name})`
  const username = sql<string>`coalesce(${user.username}, '')`
  // For today, include overnight open sessions still running; for historical days, scope open sessions to that work date.
  const hasOpenSessionSql = summary.isToday
    ? sql<boolean>`exists (select 1 from ${attendanceSession} where ${attendanceSession.employeeId} = ${employee.id} and ${attendanceSession.endedAt} is null and ${attendanceSession.startedAt} <= ${summary.now}::timestamptz)`
    : sql<boolean>`exists (select 1 from ${attendanceSession} where ${attendanceSession.employeeId} = ${employee.id} and ${attendanceSession.workDate} = ${summary.date}::date and ${attendanceSession.endedAt} is null and ${attendanceSession.startedAt} <= ${summary.now}::timestamptz)`
  const hasDaySessionSql = sql<boolean>`exists (select 1 from ${attendanceSession} where ${attendanceSession.employeeId} = ${employee.id} and ${attendanceSession.workDate} = ${summary.date}::date and ${attendanceSession.startedAt} <= ${summary.now}::timestamptz)`
  // Match the same session scope for daily check-in, check-out, duration, and session count.
  const dayScopeSql = summary.isToday
    ? sql`${attendanceSession.employeeId} = ${employee.id} and ${attendanceSession.startedAt} <= ${summary.now}::timestamptz and (${attendanceSession.workDate} = ${summary.date}::date or ${attendanceSession.endedAt} is null)`
    : sql`${attendanceSession.employeeId} = ${employee.id} and ${attendanceSession.workDate} = ${summary.date}::date and ${attendanceSession.startedAt} <= ${summary.now}::timestamptz`
  const hasAutoClosedSql = sql<boolean>`exists (select 1 from ${attendanceSession} where ${attendanceSession.employeeId} = ${employee.id} and ${attendanceSession.workDate} = ${summary.date}::date and ${attendanceSession.autoClosedAt} is not null and ${attendanceSession.startedAt} <= ${summary.now}::timestamptz)`
  const hasPendingAutoClosedSql = sql<boolean>`exists (select 1 from ${attendanceSession} where ${attendanceSession.employeeId} = ${employee.id} and ${attendanceSession.workDate} = ${summary.date}::date and ${attendanceSession.autoClosedAt} is not null and ${attendanceSession.reviewState} = 'pending' and ${attendanceSession.startedAt} <= ${summary.now}::timestamptz)`
  // A block is current state, not tied to the selected date, so HR sees everyone blocked at once.
  const clockBlockedSql = sql<boolean>`exists (select 1 from ${attendanceClockBlock} where ${attendanceClockBlock.employeeId} = ${employee.id} and ${attendanceClockBlock.liftedAt} is null)`
  // Mirrors sessionNeedsCheck on the selected date: a finished, undecided session that is after
  // hours, on a day without scheduled hours, more than EARLY_ARRIVAL_CHECK_MINUTES before the
  // scheduled start (early time counts only beyond the session's early-start grace, as in
  // sessionMetrics), or more than AFTER_SCHEDULE_CHECK_MINUTES after the scheduled end. An
  // evening automatic checkout alone is not flagged.
  const s = attendanceSession
  const beforeScheduleSecondsSql = sql`(case when floor(extract(epoch from ${s.expectedStartAt} - ${s.startedAt})) > ${s.earlyStartGraceMinutes} * 60
      then greatest(0, floor(extract(epoch from least(${s.endedAt}, ${s.expectedStartAt}) - ${s.startedAt}))) else 0 end)`
  const afterScheduleSecondsSql = sql`greatest(0, floor(extract(epoch from ${s.endedAt} - greatest(${s.startedAt}, ${s.expectedEndAt}))))`
  const needsCheckSql = sql<boolean>`exists (select 1 from ${s} where ${s.employeeId} = ${employee.id} and ${s.workDate} = ${summary.date}::date and ${s.endedAt} is not null and ${s.reviewState} = 'pending' and (${s.cutoffKind} = 'after_hours' or ${s.expectedStartAt} = ${s.expectedEndAt} or ${beforeScheduleSecondsSql} > ${EARLY_ARRIVAL_CHECK_MINUTES * 60} or ${afterScheduleSecondsSql} > ${AFTER_SCHEDULE_CHECK_MINUTES * 60}))`
  // Today means a counted, still-open GPS job visit (crew is inside a zone now); a past day means
  // a counted visit on that work date. Independent of clock-in, like the directory badge.
  const inGpsZoneSql = sql<boolean>`exists (select 1 from ${gpsJobVisitCrew} join ${gpsJobVisit} on ${gpsJobVisit.id} = ${gpsJobVisitCrew.visitId} where ${gpsJobVisitCrew.employeeId} = ${employee.id} and ${gpsJobVisitCrew.outcome} = 'recorded' and ${summary.isToday ? sql`${gpsJobVisit.confirmedExitAt} is null` : sql`${gpsJobVisit.workDate} = ${summary.date}::date`})`
  // Same rule as readTripRangesOfEmployees, which draws the row's trip badge: an active trip whose
  // member dates include the selected day.
  const onBusinessTripSql = sql<boolean>`exists (select 1 from ${businessTripMember} join ${businessTrip} on ${businessTrip.id} = ${businessTripMember.tripId} where ${businessTripMember.employeeId} = ${employee.id} and ${businessTrip.status} = 'active' and ${businessTripMember.startDate} <= ${summary.date}::date and ${businessTripMember.endDate} >= ${summary.date}::date)`
  const attendanceFilter =
    !input.attendance || input.attendance === 'all'
      ? undefined
      : !summary.canReadAttendance || input.employment === 'former'
        ? sql`false`
        : input.attendance === 'working'
          ? hasOpenSessionSql
          : input.attendance === 'recorded'
            ? and(sql`not (${hasOpenSessionSql})`, hasDaySessionSql)
            : input.attendance === 'business-trip'
              ? onBusinessTripSql
              : input.attendance === 'blocked'
                ? clockBlockedSql
                : input.attendance === 'in-gps-zone'
                  ? inGpsZoneSql
                  : input.attendance === 'needs-check'
                    ? needsCheckSql
                    : // A trip day is paid without a clock-in (decision 16), so it is not missing.
                      and(
                        sql`not (${hasOpenSessionSql})`,
                        sql`not (${hasDaySessionSql})`,
                        sql`not (${onBusinessTripSql})`,
                      )
  const where = and(
    reviewerId ? assignedEmployee(reviewerId) : undefined,
    input.q ? or(ilike(name, pattern), ilike(username, pattern)) : undefined,
    input.state && input.state !== 'all'
      ? eq(user.accessState, input.state)
      : undefined,
    input.employment === 'former'
      ? eq(effectiveEmploymentStatus, 'inactive')
      : or(isNull(employee.id), eq(effectiveEmploymentStatus, 'active')),
    attendanceFilter,
  )
  const pageSize = input.pageSize
  const order = input.sort.endsWith('desc') ? desc : asc
  const canSortByAttendance =
    summary.canReadAttendance && input.employment !== 'former'
  // Preserve existing code-sort URLs as aliases for the username column.
  // Attendance sorts group clocked-in vs clocked-out employees deterministically without leaking restricted status.
  const orderBy = input.sort.startsWith('attendance')
    ? canSortByAttendance
      ? [
          asc(
            input.sort === 'attendance-desc'
              ? sql<number>`case when ${hasOpenSessionSql} then 0 when ${hasDaySessionSql} then 1 else 2 end`
              : sql<number>`case when ${hasOpenSessionSql} then 2 when ${hasDaySessionSql} then 0 else 1 end`,
          ),
          asc(name),
          asc(user.id),
        ]
      : [asc(name), asc(user.id)]
    : [
        order(
          input.sort.startsWith('code') || input.sort.startsWith('username')
            ? username
            : name,
        ),
        asc(user.id),
      ]
  const items = await tx
    .select({
      userId: user.id,
      employeeId: employee.id,
      name,
      username,
      state: user.accessState,
      jobTitle: employee.jobTitle,
      salaryKind: sql<
        'monthly' | 'hourly' | null
      >`(select ${employeeSalaryTerm.kind} from ${employeeSalaryTerm} where ${employeeSalaryTerm.employeeId} = ${employee.id} and ${employeeSalaryTerm.effectiveFrom} <= ${summary.date}::date order by ${employeeSalaryTerm.effectiveFrom} desc, ${employeeSalaryTerm.version} desc limit 1)`,
      employmentStatus: effectiveEmploymentStatus,
      hasOpenSession: summary.canReadAttendance
        ? hasOpenSessionSql
        : sql<boolean>`false`,
      hasDaySession: summary.canReadAttendance
        ? hasDaySessionSql
        : sql<boolean>`false`,
      hasAutoClosed: summary.canReadAttendance
        ? hasAutoClosedSql
        : sql<boolean>`false`,
      hasPendingAutoClosed: summary.canReadAttendance
        ? hasPendingAutoClosedSql
        : sql<boolean>`false`,
      clockBlocked: summary.canReadAttendance
        ? clockBlockedSql
        : sql<boolean>`false`,
      needsCheck: summary.canReadAttendance
        ? needsCheckSql
        : sql<boolean>`false`,
      dayCheckIn: summary.canReadAttendance
        ? sql<
            string | null
          >`(select min(${attendanceSession.startedAt})::text from ${attendanceSession} where ${dayScopeSql})`
        : sql<string | null>`null`,
      dayCheckOut: summary.canReadAttendance
        ? sql<
            string | null
          >`(select case when bool_or(${attendanceSession.endedAt} is null) then null else max(${attendanceSession.endedAt})::text end from ${attendanceSession} where ${dayScopeSql})`
        : sql<string | null>`null`,
      dayWorkedSeconds: summary.canReadAttendance
        ? sql<
            number | null
          >`(select sum(floor(${countedSessionSecondsSql(summary.now)}))::double precision from ${attendanceSession} where ${dayScopeSql})`
        : sql<number | null>`null`,
      daySessionCount: summary.canReadAttendance
        ? sql<number>`(select count(*)::int from ${attendanceSession} where ${dayScopeSql})`
        : sql<number>`0`,
    })
    .from(user)
    .leftJoin(employee, eq(employee.userId, user.id))
    .where(where)
    .orderBy(...orderBy)
    .limit(pageSize)
    .offset((input.page - 1) * pageSize)
  const [total] = await tx
    .select({ count: count() })
    .from(user)
    .leftJoin(employee, eq(employee.userId, user.id))
    .where(where)
  return {
    items,
    total: total.count,
    page: input.page,
    pageSize,
  }
}

export async function companyAttendanceUser(
  tx: AttendanceTransaction,
  input: z.infer<typeof companyAttendanceUserSchema> & {
    date: string
    endDate: string
  },
  reviewerId?: string,
  includeSessions = true,
) {
  const subject = (
    await tx
      .select({
        userId: user.id,
        name: sql<string>`coalesce(${employee.fullName}, ${user.name})`,
        code: sql<string>`coalesce(${employee.username}, ${user.username}, '')`,
        employeeId: employee.id,
        jobTitle: employee.jobTitle,
        image: user.image,
        assigned: assignedEmployee(reviewerId ?? ''),
      })
      .from(user)
      .leftJoin(employee, eq(employee.userId, user.id))
      .where(
        and(
          eq(user.id, input.userId),
          reviewerId ? assignedEmployee(reviewerId) : undefined,
        ),
      )
      .limit(1)
  ).at(0)
  if (!subject) return null
  if (!subject.employeeId || !includeSessions) return { subject, sessions: [] }
  // The service bounds the period to a day, week or calendar month; retain complete work dates and overnight sessions.
  const sessions = await tx
    .select({
      id: attendanceSession.id,
      manuallyRecorded: sql<boolean>`exists (select 1 from attendance_audit a where a.target_id = attendance_session.id::text and a.action = 'attendance.created')`,
      startedBy: sql<
        string | null
      >`coalesce((select u.name from attendance_punch p join "user" u on u.id = p.actor_id where p.session_id = attendance_session.id and p.kind = 'in'), (select u.name from attendance_audit a join "user" u on u.id = a.actor_id where a.target_id = attendance_session.id::text and a.action = 'attendance.created' limit 1))`,
      endedBy: sql<
        string | null
      >`coalesce((select u.name from attendance_punch p join "user" u on u.id = p.actor_id where p.session_id = attendance_session.id and p.kind = 'out'), (select u.name from attendance_audit a join "user" u on u.id = a.actor_id where a.target_id = attendance_session.id::text and a.action = 'attendance.created' limit 1))`,
      date: attendanceSession.workDate,
      timezone: attendanceSession.timezone,
      startedAt: attendanceSession.startedAt,
      endedAt: attendanceSession.endedAt,
      expectedStartAt: attendanceSession.expectedStartAt,
      expectedEndAt: attendanceSession.expectedEndAt,
      reviewState: attendanceSession.reviewState,
      approvedOutsideSeconds: attendanceSession.approvedOutsideSeconds,
      employeeId: attendanceSession.employeeId,
      revision: attendanceSession.revision,
      maxOpenHours: attendanceSession.maxOpenHours,
      lateStartGraceMinutes: attendanceSession.lateStartGraceMinutes,
      earlyStartGraceMinutes: attendanceSession.earlyStartGraceMinutes,
      originalStartedAt: attendanceSession.originalStartedAt,
      originalEndedAt: attendanceSession.originalEndedAt,
      autoClosedAt: attendanceSession.autoClosedAt,
      scheduleClosedAt: attendanceSession.scheduleClosedAt,
      cutoffKind: attendanceSession.cutoffKind,
      uncounted: awaitingClockUnblockSql,
      gpsDeparture: gpsDepartureSql,
      isFirstOfDay: sql<boolean>`row_number() over (partition by ${attendanceSession.workDate} order by ${attendanceSession.startedAt}, ${attendanceSession.id}) = 1`,
      isLastOfDay: sql<boolean>`row_number() over (partition by ${attendanceSession.workDate} order by ${attendanceSession.startedAt} desc, ${attendanceSession.id} desc) = 1`,
    })
    .from(attendanceSession)
    .where(
      and(
        eq(attendanceSession.employeeId, subject.employeeId),
        gte(attendanceSession.workDate, input.date),
        lte(attendanceSession.workDate, input.endDate),
      ),
    )
    .orderBy(
      input.period === 'week' || input.period === 'month'
        ? desc(attendanceSession.startedAt)
        : asc(attendanceSession.startedAt),
      input.period === 'week' || input.period === 'month'
        ? desc(attendanceSession.id)
        : asc(attendanceSession.id),
    )
  return { subject, sessions }
}
