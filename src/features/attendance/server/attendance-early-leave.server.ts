import '@tanstack/react-start/server-only'
import { sql } from 'drizzle-orm'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import type { AttendanceTransaction } from './attendance.repository.server'
import { automaticCheckoutTimes } from './attendance-session-settings.server'

/**
 * Applies an approved early leave to the employee's undecided sessions on that work date. The
 * approved time becomes the scheduled end, so leaving then is not an early finish and a clock-out
 * more than OUTSIDE_SCHEDULE_CHECK_MINUTES later needs a check. An open session's evening cutoff
 * moves to the approved time plus the allowance when that is still ahead, so a forgotten
 * clock-out is not paid until the original schedule end. A cutoff already passed is never moved
 * back, because the session would then end retroactively. Decided sessions are left as decided.
 * Called by the leave workflow inside its approval transaction; clock-in reads the same leave.
 */
export async function applyApprovedEarlyLeave(
  tx: AttendanceTransaction,
  input: { userId: string; date: string; leaveTime: string },
  // The application clock, like every other attendance write; not the database clock.
  now = new Date(),
) {
  const { allowanceMinutes } = await automaticCheckoutTimes(tx)
  const changed = await tx.execute<{ employee_id: string }>(sql`
    with target as (
      select s.id, ((${input.date}::date + ${input.leaveTime}::time) at time zone s.timezone) as leave_at
      from attendance_session s join employee e on e.id = s.employee_id
      where e.user_id = ${input.userId} and s.work_date = ${input.date}::date
        and s.review_state = 'pending'
      for update of s
    )
    update attendance_session s set
      expected_end_at = t.leave_at,
      schedule_cutoff_at = case
        when s.ended_at is null and s.cutoff_kind = 'evening'
          and t.leave_at + make_interval(mins => ${allowanceMinutes}) > ${now.toISOString()}::timestamptz
          and t.leave_at + make_interval(mins => ${allowanceMinutes}) < s.schedule_cutoff_at
        then t.leave_at + make_interval(mins => ${allowanceMinutes})
        else s.schedule_cutoff_at end,
      revision = s.revision + 1
    from target t
    where s.id = t.id and s.expected_start_at < t.leave_at and t.leave_at < s.expected_end_at
    returning s.employee_id`)
  for (const employeeId of new Set(changed.rows.map((row) => row.employee_id)))
    await signalRealtime(tx, { topic: 'attendance', subjectId: employeeId })
}
