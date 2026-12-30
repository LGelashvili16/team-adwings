import '@tanstack/react-start/server-only'
import { effectiveEmploymentStatus } from '#/features/employees/server/employment-status.server'
import { and, desc, eq, gt, gte, isNull, sql } from 'drizzle-orm'
import { db } from '#/db'
import {
  attendanceAudit,
  attendanceClockBlock,
  attendanceNightLock,
  attendanceSession,
  employee,
  user,
} from '#/db/schema'
import type { AttendanceDay } from '../attendance.types'
import {
  DEFAULT_EARLY_START_GRACE_MINUTES,
  DEFAULT_LATE_START_GRACE_MINUTES,
  startDeviationBeyondGrace,
} from '../attendance.rules'
import {
  awaitingClockUnblockSql,
  countedSessionSecondsSql,
  gpsDepartureSql,
} from './attendance-counted-time.server'

export type AttendanceTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]
export const transactAttendance = db.transaction.bind(db)

/**
 * The employee's active clock-in block with the session that caused it, or null. Callers that
 * then write hold the employee row lock from employeeForActor, which orders this read against
 * the background task that creates blocks.
 */
export async function activeClockBlock(
  tx: AttendanceTransaction,
  employeeId: string,
) {
  return (
    (
      await tx
        .select({
          id: attendanceClockBlock.id,
          blockedAt: attendanceClockBlock.blockedAt,
          sessionId: attendanceSession.id,
          workDate: attendanceSession.workDate,
          timezone: attendanceSession.timezone,
          startedAt: attendanceSession.startedAt,
          endedAt: attendanceSession.endedAt,
          revision: attendanceSession.revision,
        })
        .from(attendanceClockBlock)
        .innerJoin(
          attendanceSession,
          eq(attendanceSession.id, attendanceClockBlock.sessionId),
        )
        .where(
          and(
            eq(attendanceClockBlock.employeeId, employeeId),
            isNull(attendanceClockBlock.liftedAt),
          ),
        )
        .limit(1)
    ).at(0) ?? null
  )
}

/** Locks a still-active block for unblocking; null when it does not exist or is already lifted. */
export async function lockActiveClockBlock(
  tx: AttendanceTransaction,
  blockId: string,
) {
  return (
    (
      await tx
        .select()
        .from(attendanceClockBlock)
        .where(
          and(
            eq(attendanceClockBlock.id, blockId),
            isNull(attendanceClockBlock.liftedAt),
          ),
        )
        .for('update')
    ).at(0) ?? null
  )
}

export async function liftClockBlock(
  tx: AttendanceTransaction,
  blockId: string,
  lift: { liftedAt: Date; liftedById: string; liftReason: string },
) {
  return tx
    .update(attendanceClockBlock)
    .set(lift)
    .where(
      and(
        eq(attendanceClockBlock.id, blockId),
        isNull(attendanceClockBlock.liftedAt),
      ),
    )
    .returning({ id: attendanceClockBlock.id })
}

/** The employee's night clock-out lock still in force at `now`, or null. */
export async function activeNightLock(
  tx: AttendanceTransaction,
  employeeId: string,
  now: Date,
) {
  return (
    (
      await tx
        .select({
          id: attendanceNightLock.id,
          sessionId: attendanceNightLock.sessionId,
          clockedOutAt: attendanceNightLock.clockedOutAt,
          endsAt: attendanceNightLock.endsAt,
        })
        .from(attendanceNightLock)
        .where(
          and(
            eq(attendanceNightLock.employeeId, employeeId),
            isNull(attendanceNightLock.liftedAt),
            gt(attendanceNightLock.endsAt, now),
          ),
        )
        .orderBy(desc(attendanceNightLock.endsAt))
        .limit(1)
    ).at(0) ?? null
  )
}

/** Records the lock a night clock-out starts; the session's unique index makes it once per session. */
export async function insertNightLock(
  tx: AttendanceTransaction,
  values: {
    employeeId: string
    sessionId: string
    clockedOutAt: Date
    endsAt: Date
  },
) {
  return tx
    .insert(attendanceNightLock)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: attendanceNightLock.id })
}

/** Locks a lock row that is still in force, so two HR users cannot lift it twice. */
export async function lockActiveNightLock(
  tx: AttendanceTransaction,
  lockId: string,
  now: Date,
) {
  return (
    (
      await tx
        .select()
        .from(attendanceNightLock)
        .where(
          and(
            eq(attendanceNightLock.id, lockId),
            isNull(attendanceNightLock.liftedAt),
            gt(attendanceNightLock.endsAt, now),
          ),
        )
        .for('update')
    ).at(0) ?? null
  )
}

export async function liftNightLock(
  tx: AttendanceTransaction,
  lockId: string,
  lift: { liftedAt: Date; liftedById: string; liftReason: string },
) {
  return tx
    .update(attendanceNightLock)
    .set(lift)
    .where(
      and(
        eq(attendanceNightLock.id, lockId),
        isNull(attendanceNightLock.liftedAt),
      ),
    )
    .returning({ id: attendanceNightLock.id })
}

export async function employeeDaySessions(
  tx: AttendanceTransaction,
  employeeId: string,
  date: string,
  page: number,
) {
  return tx
    .select({
      id: attendanceSession.id,
      startedBy: sql<
        string | null
      >`(select u.name from attendance_punch p join "user" u on u.id = p.actor_id where p.session_id = attendance_session.id and p.kind = 'in')`,
      endedBy: sql<
        string | null
      >`(select u.name from attendance_punch p join "user" u on u.id = p.actor_id where p.session_id = attendance_session.id and p.kind = 'out')`,
      timezone: attendanceSession.timezone,
      startedAt: attendanceSession.startedAt,
      endedAt: attendanceSession.endedAt,
      originalStartedAt: attendanceSession.originalStartedAt,
      originalEndedAt: attendanceSession.originalEndedAt,
      autoClosedAt: attendanceSession.autoClosedAt,
      scheduleClosedAt: attendanceSession.scheduleClosedAt,
      reviewState: attendanceSession.reviewState,
      uncounted: awaitingClockUnblockSql,
      gpsDeparture: gpsDepartureSql,
      // Qualify the correlated ID explicitly: single-table Drizzle projections otherwise unqualify column references.
      corrected: sql<boolean>`exists (select 1 from ${attendanceAudit} where ${attendanceAudit.targetId} = attendance_session.id::text and ${attendanceAudit.action} = 'attendance.corrected')`,
    })
    .from(attendanceSession)
    .where(
      and(
        eq(attendanceSession.employeeId, employeeId),
        eq(attendanceSession.workDate, date),
      ),
    )
    .orderBy(desc(attendanceSession.startedAt), desc(attendanceSession.id))
    .limit(21)
    .offset(page * 20)
}

/** Project only attendance correction details belonging to this authenticated employee. */
export async function employeeCorrections(
  tx: AttendanceTransaction,
  employeeId: string,
  page: number,
) {
  const rows = await tx
    .select({
      id: attendanceAudit.id,
      actorName: user.name,
      reason: attendanceAudit.reason,
      createdAt: attendanceAudit.createdAt,
      workDate: attendanceSession.workDate,
      timezone: attendanceSession.timezone,
      beforeStart: sql<string>`${attendanceAudit.before}->>'startedAt'`,
      beforeEnd: sql<string | null>`${attendanceAudit.before}->>'endedAt'`,
      afterStart: sql<string>`${attendanceAudit.after}->>'startedAt'`,
      afterEnd: sql<string | null>`${attendanceAudit.after}->>'endedAt'`,
    })
    .from(attendanceAudit)
    .innerJoin(
      attendanceSession,
      sql`${attendanceSession.id}::text = ${attendanceAudit.targetId}`,
    )
    .innerJoin(user, eq(user.id, attendanceAudit.actorId))
    .where(
      and(
        eq(attendanceSession.employeeId, employeeId),
        eq(attendanceAudit.action, 'attendance.corrected'),
      ),
    )
    .orderBy(desc(attendanceAudit.createdAt), desc(attendanceAudit.id))
    .limit(21)
    .offset(page * 20)
  return {
    items: rows
      .slice(0, 20)
      .map(({ beforeStart, beforeEnd, afterStart, afterEnd, ...row }) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        before: { startedAt: beforeStart, endedAt: beforeEnd },
        after: { startedAt: afterStart, endedAt: afterEnd },
      })),
    hasMore: rows.length > 20,
  }
}

/**
 * Takes the exclusive lock on the employee row of the account that is punching for itself, before
 * any other lock of the punch. The clock authorization first share-locks this row and then locks
 * the browser's device row; without this, two punches of the same employee (a clock-in and a
 * clock-out sent together, or two clock-ins) both held the share lock, and each one's later
 * upgrade to the exclusive lock waited for the other until PostgreSQL aborted one as a deadlock.
 * Taking it first makes the second punch simply wait for the first.
 */
export async function lockOwnEmployeeForPunch(
  tx: AttendanceTransaction,
  userId: string,
) {
  await tx
    .select({ id: employee.id })
    .from(employee)
    .where(eq(employee.userId, userId))
    .for('update')
}

export async function employeeForActor(
  tx: AttendanceTransaction,
  actorId: string,
  write: boolean,
) {
  const identity = (
    await tx
      .select({ state: user.accessState })
      .from(user)
      .where(eq(user.id, actorId))
      .for('share')
  ).at(0)
  const query = tx
    .select({ id: employee.id, status: effectiveEmploymentStatus })
    .from(employee)
    .where(eq(employee.userId, actorId))
  const person = (await query.for(write ? 'update' : 'share')).at(0)
  return { identity, person }
}
const sessionProjection = {
  id: attendanceSession.id,
  workDate: attendanceSession.workDate,
  timezone: attendanceSession.timezone,
  startedAt: attendanceSession.startedAt,
  endedAt: attendanceSession.endedAt,
  expectedEndAt: attendanceSession.expectedEndAt,
  expectedStartAt: attendanceSession.expectedStartAt,
  maxOpenHours: attendanceSession.maxOpenHours,
  lateStartGraceMinutes: attendanceSession.lateStartGraceMinutes,
  earlyStartGraceMinutes: attendanceSession.earlyStartGraceMinutes,
  scheduleCutoffAt: attendanceSession.scheduleCutoffAt,
  cutoffKind: attendanceSession.cutoffKind,
}
export async function latestSession(
  tx: AttendanceTransaction,
  employeeId: string,
) {
  return (
    (
      await tx
        .select(sessionProjection)
        .from(attendanceSession)
        .where(eq(attendanceSession.employeeId, employeeId))
        .orderBy(desc(attendanceSession.startedAt), desc(attendanceSession.id))
        .limit(1)
    ).at(0) ?? null
  )
}
export async function openSession(
  tx: AttendanceTransaction,
  employeeId: string,
) {
  return (
    (
      await tx
        .select(sessionProjection)
        .from(attendanceSession)
        .where(
          and(
            eq(attendanceSession.employeeId, employeeId),
            isNull(attendanceSession.endedAt),
          ),
        )
        .limit(1)
    ).at(0) ?? null
  )
}
export async function sessionForRequest(
  tx: AttendanceTransaction,
  employeeId: string,
  requestId: string,
) {
  return (
    (
      await tx
        .select({ id: attendanceSession.id })
        .from(attendanceSession)
        .where(
          and(
            eq(attendanceSession.employeeId, employeeId),
            eq(attendanceSession.requestId, requestId),
          ),
        )
        .limit(1)
    ).at(0) ?? null
  )
}
export async function insertSession(
  tx: AttendanceTransaction,
  value: typeof attendanceSession.$inferInsert,
) {
  return (
    await tx
      .insert(attendanceSession)
      .values(value)
      .returning({ id: attendanceSession.id })
  ).at(0)
}
export async function endSession(
  tx: AttendanceTransaction,
  employeeId: string,
  sessionId: string,
  now: Date,
) {
  return tx
    .update(attendanceSession)
    .set({
      endedAt: now,
      originalEndedAt: now,
      revision: sql`${attendanceSession.revision} + 1`,
    })
    .where(
      and(
        eq(attendanceSession.id, sessionId),
        eq(attendanceSession.employeeId, employeeId),
        isNull(attendanceSession.endedAt),
        sql`${attendanceSession.startedAt} <= ${now}`,
      ),
    )
    .returning({ id: attendanceSession.id })
}

/** Group only this employee's sessions in SQL; never fetch another employee's attendance for browser filtering. */
/** Work days with records shown on the employee's own attendance page. */
export const RECENT_ATTENDANCE_DAYS = 5

export async function attendanceDays(
  tx: AttendanceTransaction,
  employeeId: string,
  now: Date,
  since?: string,
): Promise<Array<AttendanceDay>> {
  const actualEnd = sql`coalesce(${attendanceSession.endedAt}, ${now}::timestamptz)`
  const scheduled = sql`${attendanceSession.expectedEndAt} > ${attendanceSession.expectedStartAt}`
  // Mirrors sessionMetrics: time before the schedule counts only when the clock-in was more than the session's early-start grace before it.
  const beyondEarlyStartGrace = sql`floor(extract(epoch from (${attendanceSession.expectedStartAt} - ${attendanceSession.startedAt}))) > ${attendanceSession.earlyStartGraceMinutes} * 60`
  const beforeSchedule = sql`case when ${beyondEarlyStartGrace} then greatest(0, extract(epoch from (least(${actualEnd}, ${attendanceSession.expectedStartAt}) - ${attendanceSession.startedAt}))) else 0 end`
  const afterSchedule = sql`greatest(0, extract(epoch from (${actualEnd} - greatest(${attendanceSession.startedAt}, ${attendanceSession.expectedEndAt}))))`
  // A forgotten after-hours session counts 0 until HR unblocks clock-in (task D).
  const counted = sql`not ${awaitingClockUnblockSql}`
  const rows = await tx
    .select({
      date: attendanceSession.workDate,
      timezone: sql<string>`min(${attendanceSession.timezone})`,
      firstIn: sql<Date>`min(${attendanceSession.startedAt})`.mapWith(
        attendanceSession.startedAt,
      ),
      lastOut: sql<Date>`max(${attendanceSession.endedAt})`.mapWith(
        (value: string | null) => (value === null ? null : new Date(value)),
      ),
      seconds: sql<number>`sum(${countedSessionSecondsSql(now)})`.mapWith(
        Number,
      ),
      uncounted: sql<boolean>`bool_or(${awaitingClockUnblockSql})`,
      lateSeconds:
        sql<number>`greatest(0, extract(epoch from (min(${attendanceSession.startedAt}) filter (where ${scheduled}) - min(${attendanceSession.expectedStartAt}) filter (where ${scheduled}))))`.mapWith(
          Number,
        ),
      earlySeconds:
        sql<number>`case when bool_or(${attendanceSession.endedAt} is null) then 0 else greatest(0, extract(epoch from (max(${attendanceSession.expectedEndAt}) filter (where ${scheduled}) - max(${attendanceSession.endedAt}) filter (where ${scheduled})))) end`.mapWith(
          Number,
        ),
      incomplete: sql<boolean>`bool_or(${attendanceSession.endedAt} is null)`,
      earlyStartSeconds:
        sql<number>`greatest(0, extract(epoch from (min(${attendanceSession.expectedStartAt}) filter (where ${scheduled}) - min(${attendanceSession.startedAt}) filter (where ${scheduled}))))`.mapWith(
          Number,
        ),
      outsideSeconds:
        sql<number>`coalesce(sum(${beforeSchedule} + ${afterSchedule}) filter (where ${counted}), 0)`.mapWith(
          Number,
        ),
      // Arrival grace comes from the day's first scheduled session, the one whose start is labelled; null on days without a schedule.
      lateStartGraceMinutes: sql<
        number | null
      >`(array_agg(${attendanceSession.lateStartGraceMinutes} order by ${attendanceSession.startedAt}) filter (where ${scheduled}))[1]`.mapWith(
        (value: string | number | null) =>
          value === null ? null : Number(value),
      ),
      earlyStartGraceMinutes: sql<
        number | null
      >`(array_agg(${attendanceSession.earlyStartGraceMinutes} order by ${attendanceSession.startedAt}) filter (where ${scheduled}))[1]`.mapWith(
        (value: string | number | null) =>
          value === null ? null : Number(value),
      ),
      approvedOutsideSeconds:
        sql<number>`sum(${attendanceSession.approvedOutsideSeconds})`.mapWith(
          Number,
        ),
      pendingReviews:
        sql<number>`count(*) filter (where ${attendanceSession.reviewState} = 'pending' and ${attendanceSession.endedAt} is not null)`.mapWith(
          Number,
        ),
      rejectedReviews:
        sql<number>`count(*) filter (where ${attendanceSession.reviewState} = 'rejected')`.mapWith(
          Number,
        ),
      requiresReview: sql<boolean>`bool_or((${attendanceSession.endedAt} is null and ${now}::timestamptz - ${attendanceSession.startedAt} >= ${attendanceSession.maxOpenHours} * interval '1 hour') or (${attendanceSession.autoClosedAt} is not null and ${attendanceSession.reviewState} = 'pending'))`,
      corrected: sql<boolean>`bool_or((${attendanceSession.originalStartedAt} is not null and ${attendanceSession.originalStartedAt} <> ${attendanceSession.startedAt}) or (${attendanceSession.endedAt} is not null and (coalesce(${attendanceSession.originalEndedAt}, ${attendanceSession.autoClosedAt}) is null or coalesce(${attendanceSession.originalEndedAt}, ${attendanceSession.autoClosedAt}) <> ${attendanceSession.endedAt})))`,
    })
    .from(attendanceSession)
    .where(
      and(
        eq(attendanceSession.employeeId, employeeId),
        since ? gte(attendanceSession.workDate, since) : undefined,
      ),
    )
    .groupBy(attendanceSession.workDate)
    .orderBy(desc(attendanceSession.workDate))
    .limit(since ? 8 : RECENT_ATTENDANCE_DAYS)
  return rows.map(
    ({ lateStartGraceMinutes, earlyStartGraceMinutes, ...row }) => ({
      ...row,
      firstIn: row.firstIn.toISOString(),
      lastOut:
        row.incomplete || !row.lastOut ? null : row.lastOut.toISOString(),
      seconds: Math.floor(row.seconds),
      lateSeconds: Math.ceil(
        startDeviationBeyondGrace(
          row.lateSeconds,
          (lateStartGraceMinutes ?? DEFAULT_LATE_START_GRACE_MINUTES) * 60,
        ),
      ),
      earlySeconds: Math.ceil(row.earlySeconds),
      earlyStartSeconds: Math.ceil(
        startDeviationBeyondGrace(
          row.earlyStartSeconds,
          (earlyStartGraceMinutes ?? DEFAULT_EARLY_START_GRACE_MINUTES) * 60,
        ),
      ),
      outsideSeconds: Math.floor(row.outsideSeconds),
    }),
  )
}
