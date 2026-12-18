import '@tanstack/react-start/server-only'
import { sql } from 'drizzle-orm'
import {
  AFTER_SCHEDULE_CHECK_MINUTES,
  EARLY_ARRIVAL_CHECK_MINUTES,
} from '../attendance.rules'

/**
 * SQL twins of the review rules in attendance.rules.ts, so the company directory filter, the
 * reviewer digest and the dashboard count read one definition. `alias` names the
 * attendance_session row in the surrounding query: the table name itself, or an alias such as
 * `s`. Change these together with sessionNeedsCheck and sessionAwaitsReview.
 */
function sessionColumn(alias: string, column: string) {
  return sql`${sql.identifier(alias)}.${sql.identifier(column)}`
}

/**
 * sessionNeedsCheck in SQL: a finished, undecided session that is after hours, on a day without
 * scheduled hours, more than EARLY_ARRIVAL_CHECK_MINUTES before the scheduled start (early time
 * counts only beyond the session's early-start grace, as in sessionMetrics), or more than
 * AFTER_SCHEDULE_CHECK_MINUTES after the scheduled end.
 */
export function sessionNeedsCheckSql(alias: string) {
  const column = (name: string) => sessionColumn(alias, name)
  const beforeScheduleSeconds = sql`(case when floor(extract(epoch from ${column('expected_start_at')} - ${column('started_at')})) > ${column('early_start_grace_minutes')} * 60
      then greatest(0, floor(extract(epoch from least(${column('ended_at')}, ${column('expected_start_at')}) - ${column('started_at')}))) else 0 end)`
  const afterScheduleSeconds = sql`greatest(0, floor(extract(epoch from ${column('ended_at')} - greatest(${column('started_at')}, ${column('expected_end_at')}))))`
  return sql<boolean>`(${column('ended_at')} is not null and ${column('review_state')} = 'pending' and (${column('cutoff_kind')} = 'after_hours'
    or ${column('expected_start_at')} = ${column('expected_end_at')}
    or ${beforeScheduleSeconds} > ${EARLY_ARRIVAL_CHECK_MINUTES * 60}
    or ${afterScheduleSeconds} > ${AFTER_SCHEDULE_CHECK_MINUTES * 60}))`
}

/**
 * sessionAwaitsReview in SQL: an undecided session closed at the morning cutoff, a finished one
 * that needs a check, or one still open beyond its long-session threshold at `now`.
 */
export function sessionAwaitsReviewSql(alias: string, now: Date) {
  const column = (name: string) => sessionColumn(alias, name)
  return sql<boolean>`(${column('review_state')} = 'pending' and (
    ${column('auto_closed_at')} is not null
    or (${column('auto_closed_at')} is null and ${sessionNeedsCheckSql(alias)})
    or (${column('ended_at')} is null and ${now.toISOString()}::timestamptz - ${column('started_at')} >= ${column('max_open_hours')} * interval '1 hour')))`
}
