-- The 24-day paid-vacation total now includes the day-off allowance (21 + 3), and approved day offs debit
-- vacation_remaining_days as well. Earlier approvals only debited remaining_days, so this backfill moves
-- this company year's day-off usage into the combined pool once. Usage is the smaller of the approved
-- day offs reviewed this year and the stored shortfall (annual_days - remaining_days), so balances HR has
-- already restored and usage carried from earlier years are not charged again. No columns change.
WITH company AS (
  SELECT coalesce(
    (SELECT timezone FROM company_schedule WHERE effective_from <= (now() AT TIME ZONE timezone)::date ORDER BY effective_from DESC LIMIT 1),
    'Asia/Tbilisi'
  ) AS timezone
), period AS (
  SELECT timezone, extract(year FROM now() AT TIME ZONE timezone)::int AS year FROM company
), approved AS (
  SELECT r.requester_id AS user_id, count(*)::int AS days
  FROM leave_request r, period p
  WHERE r.kind = 'day_off' AND r.status = 'approved'
    AND extract(year FROM r.reviewed_at AT TIME ZONE p.timezone)::int = p.year
  GROUP BY r.requester_id
), usage AS (
  SELECT b.user_id,
    least(a.days, greatest(0, b.annual_days - b.remaining_days)) AS days,
    b.vacation_remaining_days AS before_days
  FROM day_off_balance b
  JOIN approved a ON a.user_id = b.user_id
  CROSS JOIN period p
  CROSS JOIN day_off_setting s
  WHERE s.id = 1 AND NOT (s.reset_yearly AND b.period_year < p.year)
), audited AS (
  INSERT INTO day_off_allowance_audit (actor_id, target_user_id, action, reason, before, after)
  SELECT NULL, u.user_id, 'day_off_combined', 'Day off-ები შვებულების საერთო ბალანსში ჩაითვალა',
    jsonb_build_object('vacationRemainingDays', u.before_days),
    jsonb_build_object('vacationRemainingDays', greatest(0, u.before_days - u.days), 'dayOffDays', u.days)
  FROM usage u
  WHERE u.days > 0
  RETURNING target_user_id
)
UPDATE day_off_balance b
SET vacation_remaining_days = greatest(0, b.vacation_remaining_days - u.days),
  revision = b.revision + 1,
  updated_at = now()
FROM usage u
WHERE u.user_id = b.user_id AND u.days > 0;
