import '@tanstack/react-start/server-only'
import { sql } from 'drizzle-orm'
import type { GpsDepartureInfo } from '../attendance.types'

/**
 * True while the session is a forgotten after-hours session that HR has not decided yet: the
 * server closed it at the morning clock-out and its clock-in block is still active. Until HR
 * unblocks, keeping the automatic end or saving the real one, the session counts 0 hours in
 * attendance totals, timesheets and payroll (decisions 4 and 12 of the overtime task list).
 *
 * It references `attendance_session` by its table name so it works in single-table projections
 * and correlated subqueries alike, which Drizzle would otherwise render unqualified. The unique
 * index on the block's session makes each check one index lookup.
 */
export const awaitingClockUnblockSql = sql<boolean>`exists (select 1 from attendance_clock_block acb where acb.session_id = attendance_session.id and acb.lifted_at is null)`

/**
 * GPS departure evidence of the session (task E), or null: whether GPS ended it when the job's
 * vehicle left, or only flagged it, with the departure time and the stops walked over. Like
 * `awaitingClockUnblockSql`, it references `attendance_session` by name for correlated use.
 */
export const gpsDepartureSql = sql<GpsDepartureInfo | null>`(select json_build_object('trigger', d.trigger, 'outcome', d.outcome, 'departedAt', d.departed_at, 'flagReason', d.flag_reason, 'stops', d.stops, 'silentExit', coalesce((select c.silent from gps_office_crossing c where c.id = d.office_crossing_id), false), 'crewCorrected', d.crew_corrected_at is not null) from attendance_gps_departure d where d.session_id = attendance_session.id)`

/** Counted seconds of one session row: 0 while it awaits HR's unblock, else its elapsed time up to `now`. */
export function countedSessionSecondsSql(now: Date | string) {
  const instant = typeof now === 'string' ? now : now.toISOString()
  return sql`case when ${awaitingClockUnblockSql} then 0 else greatest(0, extract(epoch from (coalesce(attendance_session.ended_at, ${instant}::timestamptz) - attendance_session.started_at))) end`
}
