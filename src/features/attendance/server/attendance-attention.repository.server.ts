import '@tanstack/react-start/server-only'
import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import {
  attendanceClockBlock,
  attendanceSession,
  employee,
  user,
} from '#/db/schema'
import { effectiveEmploymentStatus } from '#/features/employees/server/employment-status.server'
import type { AttendanceTransaction } from './attendance.repository.server'
import { sessionAwaitsReviewSql } from './attendance-review-sql.server'

/**
 * Employees of active employment with a clock-in block still in force, longest blocked first.
 * Every block counts whatever its month: a blocked employee cannot start work at all.
 */
export async function blockedEmployees(
  tx: AttendanceTransaction,
  limit: number,
) {
  const rows = await tx
    .select({
      userId: employee.userId,
      name: sql<string>`coalesce(${employee.fullName}, ${user.name})`,
      blockedAt: attendanceClockBlock.blockedAt,
      workDate: attendanceSession.workDate,
      timezone: attendanceSession.timezone,
      startedAt: attendanceSession.startedAt,
      total: sql<number>`count(*) over ()`.mapWith(Number),
    })
    .from(attendanceClockBlock)
    .innerJoin(
      attendanceSession,
      eq(attendanceSession.id, attendanceClockBlock.sessionId),
    )
    .innerJoin(employee, eq(employee.id, attendanceClockBlock.employeeId))
    .innerJoin(user, eq(user.id, employee.userId))
    .where(
      and(
        isNull(attendanceClockBlock.liftedAt),
        eq(effectiveEmploymentStatus, 'active'),
      ),
    )
    .orderBy(asc(attendanceClockBlock.blockedAt), asc(employee.id))
    .limit(limit)
  return {
    total: rows.at(0)?.total ?? 0,
    employees: rows.flatMap((row) =>
      row.userId
        ? [
            {
              userId: row.userId,
              name: row.name,
              blockedAt: row.blockedAt.toISOString(),
              workDate: row.workDate,
              timezone: row.timezone,
              startedAt: row.startedAt.toISOString(),
            },
          ]
        : [],
    ),
  }
}

type ReviewRow = {
  user_id: string
  name: string
  sessions: number | string
  oldest_date: string
  employee_total: number | string
  session_total: number | string
}

/**
 * Employees of active employment with sessions awaiting review (sessionAwaitsReview) since
 * `since`, oldest first. `excludeUserId` leaves out an actor who may not decide on their own.
 * Sessions behind a block still in force are counted by the blocked card instead, so one
 * forgotten clock-out is not reported twice.
 */
export async function employeesAwaitingReview(
  tx: AttendanceTransaction,
  input: {
    since: string
    now: Date
    excludeUserId: string | null
    limit: number
  },
) {
  const rows = (
    await tx.execute<ReviewRow>(sql`select e.user_id, coalesce(e.full_name, u.name) as name,
      count(*) as sessions, min(s.work_date)::text as oldest_date,
      count(*) over () as employee_total, sum(count(*)) over () as session_total
    from attendance_session s
      join employee e on e.id = s.employee_id
      join "user" u on u.id = e.user_id
    where s.work_date >= ${input.since}::date
      and s.started_at <= ${input.now.toISOString()}::timestamptz
      ${input.excludeUserId ? sql`and e.user_id <> ${input.excludeUserId}` : sql``}
      and e.status = 'active'
      and (e.departure_effective_at is null or e.departure_effective_at > statement_timestamp())
      and ${sessionAwaitsReviewSql('s', input.now)}
      and not exists (select 1 from attendance_clock_block b where b.session_id = s.id and b.lifted_at is null)
    group by e.id, e.user_id, e.full_name, u.name
    order by min(s.work_date), coalesce(e.full_name, u.name), e.id
    limit ${input.limit}`)
  ).rows
  const first = rows.at(0)
  return {
    sessions: first ? Number(first.session_total) : 0,
    employeeTotal: first ? Number(first.employee_total) : 0,
    employees: rows.map((row) => ({
      userId: row.user_id,
      name: row.name,
      sessions: Number(row.sessions),
      oldestDate: row.oldest_date,
    })),
  }
}
