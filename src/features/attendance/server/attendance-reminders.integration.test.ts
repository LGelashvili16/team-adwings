// @vitest-environment node
import 'dotenv/config'
import { randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type * as Service from './attendance-reminders.service.server'
import type { db as Database } from '#/db'

vi.mock('@tanstack/react-start/server-only', () => ({}))
const enabled = process.env.RUN_NOTIFICATION_REMINDERS_DB_TESTS === '1'
const originalUrl = process.env.DATABASE_URL
const databaseName = `team_adwings_reminders_test_${randomBytes(8).toString('hex')}`
let admin: pg.Client | undefined
let connection: pg.Client | undefined
let database: typeof Database | undefined
let service: typeof Service
let created = false
function sql() {
  if (!connection) throw new Error('Isolated database is unavailable')
  return connection
}

describe.runIf(enabled)('durable reminders against PostgreSQL', () => {
  beforeAll(async () => {
    if (!originalUrl)
      throw new Error('Local PostgreSQL configuration is required')
    const target = new URL(originalUrl)
    if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))
      throw new Error('Tests require local PostgreSQL')
    admin = new pg.Client({
      connectionString: originalUrl,
      connectionTimeoutMillis: 3000,
    })
    await admin.connect()
    await admin.query(`CREATE DATABASE "${databaseName}"`)
    created = true
    target.pathname = `/${databaseName}`
    connection = new pg.Client({ connectionString: target.toString() })
    await connection.connect()
    for (const file of readdirSync('drizzle')
      .filter((value) => /^\d+.*\.sql$/.test(value))
      .sort()) {
      await sql().query(
        readFileSync(`drizzle/${file}`, 'utf8').replaceAll(
          '--> statement-breakpoint',
          '',
        ),
      )
    }
    // Migration defaults require the same PostgreSQL 18 UUIDv7 support as production.
    expect((await sql().query('select uuidv7() as id')).rows[0].id).toMatch(
      /^[0-9a-f-]{36}$/,
    )
    process.env.DATABASE_URL = target.toString()
    service = await import('./attendance-reminders.service.server')
    database = (await import('#/db')).db
    await sql().query(
      "insert into company_schedule(effective_from,timezone,late_grace_minutes,early_departure_grace_minutes,reminder_minutes_before) values ('2031-01-01','Asia/Tbilisi',0,0,0),('2031-01-02','Asia/Tbilisi',0,0,30)",
    )
    await sql().query(
      "insert into company_schedule_day select effective_from,d,'09:00','17:00' from company_schedule cross join generate_series(1,7) d",
    )
  }, 30000)
  afterAll(async () => {
    await database?.$client.end()
    await connection?.end()
    process.env.DATABASE_URL = originalUrl
    if (admin) {
      if (created)
        await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`)
      await admin.end()
    }
  })

  const run = (time: string) => service.runAttendanceReminders(new Date(time))
  const employees = async (ids: string[]) => {
    await sql().query(
      'insert into "user"(id,name,email) select id,id,id||\'@reminders.invalid\' from unnest($1::text[]) id',
      [ids],
    )
    await sql().query(
      'insert into employee(user_id,username,full_name) select id,id,id from unnest($1::text[]) id',
      [ids],
    )
  }
  it('uses effective company and custom hours, midnight leads, zero minutes, absences and bounded catch-up', async () => {
    await employees([
      'night',
      'morning',
      'absent',
      'offday',
      'punched',
      'busy',
      'traveler',
      'recalled',
      'early',
    ])
    await sql().query(
      "insert into employee_work_schedule(employee_id,assigned_by,days) select id,user_id,(select jsonb_agg(jsonb_build_object('weekday',d,'hours',case when user_id='night' then jsonb_build_object('start','00:10','end','02:00') end)) from generate_series(1,7) d) from employee where user_id in ('offday','night')",
    )
    await sql().query(
      "insert into leave_request(requester_id,kind,start_date,status,reviewer_id,reviewed_at) values('absent','sick_leave','2031-01-01','approved','morning',now())",
    )
    // An approved early leave is still a working day, so its employee is reminded to clock in.
    await sql().query(
      "insert into leave_request(requester_id,kind,start_date,end_date,leave_time,status,reviewer_id,reviewed_at) values('early','early_leave','2031-01-01','2031-01-01','15:00','approved','morning',now())",
    )
    // A trip day is paid automatically, so its member gets no clock-in reminder; a cancelled
    // trip no longer counts.
    await sql().query(
      "insert into business_trip(title,start_date,end_date,daily_allowance_minor,origin_label,origin_latitude,origin_longitude,status,cancel_reason,cancelled_at,created_by) values('ბათუმი','2031-01-01','2031-01-02',3000,'საწყობი',41.7,44.8,'active','',null,'morning'),('ქუთაისი','2031-01-01','2031-01-01',3000,'საწყობი',41.7,44.8,'cancelled','ამინდის გამო',now(),'morning')",
    )
    await sql().query(
      "insert into business_trip_member(trip_id,employee_id,start_date,end_date) select t.id,e.id,t.start_date,t.end_date from business_trip t join employee e on e.user_id=case t.status when 'active' then 'traveler' else 'recalled' end",
    )
    await sql().query(
      "insert into attendance_session(employee_id,request_id,work_date,timezone,schedule_effective_from,expected_start_at,expected_end_at,started_at,ended_at) select id,uuidv7(),case when user_id='busy' then date '2030-12-31' else date '2031-01-01' end,'Asia/Tbilisi','2031-01-01','2031-01-01 04:00Z','2031-01-01 04:00Z','2031-01-01 04:00Z',case when user_id='punched' then timestamptz '2031-01-01 04:30Z' end from employee where user_id in ('busy','punched')",
    )
    expect(await run('2031-01-01T04:59Z')).toBe(0)
    const runs = await Promise.all([
      run('2031-01-01T05:00Z'),
      run('2031-01-01T05:00Z'),
    ])
    expect(runs.reduce((a, b) => a + b, 0)).toBe(3)
    expect(await run('2031-01-01T05:01Z')).toBe(0)
    // Clock out the previous workday's session before its long-session notice, so this
    // tick covers only the night shift's midnight lead and leaves no pending revision
    // behind for the digest tests.
    await sql().query(
      'update attendance_session set ended_at=started_at where ended_at is null',
    )
    expect(await run('2031-01-01T19:40Z')).toBe(1)
    expect(
      (
        await sql().query(
          "select recipient_id,destination->>'workDate' as day from notification where event_key like 'checkin:%' order by recipient_id",
        )
      ).rows,
    ).toEqual([
      { recipient_id: 'early', day: '2031-01-01' },
      { recipient_id: 'morning', day: '2031-01-01' },
      { recipient_id: 'night', day: '2031-01-02' },
      { recipient_id: 'recalled', day: '2031-01-01' },
    ])
    expect(await run('2031-01-02T15:00Z')).toBe(0)
  })
  it('retains session schedule and work date, restricts reviewers, and delivers newly pending revisions without repeat backlog', async () => {
    await employees([
      'subject',
      'manager',
      'denied',
      'noaccess',
      'noread',
      'later',
      'operator',
      'malformed',
    ])
    // HR managers review attendance company-wide, so settle the closed sessions left
    // pending by the previous test. Digests below then concern only this subject.
    await sql().query(
      "update attendance_session set review_state='approved' where review_state='pending'",
    )
    await sql()
      .query(`update "user" set roles='hr_manager' where id in ('manager','denied','noaccess','noread','subject','malformed');
      update "user" set roles=E'\\t employee , hr_manager \\n',permission_overrides='null'::jsonb where id='manager';
      update "user" set permission_overrides='{"allow":[],"deny":["unknown"]}' where id='malformed';
      update "user" set permission_overrides='{"allow":[],"deny":["attendance.review.team"]}' where id='denied';
      update "user" set permission_overrides='{"allow":[],"deny":["manage.access"]}' where id='noaccess';
      update "user" set permission_overrides='{"allow":[],"deny":["attendance.read.team","attendance.read.all"]}' where id='noread';
      update company_schedule set checkout_reminder_minutes_before=60 where effective_from='2031-01-02';
      insert into attendance_session(employee_id,request_id,work_date,timezone,schedule_effective_from,expected_start_at,expected_end_at,started_at,max_open_hours)
      select id,uuidv7(),'2031-01-01','Asia/Tbilisi','2031-01-01','2031-01-01 15:00Z','2031-01-01 20:00Z','2031-01-01 15:00Z',8 from employee where user_id='subject'`)
    await run('2031-01-01T19:59Z')
    expect(
      (
        await sql().query(
          "select id from notification where event_key like 'checkout:%'",
        )
      ).rowCount,
    ).toBe(0)
    await run('2031-01-01T23:05Z')
    const alerts = await sql().query(
      "select recipient_id,destination->>'workDate' as day from notification where event_key like 'excessive:%' order by recipient_id",
    )
    expect(alerts.rows).toEqual([
      { recipient_id: 'manager', day: '2031-01-01' },
      { recipient_id: 'subject', day: '2031-01-01' },
    ])
    expect(
      (
        await sql().query(
          "select recipient_id from notification where event_key like 'checkout:%'",
        )
      ).rows,
    ).toEqual([{ recipient_id: 'subject' }])
    await sql().query(
      "update attendance_session set ended_at='2031-01-01 23:06Z',revision=1 where ended_at is null",
    )
    await sql().query(
      'alter table attendance_digest_receipt add constraint force_rollback check (revision<1)',
    )
    await expect(run('2031-01-01T23:07Z')).rejects.toThrow()
    expect(
      (
        await sql().query(
          "select id from notification where event_key like 'review-digest:%'",
        )
      ).rowCount,
    ).toBe(0)
    await sql().query(
      'alter table attendance_digest_receipt drop constraint force_rollback',
    )
    expect(await run('2031-01-01T23:08Z')).toBe(1)
    await sql().query(
      "update notification set seen_at=now() where event_key like 'review-digest:%';update attendance_session set revision=3 where revision=1",
    )
    expect(await run('2031-01-01T23:20Z')).toBe(0)
    await sql().query("update \"user\" set roles='hr_manager' where id='later'")
    expect(await run('2031-01-02T00:01Z')).toBe(2)
    expect(await run('2031-01-02T01:01Z')).toBe(0)
    expect(
      (
        await sql().query(
          "select recipient_id,live_toast from notification where event_key like 'review-digest:%' order by recipient_id",
        )
      ).rows,
    ).toEqual(
      ['later', 'manager', 'manager'].map((recipient_id) => ({
        recipient_id,
        live_toast: false,
      })),
    )
    await sql().query(
      "update employee set status='inactive' where user_id='subject';insert into attendance_session(employee_id,request_id,work_date,timezone,schedule_effective_from,expected_start_at,expected_end_at,started_at,max_open_hours) select id,uuidv7(),'2031-01-01','Asia/Tbilisi','2031-01-01','2031-01-01 23:07Z','2031-01-01 23:07Z','2031-01-01 23:07Z',8 from employee where user_id='subject'",
    )
    await run('2031-01-02T07:08Z')
    expect(
      (
        await sql().query(
          "select recipient_id,count(*)::int as n from notification where event_key like 'excessive:%' group by recipient_id order by recipient_id",
        )
      ).rows,
    ).toEqual([
      { recipient_id: 'later', n: 1 },
      { recipient_id: 'manager', n: 2 },
      { recipient_id: 'subject', n: 1 },
    ])
  })
  it('skips an invalid custom week as a whole while other reminders commit', async () => {
    const invalid = [
      'badweekday',
      'badtime',
      'badoffdate',
      'duplicate',
      'missing',
      'reverse',
    ]
    await employees([...invalid, 'aaa-valid', 'aaa-finish'])
    for (const name of invalid) {
      const days = Array.from({ length: 7 }, (_, i) => ({
        weekday: i + 1,
        hours: { start: '09:00', end: '17:00' },
      }))
      const malformed: unknown[] = [...days]
      // January 3 is Friday. An invalid Monday must also disqualify an otherwise valid Friday.
      const index = name === 'badoffdate' ? 0 : 4
      const replacements: Record<string, unknown> = {
        badweekday: { ...days[index], weekday: 'oops' },
        badtime: { ...days[index], hours: { start: '88:22', end: '20:00' } },
        badoffdate: { ...days[index], hours: { start: '09:00', end: '25:00' } },
        duplicate: { ...days[index], weekday: 1 },
        missing: { weekday: 5 },
        reverse: { weekday: 5, hours: { start: '13:00', end: '12:00' } },
      }
      malformed[index] = replacements[name]
      await sql().query(
        'insert into employee_work_schedule(employee_id,assigned_by,days) select id,user_id,$2::jsonb from employee where user_id=$1',
        [name, JSON.stringify(malformed)],
      )
    }
    await sql().query(
      "insert into attendance_session(employee_id,request_id,work_date,timezone,schedule_effective_from,expected_start_at,expected_end_at,started_at) select id,uuidv7(),'2031-01-03','Asia/Tbilisi','2031-01-01','2031-01-03 04:00Z','2031-01-03 05:00Z','2031-01-03 04:00Z' from employee where user_id='aaa-finish'",
    )
    await run('2031-01-03T05:00Z')
    expect(
      (
        await sql().query(
          "select recipient_id,split_part(event_key,':',1) kind from notification where recipient_id=any($1) order by recipient_id",
          [[...invalid, 'aaa-valid', 'aaa-finish']],
        )
      ).rows,
    ).toEqual([
      { recipient_id: 'aaa-finish', kind: 'checkout' },
      { recipient_id: 'aaa-valid', kind: 'checkin' },
    ])
  })
  it('drains a multi-page due population without letting earlier deliveries starve later employees', async () => {
    await employees(Array.from({ length: 139 }, (_, i) => 'batch' + i))
    await run('2031-01-06T05:00Z')
    const count = async () =>
      Number(
        (
          await sql().query(
            "select count(*) from notification where recipient_id like 'batch%'",
          )
        ).rows[0].count,
      )
    expect(await count()).toBeLessThanOrEqual(64)
    await run('2031-01-06T05:01Z')
    await run('2031-01-06T05:02Z')
    expect(await count()).toBe(139)
    expect(await run('2031-01-06T05:03Z')).toBe(0)
  })
  it('closes an evening cutoff once without review or block, even after an outage', async () => {
    await employees(['evening-subject', 'evening-reviewer'])
    await sql().query(`
      update "user" set roles='hr_manager' where id='evening-reviewer';
      insert into attendance_session(employee_id,request_id,work_date,timezone,schedule_effective_from,expected_start_at,expected_end_at,started_at,schedule_cutoff_at,cutoff_kind)
        select id,uuidv7(),'2031-01-12','Asia/Tbilisi','2031-01-01',
          '2031-01-12 05:00Z','2031-01-12 13:00Z','2031-01-12 05:00Z','2031-01-12 15:00Z','evening'
        from employee where user_id='evening-subject'
    `)
    const warnings = async () =>
      (
        await sql().query(
          "select body from notification where event_key like 'schedule-checkout-warning:%' and recipient_id='evening-subject'",
        )
      ).rows
    await run('2031-01-12T14:44:00Z')
    expect(await warnings()).toEqual([])
    await run('2031-01-12T14:45:00Z')
    expect((await warnings())[0]?.body).toContain('19:00-ზე')
    // An outage: the overdue session still closes at the cutoff, not later.
    await run('2031-01-12T16:10:00Z')
    await run('2031-01-12T16:11:00Z')
    const session = (
      await sql().query(
        `select s.ended_at,s.schedule_closed_at,s.auto_closed_at,s.original_ended_at,s.review_state,s.revision
        from attendance_session s join employee e on e.id=s.employee_id where e.user_id='evening-subject'`,
      )
    ).rows[0]
    expect(session.ended_at.toISOString()).toBe('2031-01-12T15:00:00.000Z')
    expect(session.schedule_closed_at.toISOString()).toBe(
      '2031-01-12T15:00:00.000Z',
    )
    expect(session.original_ended_at.toISOString()).toBe(
      '2031-01-12T15:00:00.000Z',
    )
    expect(session).toMatchObject({
      auto_closed_at: null,
      review_state: 'pending',
      revision: 1,
    })
    // Only the employee hears about an expected checkout, and nobody is blocked.
    expect(
      (
        await sql().query(
          "select recipient_id from notification where event_key like 'schedule-checkout:%' and recipient_id in ('evening-subject','evening-reviewer')",
        )
      ).rows,
    ).toEqual([{ recipient_id: 'evening-subject' }])
    expect(
      (
        await sql().query(
          "select count(*)::int as total from attendance_clock_block b join employee e on e.id=b.employee_id where e.user_id='evening-subject'",
        )
      ).rows[0].total,
    ).toBe(0)
  })
  it('closes a forgotten after-hours session at the morning cutoff for review, blocks clock-in once and alerts HR', async () => {
    await employees([
      'after-subject',
      'after-reviewer',
      'after-assigned',
      'after-on-time',
      'after-hr',
    ])
    await sql().query(`
      update "user" set roles='hr_manager' where id in ('after-reviewer','after-hr');
      update "user" set roles='hr_manager',permission_overrides='{"allow":[],"deny":["attendance.read.all"]}' where id='after-assigned';
      insert into attendance_reviewer(reviewer_id,employee_id)
        select 'after-assigned',id from employee where user_id='after-subject';
      insert into attendance_session(employee_id,request_id,work_date,timezone,schedule_effective_from,expected_start_at,expected_end_at,started_at,schedule_cutoff_at,cutoff_kind,ended_at)
        select id,uuidv7(),'2031-01-13','Asia/Tbilisi','2031-01-01',
          '2031-01-13 05:00Z','2031-01-13 13:00Z','2031-01-13 15:30Z','2031-01-14 06:00Z','after_hours',
          case when user_id='after-on-time' then timestamptz '2031-01-14 05:50Z' end
        from employee where user_id in ('after-subject','after-on-time','after-hr')
    `)
    await run('2031-01-14T05:45:00Z')
    expect(
      (
        await sql().query(
          "select body from notification where event_key like 'schedule-checkout-warning:%' and recipient_id='after-subject'",
        )
      ).rows[0]?.body,
    ).toContain('დაიბლოკება')
    // HR can unblock others, so their own warning never threatens a block.
    expect(
      (
        await sql().query(
          "select body from notification where event_key like 'schedule-checkout-warning:%' and recipient_id='after-hr'",
        )
      ).rows[0]?.body,
    ).toContain('გადასამოწმებლად მოინიშნება')
    await Promise.all([
      run('2031-01-14T06:30:00Z'),
      run('2031-01-14T06:30:00Z'),
    ])
    await run('2031-01-14T06:31:00Z')
    const session = (
      await sql().query(
        `select s.id,s.ended_at,s.auto_closed_at,s.schedule_closed_at,s.original_ended_at,s.review_state,s.revision
        from attendance_session s join employee e on e.id=s.employee_id where e.user_id='after-subject'`,
      )
    ).rows[0]
    expect(session.ended_at.toISOString()).toBe('2031-01-14T06:00:00.000Z')
    expect(session.auto_closed_at.toISOString()).toBe(
      '2031-01-14T06:00:00.000Z',
    )
    expect(session).toMatchObject({
      schedule_closed_at: null,
      original_ended_at: null,
      review_state: 'pending',
      revision: 1,
    })
    const blocks = (
      await sql().query(
        "select b.session_id,b.blocked_at,b.lifted_at,e.user_id from attendance_clock_block b join employee e on e.id=b.employee_id where e.user_id like 'after-%'",
      )
    ).rows
    expect(blocks).toEqual([
      {
        session_id: session.id,
        blocked_at: new Date('2031-01-14T06:00:00Z'),
        lifted_at: null,
        user_id: 'after-subject',
      },
    ])
    // The employee and company HR each hear about the block once. An old assignment adds nobody.
    expect(
      (
        await sql().query(
          "select recipient_id,destination->>'kind' as kind from notification where event_key like 'clock-block:%' and recipient_id like 'after-%' order by recipient_id",
        )
      ).rows,
    ).toEqual([
      // after-hr is company HR too, so it reviews after-subject's block.
      { recipient_id: 'after-hr', kind: 'attendance' },
      { recipient_id: 'after-reviewer', kind: 'attendance' },
      { recipient_id: 'after-subject', kind: 'attendance_clock' },
    ])
    // The HR account's session closed for review without a block (none above), and the other
    // company reviewer hears about it.
    expect(
      (
        await sql().query(
          "select s.auto_closed_at,s.review_state from attendance_session s join employee e on e.id=s.employee_id where e.user_id='after-hr'",
        )
      ).rows,
    ).toEqual([
      {
        auto_closed_at: new Date('2031-01-14T06:00:00Z'),
        review_state: 'pending',
      },
    ])
    expect(
      (
        await sql().query(
          "select recipient_id from notification where event_key like 'after-hours-checkout:%' and recipient_id like 'after-%' order by recipient_id",
        )
      ).rows,
    ).toEqual([
      { recipient_id: 'after-hr' },
      { recipient_id: 'after-reviewer' },
    ])
  })
  it('sends every reviewer alert to HR despite an old administrator assignment, with administrators and owners only as fallback', async () => {
    await employees(['old-subject', 'old-hr', 'old-admin', 'old-owner'])
    // Only this test's HR account may review, and earlier sessions must not add digests.
    await sql().query(`
      update "user" set roles='employee',permission_overrides='null'::jsonb where id not like 'old-%';
      update attendance_session set review_state='approved' where review_state='pending';
      update "user" set roles='hr_manager' where id='old-hr';
      update "user" set roles='admin' where id='old-admin';
      update "user" set roles='owner' where id='old-owner';
      insert into attendance_reviewer(reviewer_id,employee_id)
        select 'old-admin',id from employee where user_id='old-subject';
      insert into attendance_session(employee_id,request_id,work_date,timezone,schedule_effective_from,expected_start_at,expected_end_at,started_at,schedule_cutoff_at,cutoff_kind,max_open_hours)
        select id,uuidv7(),'2031-01-20','Asia/Tbilisi','2031-01-01',
          '2031-01-20 05:00Z','2031-01-20 13:00Z','2031-01-20 15:30Z','2031-01-21 06:00Z','after_hours',8
        from employee where user_id in ('old-subject','old-hr')
    `)
    await run('2031-01-20T23:31:00Z')
    await run('2031-01-21T06:01:00Z')
    const alerts = async (subject: string) =>
      (
        await sql().query(
          `select split_part(event_key,':',1) as kind,array_agg(recipient_id order by recipient_id) as recipients
          from notification where subject_user_id=$1 and recipient_id<>$1 group by 1 order by 1`,
          [subject],
        )
      ).rows
    expect(await alerts('old-subject')).toEqual([
      { kind: 'clock-block', recipients: ['old-hr'] },
      { kind: 'excessive', recipients: ['old-hr'] },
      { kind: 'review-digest', recipients: ['old-hr'] },
    ])
    // Nobody else in HR can review the HR manager's own session.
    const fallback = ['old-admin', 'old-owner']
    expect(await alerts('old-hr')).toEqual([
      { kind: 'after-hours-checkout', recipients: fallback },
      { kind: 'excessive', recipients: fallback },
      { kind: 'review-digest', recipients: fallback },
    ])
  })
})
