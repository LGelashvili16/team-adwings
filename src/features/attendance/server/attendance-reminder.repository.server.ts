import '@tanstack/react-start/server-only'
import { sql } from 'drizzle-orm'
import { attendanceDigestReceipt } from '#/db/schema'
import {
  hasPermission,
  permissionSchema,
  roleSchema,
} from '#/lib/authorization/permissions'
import type { Permission } from '#/lib/authorization/permissions'
import type { AttendanceTransaction } from './attendance.repository.server'
import { dedicatedRoles } from '#/features/notifications/notification-recipients'
import {
  AFTER_SCHEDULE_CHECK_MINUTES,
  EARLY_ARRIVAL_CHECK_MINUTES,
} from '../attendance.rules'
import type { AutomaticCheckoutKind } from '../attendance.rules'

type Candidate = {
  subject: string
  recipient: string
  date: string
  key: string
}
/** Company-local wall time (HH:MI) and kind of the automatic cutoff, for the notification text. */
type AutomaticCloseCandidate = Candidate & {
  time: string
  kind: AutomaticCheckoutKind
}
/** Whether this close blocked clock-in; false for evening closes and for HR, admin and owner. */
type AutomaticCloseResult = AutomaticCloseCandidate & { blocked: boolean }
type DigestCandidate = Candidate & { session: string; revision: number }
const limit = 64
const activeEmployees = sql`select e.id, e.user_id from employee e join "user" u on u.id=e.user_id
  where e.status='active' and u.access_state='active'`
const undelivered = sql`not exists (select 1 from notification n where n.event_key=c.key and n.recipient_id=c.recipient)`
const array = (items: ReadonlyArray<string>) =>
  sql`array[${sql.join(
    items.map((item) => sql`${item}`),
    sql`,`,
  )}]::text[]`
function grant(permission: Permission) {
  const roles = roleSchema.options.filter((role) =>
    hasPermission([role], permission),
  )
  const overrideRoles = roleSchema.options.filter((role) =>
    hasPermission(
      { roles: [role], permissionOverrides: { allow: [permission], deny: [] } },
      permission,
    ),
  )
  return sql`(not (p.deny ? ${permission}) and p.roles <@ ${array(roleSchema.options)}
    and (p.roles && ${array(roles)} or
      (p.allow ? ${permission} and p.roles && ${array(overrideRoles)})))`
}
// Roles and overrides of the joined user `u`, as `p.roles`, `p.allow` and `p.deny`.
const userPolicy = sql`cross join lateral (select case when u.permission_overrides='null'::jsonb then '{"allow":[],"deny":[]}'::jsonb else u.permission_overrides end as overrides) o
  cross join lateral (select o.overrides->'allow' as allow,o.overrides->'deny' as deny,
    array(select regexp_replace(token,'^[[:space:]]+|[[:space:]]+$','','g') from unnest(string_to_array(u.roles,',')) token) as roles) p`
// Well-formed overrides. Use inside `case when jsonb_typeof(p.allow)='array' and
// jsonb_typeof(p.deny)='array' then ... else false end`, so malformed records fail closed.
const validOverrides = sql`jsonb_array_length(p.allow)<=${permissionSchema.options.length} and jsonb_array_length(p.deny)<=${permissionSchema.options.length}
      and p.allow <@ ${JSON.stringify(permissionSchema.options)}::jsonb and p.deny <@ ${JSON.stringify(permissionSchema.options)}::jsonb
      and not exists (select 1 from jsonb_array_elements_text(p.allow) g(value) where p.deny ? g.value)`
// Mirror the current policy, including fail-closed handling of malformed persisted overrides.
// Active HR, admin, and owner reviewers automatically receive company-wide alerts (excluding self).
// Whether the reviewer holds company-wide attendance access through a dedicated role (HR) or an
// individual grant, rather than only as an administrator or owner; see preferDedicatedRecipients.
const dedicatedReviewer = sql`(not (p.deny ? 'attendance.read.all') and (p.roles && ${array(dedicatedRoles('attendance.read.all'))} or p.allow ? 'attendance.read.all'))`
const reviewers = sql`select e.id as employee_id, u.id as recipient, ${dedicatedReviewer} as dedicated from employee e
  join "user" u on u.access_state='active' and u.id<>e.user_id
  left join employee re on re.user_id=u.id
  ${userPolicy}
  where (re.id is null or re.status='active')
    and case when jsonb_typeof(p.allow)='array' and jsonb_typeof(p.deny)='array' then
      ${validOverrides}
      and ${grant('manage.access')} and ${grant('attendance.review.team')}
      and (
        ${grant('attendance.read.all')}
        or (
          ${grant('attendance.read.team')}
          and exists (select 1 from attendance_reviewer a where a.employee_id=e.id and a.reviewer_id=u.id)
        )
      )
    else false end`
/**
 * Reviewers who act on an employee's attendance alerts: the assigned reviewers and company-wide
 * HR. Administrators and owners hold the same access but receive the alert only when no dedicated
 * reviewer exists for that employee (for example the HR manager's own session).
 */
const preferredReviewers = sql`select r.employee_id, r.recipient from (${reviewers}) r
  where r.dedicated
    or exists (select 1 from attendance_reviewer a where a.employee_id=r.employee_id and a.reviewer_id=r.recipient)
    or not exists (select 1 from (${reviewers}) other where other.employee_id=r.employee_id and other.dedicated)`
/**
 * Reviewers for routine attendance alerts (review digests, long open sessions). An employee's
 * assigned reviewers handle them; company-wide reviewers receive them only for an employee
 * without an eligible assigned reviewer, so the same alert does not reach every manager.
 */
const focusedReviewers = sql`select r.employee_id, r.recipient from (${preferredReviewers}) r
  where exists (select 1 from attendance_reviewer a where a.employee_id=r.employee_id and a.reviewer_id=r.recipient)
    or not exists (select 1 from (${reviewers}) assigned
      join attendance_reviewer a on a.employee_id=assigned.employee_id and a.reviewer_id=assigned.recipient
      where assigned.employee_id=r.employee_id)`
/**
 * Employees whose account may unblock others (HR, admin and owner by default, through
 * attendance.correct.all). They are never blocked: nobody can lift their own block, and a sole
 * owner would otherwise stay blocked for good. Their after-hours session still closes for review.
 * Malformed overrides fail closed, so such an account is blocked like any employee.
 */
const unblockerEmployees = sql`select e.id from employee e join "user" u on u.id=e.user_id
  ${userPolicy}
  where case when jsonb_typeof(p.allow)='array' and jsonb_typeof(p.deny)='array' then
    ${validOverrides} and ${grant('attendance.correct.all')}
  else false end`

// Match employeeWorkingWeekSchema for the entire assignment before converting any stored wall time.
const customDay = sql`select (jsonb_agg(hours) filter (where weekday=to_jsonb(w.weekday)))->0 as hours
  from (select value->'weekday' as weekday, value->'hours' as hours from jsonb_array_elements(ew.days)) days
  having count(*)=7 and count(distinct weekday)=7 and bool_or(hours <> 'null'::jsonb)
    and bool_and(coalesce(weekday in ('1'::jsonb,'2'::jsonb,'3'::jsonb,'4'::jsonb,'5'::jsonb,'6'::jsonb,'7'::jsonb)
      and (hours='null'::jsonb or (jsonb_typeof(hours->'start')='string' and jsonb_typeof(hours->'end')='string'
        and (hours->>'start') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and (hours->>'end') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        and (hours->>'start') collate "C" < (hours->>'end') collate "C")),false))`

export async function checkinCandidates(
  tx: AttendanceTransaction,
  instant: string,
) {
  return (
    await tx.execute<Candidate>(sql`with dates as (
    select (${instant}::timestamptz at time zone timezone)::date + extra as day
    from (select timezone from company_schedule order by effective_from desc limit 1) zone
    cross join (values(0),(1)) offsets(extra)
  ), c as (
    select e.user_id subject, e.user_id recipient, d.day::text date,
      'checkin:'||e.id||':'||d.day as key
    from dates d cross join lateral (select * from company_schedule where effective_from<=d.day
      order by effective_from desc limit 1) cfg
    join company_schedule_day w on w.effective_from=cfg.effective_from and w.weekday=extract(isodow from d.day)
    cross join (${activeEmployees}) e left join employee_work_schedule ew on ew.employee_id=e.id
    left join lateral (${customDay}) custom on true
    cross join lateral (select case when ew.employee_id is null then w.start_time else (custom.hours->>'start')::time end as start,
      case when ew.employee_id is null then w.end_time else (custom.hours->>'end')::time end as finish) h
    cross join lateral (select (d.day+h.start) at time zone cfg.timezone as start,
      (d.day+h.finish) at time zone cfg.timezone as finish) t
    where t.start-make_interval(mins=>cfg.reminder_minutes_before)<=${instant}::timestamptz and ${instant}::timestamptz<t.finish
      and t.start at time zone cfg.timezone=d.day+h.start and t.finish at time zone cfg.timezone=d.day+h.finish
      and not exists (select 1 from company_non_working_day n where n.date=d.day and n.removed_at is null)
      and not exists (select 1 from attendance_session s where s.employee_id=e.id and (s.ended_at is null or s.work_date=d.day))
      -- An approved early leave keeps the day a working day (the employee still comes in and leaves
      -- early), so only real absences suppress the start reminder.
      and not exists (select 1 from leave_request l where l.requester_id=e.user_id and l.status='approved' and l.kind<>'early_leave' and l.start_date<=d.day and (l.end_date is null or d.day<=l.end_date))
      -- A trip day is paid as 8 hours and clock-in is refused on it (business trips, decision 18),
      -- so the person is not told to clock in.
      and not exists (select 1 from business_trip_member m join business_trip bt on bt.id=m.trip_id
        where m.employee_id=e.id and bt.status='active' and m.start_date<=d.day and d.day<=m.end_date)
  ) select * from c where ${undelivered} order by date,subject limit ${limit}`)
  ).rows
}

export async function openCandidates(
  tx: AttendanceTransaction,
  instant: string,
  excessive: boolean,
) {
  const recipients = excessive
    ? sql`select active.user_id as recipient from (${activeEmployees}) active where active.id=e.id union all select r.recipient from (${focusedReviewers}) r where r.employee_id=e.id`
    : sql`select active.user_id as recipient from (${activeEmployees}) active where active.id=e.id`
  const due = excessive
    ? sql`s.started_at+make_interval(hours=>s.max_open_hours)`
    : sql`s.expected_end_at-make_interval(mins=>cfg.checkout_reminder_minutes_before)`
  return (
    await tx.execute<Candidate>(sql`with c as (select e.user_id subject,r.recipient,s.work_date::text date,
    ${excessive ? 'excessive:' : 'checkout:'}::text||s.id as key from attendance_session s join employee e on e.id=s.employee_id
    join company_schedule cfg on cfg.effective_from=s.schedule_effective_from cross join lateral (${recipients}) r
    where s.ended_at is null and ${due}<=${instant}::timestamptz and ${excessive ? sql`true` : sql`s.expected_end_at>s.expected_start_at`})
    select * from c where ${undelivered} order by key,recipient limit ${limit}`)
  ).rows
}

/**
 * Close a bounded batch of open sessions at their automatic cutoff. Sessions left open during an
 * outage are closed at the cutoff, not later.
 * - An 'evening' cutoff is an expected checkout: no review, and only the employee is notified.
 * - An 'after_hours' cutoff is a second forgotten clock-out: the checkout is provisional and
 *   pending review, the employee is blocked from clocking in until HR unblocks, and the employee,
 *   HR and the assigned reviewers are notified. The block insert is in the same statement, so a
 *   session can never close at the morning cutoff without its block. Accounts that may unblock
 *   others (see unblockerEmployees) are closed and reviewed the same way but never blocked.
 */
export async function automaticCloseSessions(
  tx: AttendanceTransaction,
  instant: string,
) {
  return (
    await tx.execute<AutomaticCloseResult>(sql`with due as (
      select s.id, s.schedule_cutoff_at as cutoff, s.cutoff_kind as kind
      from attendance_session s join employee e on e.id=s.employee_id
      where s.ended_at is null and s.schedule_cutoff_at is not null
        and s.schedule_cutoff_at <= ${instant}::timestamptz
        and s.schedule_cutoff_at > s.started_at
        and (e.departure_effective_at is null or e.departure_effective_at > ${instant}::timestamptz)
      order by s.schedule_cutoff_at,s.id limit ${limit} for update of s skip locked
    ), closed as (
      update attendance_session s set ended_at=due.cutoff,
        original_ended_at=case when due.kind='after_hours' then s.original_ended_at else due.cutoff end,
        schedule_closed_at=case when due.kind='after_hours' then null else due.cutoff end,
        auto_closed_at=case when due.kind='after_hours' then due.cutoff else s.auto_closed_at end,
        review_state=case when due.kind='after_hours' then 'pending' else s.review_state end,
        approved_outside_seconds=case when due.kind='after_hours' then 0 else s.approved_outside_seconds end,
        revision=s.revision+1
      from due where s.id=due.id and s.ended_at is null
      returning s.id,s.employee_id,s.work_date,s.schedule_cutoff_at,s.timezone,due.kind
    ), blocked as (
      insert into attendance_clock_block (employee_id, session_id, blocked_at)
      select c.employee_id, c.id, c.schedule_cutoff_at from closed c
      where c.kind='after_hours' and c.employee_id not in (${unblockerEmployees})
      on conflict do nothing
      returning session_id
    ), outcome as (
      select c.*, exists (select 1 from blocked b where b.session_id=c.id) as was_blocked from closed c
    ) select e.user_id subject, r.recipient, c.work_date::text date,
      (case when c.was_blocked then 'clock-block:' when c.kind='after_hours' then 'after-hours-checkout:' else 'schedule-checkout:' end)||c.id as key,
      to_char(c.schedule_cutoff_at at time zone c.timezone, 'HH24:MI') as time,
      c.kind as kind, c.was_blocked as blocked
      from outcome c join employee e on e.id=c.employee_id
      cross join lateral (
        select e.user_id recipient
        union select reviewer.recipient from (${preferredReviewers}) reviewer
          where c.kind='after_hours' and reviewer.employee_id=e.id
      ) r`)
  ).rows
}

/** Tells the employee 15 minutes ahead that an automatic cutoff will end their session. */
export async function automaticCloseWarnings(
  tx: AttendanceTransaction,
  instant: string,
) {
  return (
    await tx.execute<AutomaticCloseResult>(sql`with c as (
      select e.user_id subject,e.user_id recipient,s.work_date::text date,
        'schedule-checkout-warning:'||s.id as key,
        to_char(s.schedule_cutoff_at at time zone s.timezone, 'HH24:MI') as time,
        s.cutoff_kind as kind,
        (s.cutoff_kind='after_hours' and e.id not in (${unblockerEmployees})) as blocked
      from attendance_session s join (${activeEmployees}) e on e.id=s.employee_id
      where s.ended_at is null and s.schedule_cutoff_at is not null
        and s.schedule_cutoff_at - interval '15 minutes' <= ${instant}::timestamptz
        and s.schedule_cutoff_at > ${instant}::timestamptz
    ) select * from c where ${undelivered} order by key limit ${limit}`)
  ).rows
}

/**
 * Every finished session starts pending, so a digest for each of them would reach reviewers for
 * every ordinary working day. Only sessions that need a check (sessionNeedsCheck in
 * attendance.rules.ts, mirrored by the company directory filter) or that the morning cutoff
 * closed (auto_closed_at) are announced; ordinary in-schedule days and evening automatic
 * checkouts stay in the review list without an inbox entry.
 */
const digestNeedsCheck = sql`(s.cutoff_kind='after_hours' or s.auto_closed_at is not null
  or s.expected_start_at=s.expected_end_at
  or (case when floor(extract(epoch from s.expected_start_at-s.started_at)) > s.early_start_grace_minutes*60
      then greatest(0, floor(extract(epoch from least(s.ended_at, s.expected_start_at)-s.started_at))) else 0 end) > ${EARLY_ARRIVAL_CHECK_MINUTES * 60}
  or greatest(0, floor(extract(epoch from s.ended_at-greatest(s.started_at, s.expected_end_at)))) > ${AFTER_SCHEDULE_CHECK_MINUTES * 60})`
export async function digestCandidates(
  tx: AttendanceTransaction,
  instant: string,
) {
  return (
    await tx.execute<DigestCandidate>(sql`with c as (select e.user_id subject, r.recipient, s.work_date::text date, s.id session,s.revision,
    'review-digest:'||e.id||':'||s.work_date||':'||floor(extract(epoch from ${instant}::timestamptz)/3600)::bigint as key
    from attendance_session s join employee e on e.id=s.employee_id join (${focusedReviewers}) r on r.employee_id=e.id
    left join attendance_digest_receipt seen on seen.reviewer_id=r.recipient and seen.session_id=s.id
    where s.ended_at is not null and s.review_state='pending' and (seen.revision is null or seen.revision<s.revision)
    and ${digestNeedsCheck}
    and (s.work_date<(${instant}::timestamptz at time zone s.timezone)::date or s.expected_end_at<=${instant}::timestamptz)
    ) select * from c where ${undelivered} order by date,subject,recipient,session limit ${limit}`)
  ).rows
}

export async function saveDigestReceipts(
  tx: AttendanceTransaction,
  rows: Array<DigestCandidate>,
) {
  if (!rows.length) return
  await tx
    .insert(attendanceDigestReceipt)
    .values(
      rows.map((row) => ({
        reviewerId: row.recipient,
        sessionId: row.session,
        revision: row.revision,
      })),
    )
    .onConflictDoUpdate({
      target: [
        attendanceDigestReceipt.reviewerId,
        attendanceDigestReceipt.sessionId,
      ],
      set: { revision: sql`excluded.revision` },
    })
}
