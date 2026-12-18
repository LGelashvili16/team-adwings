import '@tanstack/react-start/server-only'
import { and, desc, eq, ne, sql } from 'drizzle-orm'
import {
  attendanceAudit,
  attendanceReviewer,
  attendanceSession,
  employee,
  user,
} from '#/db/schema'
import type { AttendanceTransaction } from './attendance.repository.server'

/** Explicit assignments constrain reads before pagination, independently from role checks. */
export function reviewerScope(reviewerId: string) {
  return sql`exists (select 1 from ${attendanceReviewer} where ${attendanceReviewer.reviewerId} = ${reviewerId} and ${attendanceReviewer.employeeId} = ${attendanceSession.employeeId})`
}

export async function reviewRows(
  tx: AttendanceTransaction,
  reviewerId: string,
  page: number,
  exceptionsOnly: boolean,
  now: Date,
  userId?: string,
  scope: 'team' | 'company' = 'team',
) {
  return tx
    .select({
      session: attendanceSession,
      employeeName: employee.fullName,
      subjectUserId: employee.userId,
      isFirstOfDay: sql<boolean>`not exists (select 1 from attendance_session other where other.employee_id = ${attendanceSession.employeeId} and other.work_date = ${attendanceSession.workDate} and (other.started_at, other.id) < (${attendanceSession.startedAt}, ${attendanceSession.id}))`,
      isLastOfDay: sql<boolean>`not exists (select 1 from attendance_session other where other.employee_id = ${attendanceSession.employeeId} and other.work_date = ${attendanceSession.workDate} and (other.started_at, other.id) > (${attendanceSession.startedAt}, ${attendanceSession.id}))`,
    })
    .from(attendanceSession)
    .innerJoin(employee, eq(employee.id, attendanceSession.employeeId))
    .where(
      and(
        scope === 'team' ? reviewerScope(reviewerId) : undefined,
        scope === 'team' ? ne(employee.userId, reviewerId) : undefined,
        userId ? eq(employee.userId, userId) : undefined,
        exceptionsOnly
          ? sql`${attendanceSession.reviewState} = 'pending' and (${attendanceSession.endedAt} is not null or ${now}::timestamptz - ${attendanceSession.startedAt} >= ${attendanceSession.maxOpenHours} * interval '1 hour')`
          : undefined,
      ),
    )
    .orderBy(desc(attendanceSession.startedAt), desc(attendanceSession.id))
    .limit(51)
    .offset(page * 50)
}

export async function lockReviewSubject(
  tx: AttendanceTransaction,
  reviewerId: string,
  sessionId: string,
  scope: 'team' | 'company' | 'self' = 'team',
) {
  const target = (
    await tx
      .select({ employeeId: attendanceSession.employeeId })
      .from(attendanceSession)
      .where(
        and(
          eq(attendanceSession.id, sessionId),
          scope === 'team'
            ? reviewerScope(reviewerId)
            : scope === 'self'
              ? sql`${attendanceSession.employeeId} in (select ${employee.id} from ${employee} where ${employee.userId} = ${reviewerId})`
              : undefined,
        ),
      )
      .limit(1)
  ).at(0)
  if (!target) return null
  // Share-lock the assignment so revocation cannot race an authorized review.
  const assignment =
    scope === 'team'
      ? (
          await tx
            .select()
            .from(attendanceReviewer)
            .where(
              and(
                eq(attendanceReviewer.reviewerId, reviewerId),
                eq(attendanceReviewer.employeeId, target.employeeId),
              ),
            )
            .for('share')
        ).at(0)
      : true
  if (!assignment) return null
  const person = (
    await tx
      .select()
      .from(employee)
      .where(eq(employee.id, target.employeeId))
      .for('update')
  ).at(0)
  if (
    !person ||
    (scope === 'self'
      ? person.userId !== reviewerId
      : person.userId === reviewerId)
  )
    return null
  const record = (
    await tx
      .select()
      .from(attendanceSession)
      .where(eq(attendanceSession.id, sessionId))
      .for('update')
  ).at(0)
  return record ?? null
}

export async function attendanceActor(
  tx: AttendanceTransaction,
  actorId: string,
) {
  const identity = (
    await tx
      .select({
        roles: user.roles,
        permissionOverrides: user.permissionOverrides,
        state: user.accessState,
      })
      .from(user)
      .where(eq(user.id, actorId))
      .for('share')
  ).at(0)
  const person = (
    await tx
      .select({ status: employee.status })
      .from(employee)
      .where(eq(employee.userId, actorId))
      .for('share')
  ).at(0)
  return { identity, person }
}

export async function recordAttendanceAudit(
  tx: AttendanceTransaction,
  actorId: string,
  targetId: string,
  action: string,
  reason: string,
  before: unknown,
  after: unknown,
) {
  await tx
    .insert(attendanceAudit)
    .values({ actorId, targetId, action, reason, before, after })
}

/** Validate the round trip to reject nonexistent DST wall times. PostgreSQL resolves ambiguous times to standard time, as scheduling does. */
export async function localAttendanceInstant(
  tx: AttendanceTransaction,
  value: string,
  timezone: string,
) {
  const rows = await tx
    .select({
      instant:
        sql<Date>`(${value}::timestamp at time zone ${timezone})`.mapWith(
          attendanceSession.startedAt,
        ),
      valid: sql<boolean>`to_char((${value}::timestamp at time zone ${timezone}) at time zone ${timezone}, 'YYYY-MM-DD"T"HH24:MI') = ${value}`,
    })
    .from(sql`(select 1) as singleton`)
    .limit(1)
  const row = rows.at(0)
  return row?.valid ? row.instant : null
}

export function hasOverlappingSession(
  tx: AttendanceTransaction,
  employeeId: string,
  sessionId: string,
  start: Date,
  end: Date,
) {
  return tx
    .select({ id: attendanceSession.id })
    .from(attendanceSession)
    .where(
      and(
        eq(attendanceSession.employeeId, employeeId),
        ne(attendanceSession.id, sessionId),
        sql`${attendanceSession.startedAt} < ${end} and coalesce(${attendanceSession.endedAt}, 'infinity'::timestamptz) > ${start}`,
      ),
    )
    .limit(1)
}

/**
 * True when any of the employee's sessions is still open or ends after `start`: an open session
 * starting at `start` would overlap it. Sessions cannot start in the future, so this covers the
 * whole open interval.
 */
export async function sessionOverlappingOpenInterval(
  tx: AttendanceTransaction,
  employeeId: string,
  start: Date,
) {
  const rows = await tx
    .select({ id: attendanceSession.id })
    .from(attendanceSession)
    .where(
      and(
        eq(attendanceSession.employeeId, employeeId),
        sql`coalesce(${attendanceSession.endedAt}, 'infinity'::timestamptz) > ${start}`,
      ),
    )
    .limit(1)
  return rows.length > 0
}

/** Whether the employee still has a finished, undecided session on that work date. */
export async function hasPendingSessionsOn(
  tx: AttendanceTransaction,
  employeeId: string,
  workDate: string,
) {
  const [row] = await tx
    .select({ id: attendanceSession.id })
    .from(attendanceSession)
    .where(
      and(
        eq(attendanceSession.employeeId, employeeId),
        eq(attendanceSession.workDate, workDate),
        eq(attendanceSession.reviewState, 'pending'),
        sql`${attendanceSession.endedAt} is not null`,
      ),
    )
    .limit(1)
  return Boolean(row)
}

export async function notificationSubject(
  tx: AttendanceTransaction,
  employeeId: string,
) {
  return (
    await tx
      .select({ userId: employee.userId })
      .from(employee)
      .where(eq(employee.id, employeeId))
  ).at(0)?.userId
}
