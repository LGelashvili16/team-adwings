// @vitest-environment node
import 'dotenv/config'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import pg from 'pg'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import type { Actor } from '#/lib/authorization/actor'
import type * as Service from './attendance.service.server'
import type * as Scheduling from '#/features/scheduling/server/scheduling.service.server'
import type * as Review from './attendance-review.service.server'
import type * as Timesheets from '#/features/timesheets/server/timesheets.service.server'
import type * as CompanyAttendance from './company-attendance.service.server'
import type { db as Database } from '#/db'

vi.mock('@tanstack/react-start/server-only', () => ({}))
const enabled = process.env.RUN_ATTENDANCE_DB_TESTS === '1'
const originalUrl = process.env.DATABASE_URL
const databaseName = `team_adwings_attendance_test_${randomBytes(8).toString('hex')}`
let admin: pg.Client | undefined
let connection: pg.Client | undefined
let database: typeof Database | undefined
let service: typeof Service
let scheduling: typeof Scheduling
let review: typeof Review
let timesheets: typeof Timesheets
let companyAttendance: typeof CompanyAttendance
let created = false
let employeeId: string
const actor: Actor = {
  id: 'attendance-a',
  name: 'ანა',
  email: null,
  emailVerified: false,
  roles: ['employee'],
}
const other: Actor = { ...actor, id: 'attendance-b' }
const request = (last: string | null = null) => ({
  requestId: randomUUID(),
  expectedLastSessionId: last,
})
function sql() {
  if (!connection) throw new Error('Isolated database is unavailable')
  return connection
}
function time(instant: string) {
  vi.setSystemTime(new Date(instant))
}

describe.runIf(enabled)('attendance workflow against PostgreSQL', () => {
  beforeAll(async () => {
    if (!originalUrl)
      throw new Error('Local PostgreSQL configuration is required')
    const target = new URL(originalUrl)
    if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))
      throw new Error('Attendance tests require local PostgreSQL')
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
      if (file === '0010_employee_username.sql') {
        await connection.query(
          `INSERT INTO "user" (id, name, email, username) VALUES ('migration-check', 'Migration fixture', 'migration@attendance.invalid', 'migration-check')`,
        )
        await connection.query(
          `INSERT INTO employee (code, user_id, full_name) VALUES ('migration-check', 'migration-check', 'Migration fixture')`,
        )
      }
      await connection.query(
        readFileSync(`drizzle/${file}`, 'utf8').replaceAll(
          '--> statement-breakpoint',
          '',
        ),
      )
      if (file === '0010_employee_username.sql') {
        expect(
          (
            await connection.query(
              `SELECT username FROM employee WHERE user_id = 'migration-check'`,
            )
          ).rows,
        ).toEqual([{ username: 'migration-check' }])
        await connection.query(
          `DELETE FROM employee WHERE user_id = 'migration-check'`,
        )
        await connection.query(
          `DELETE FROM "user" WHERE id = 'migration-check'`,
        )
      }
    }
    process.env.DATABASE_URL = target.toString()
    const implementation = await import('./attendance.service.server')
    const securityContext = (subjectActor: Actor | null) =>
      subjectActor
        ? {
            userId: subjectActor.id,
            tokenHash: subjectActor.id,
            sessionHash: subjectActor.id,
            ip: '127.0.0.1',
          }
        : undefined
    service = {
      ...implementation,
      checkIn: (subjectActor, input, context, proof) =>
        implementation.checkIn(
          subjectActor,
          input,
          context ?? securityContext(subjectActor),
          proof,
        ),
      checkOut: (subjectActor, input, context, proof) =>
        implementation.checkOut(
          subjectActor,
          input,
          context ?? securityContext(subjectActor),
          proof,
        ),
    }
    review = await import('./attendance-review.service.server')
    timesheets =
      await import('#/features/timesheets/server/timesheets.service.server')
    companyAttendance = await import('./company-attendance.service.server')
    scheduling =
      await import('#/features/scheduling/server/scheduling.service.server')
    database = (await import('#/db')).db
    await sql().query(
      `INSERT INTO "user" (id, name, email, roles) VALUES ('attendance-a', 'ანა', 'a@attendance.invalid', 'employee'), ('attendance-b', 'ბექა', 'b@attendance.invalid', 'employee'), ('review-manager', 'ხელმძღვანელი', 'manager@attendance.invalid', 'hr_manager'), ('review-admin', 'ადმინისტრატორი', 'admin@attendance.invalid', 'admin')`,
    )
    const employees = await sql().query(
      `INSERT INTO employee (username, user_id, full_name) VALUES ('attendance-a', 'attendance-a', 'ანა'), ('attendance-b', 'attendance-b', 'ბექა'), ('review-manager', 'review-manager', 'ხელმძღვანელი'), ('review-admin', 'review-admin', 'ადმინისტრატორი') RETURNING id, user_id`,
    )
    employeeId = employees.rows.find(
      (row: { user_id: string }) => row.user_id === actor.id,
    ).id
  }, 30_000)
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    time('2026-11-04T06:05:00Z')
    await sql().query(
      'DELETE FROM attendance_punch; DELETE FROM attendance_challenge; DELETE FROM attendance_security_audit; DELETE FROM attendance_device; DELETE FROM attendance_employee_network; DELETE FROM attendance_security_policy; DELETE FROM day_off_allowance_audit; DELETE FROM day_off_balance; DELETE FROM leave_audit; DELETE FROM leave_request; DELETE FROM employee_work_location; DELETE FROM employee_work_schedule; DELETE FROM attendance_audit; DELETE FROM attendance_reviewer; DELETE FROM attendance_setting; DELETE FROM attendance_clock_block; DELETE FROM attendance_night_lock; DELETE FROM attendance_session; DELETE FROM company_schedule_audit; DELETE FROM company_schedule_day; DELETE FROM company_schedule;',
    )
    await sql().query(
      `INSERT INTO attendance_security_policy (id, passkey_required) VALUES (1,false); INSERT INTO attendance_device (user_id, token_hash, name, state) SELECT id,id,'ტესტის ბრაუზერი','approved' FROM "user"; UPDATE "user" SET access_state = 'active'; UPDATE employee SET status = 'active';`,
    )
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":["attendance.read.all","attendance.correct.all"]}' WHERE id = 'review-manager'`,
    )
    await sql().query(
      `INSERT INTO company_schedule (effective_from, timezone, late_grace_minutes, early_departure_grace_minutes) VALUES ('2026-01-01', 'Asia/Tbilisi', 0, 0)`,
    )
    await sql().query(
      `INSERT INTO company_schedule_day SELECT '2026-01-01', day, CASE WHEN day = 7 THEN NULL ELSE time '10:00' END, CASE WHEN day = 7 THEN NULL ELSE time '19:00' END FROM generate_series(1,7) AS day`,
    )
  })
  it('reports remote only for the employee’s effective scheduled workday', async () => {
    expect((await service.getAttendanceOverview(actor)).remoteWorkday).toBe(
      false,
    )
    await sql().query(
      `INSERT INTO employee_work_location (employee_id, weekday, remote) VALUES ($1, 3, true)`,
      [employeeId],
    )
    expect((await service.getAttendanceOverview(actor)).remoteWorkday).toBe(
      true,
    )
    expect((await service.getAttendanceOverview(other)).remoteWorkday).toBe(
      false,
    )
    await sql().query(
      `INSERT INTO employee_work_location (employee_id, date, remote) VALUES ($1, '2026-11-04', false), ($1, '2026-11-05', true), ($1, '2026-11-08', true)`,
      [employeeId],
    )
    expect((await service.getAttendanceOverview(actor)).remoteWorkday).toBe(
      false,
    )
    time('2026-11-05T06:05:00Z')
    expect((await service.getAttendanceOverview(actor)).remoteWorkday).toBe(
      true,
    )
    time('2026-11-08T06:05:00Z')
    expect((await service.getAttendanceOverview(actor)).remoteWorkday).toBe(
      false,
    )
  })
  afterAll(async () => {
    vi.useRealTimers()
    await database?.$client.end()
    await connection?.end()
    process.env.DATABASE_URL = originalUrl
    if (admin) {
      if (created)
        await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`)
      await admin.end()
    }
  })

  it('requires an authenticated, linked, active employee on direct reads and writes', async () => {
    for (const denied of [null, { ...actor, id: 'missing-account' }]) {
      await expect(service.getAttendanceOverview(denied)).rejects.toThrow()
      await expect(service.checkIn(denied, request())).rejects.toThrow()
    }
    await sql().query(
      `UPDATE employee SET status = 'inactive' WHERE user_id = 'attendance-a'`,
    )
    await expect(service.checkIn(actor, request())).rejects.toThrow()
    await sql().query(
      `UPDATE employee SET status = 'active'; UPDATE "user" SET access_state = 'suspended' WHERE id = 'attendance-a'`,
    )
    await expect(service.checkIn(actor, request())).rejects.toThrow()
    await expect(service.getAttendanceOverview(actor)).rejects.toThrow()
  })
  it('shows ongoing sick leave, requires work confirmation, and stops showing it after closure', async () => {
    const leave = await import('#/features/leave/server/leave.service.server')
    time('2026-11-04T08:00:00Z')
    const opened = await leave.createLeave(actor, {
      kind: 'sick_leave',
      startDate: '2026-11-04',
      endDate: null,
      note: '',
    })
    await leave.reviewLeave(
      { ...actor, id: 'review-admin', roles: ['admin'] },
      {
        id: opened.id,
        revision: 0,
        action: 'approved',
        startDate: '2026-11-04',
        endDate: null,
        reason: '',
      },
    )
    expect((await service.getAttendanceOverview(actor)).approvedLeave).toEqual({
      kind: 'sick_leave',
      startDate: '2026-11-04',
      endDate: null,
    })
    await expect(service.checkIn(actor, request())).rejects.toThrow(
      'ბიულეტენის დროს',
    )
    time('2026-11-05T08:00:00Z')
    await leave.closeSickLeave(actor, {
      id: opened.id,
      revision: 1,
      endDate: '2026-11-04',
    })
    expect(
      (await service.getAttendanceOverview(actor)).approvedLeave,
    ).toBeNull()
  })
  it.each(['day_off', 'vacation'])(
    "shows only the employee's approved %s on inclusive company-local dates",
    async (kind) => {
      const leave = await import('#/features/leave/server/leave.service.server')
      const leaveRequest = await leave.createLeave(actor, {
        kind,
        startDate: '2026-11-04',
        endDate: kind === 'vacation' ? '2026-11-06' : '2026-11-04',
        note: 'პირადი კომენტარი',
      })
      expect(
        (await service.getAttendanceOverview(actor)).approvedLeave,
      ).toBeNull()
      await leave.reviewLeave(
        { ...actor, id: 'review-admin', roles: ['admin'] },
        {
          id: leaveRequest.id,
          revision: 0,
          action: 'approved',
          startDate: '2026-11-04',
          endDate: kind === 'vacation' ? '2026-11-06' : '2026-11-04',
          reason: '',
        },
      )
      time('2026-11-03T21:30:00Z')
      const first = await service.getAttendanceOverview(actor)
      expect(first.workday.date).toBe('2026-11-04')
      expect(first.approvedLeave).toEqual({
        kind,
        startDate: '2026-11-04',
        endDate: kind === 'vacation' ? '2026-11-06' : '2026-11-04',
      })
      expect(
        (await service.getAttendanceOverview(other)).approvedLeave,
      ).toBeNull()
      time(
        kind === 'vacation' ? '2026-11-06T19:59:00Z' : '2026-11-04T19:59:00Z',
      )
      expect(
        (await service.getAttendanceOverview(actor)).approvedLeave?.kind,
      ).toBe(kind)
      time(
        kind === 'vacation' ? '2026-11-06T20:00:00Z' : '2026-11-04T20:00:00Z',
      )
      expect(
        (await service.getAttendanceOverview(actor)).approvedLeave,
      ).toBeNull()
      time('2026-11-03T19:59:00Z')
      expect(
        (await service.getAttendanceOverview(actor)).approvedLeave,
      ).toBeNull()
    },
  )
  it.each(['rejected', 'cancelled'])(
    'does not display %s requests as approved vacation',
    async (status) => {
      const leave = await import('#/features/leave/server/leave.service.server')
      const leaveRequest = await leave.createLeave(actor, {
        kind: 'day_off',
        startDate: '2026-11-04',
        endDate: '2026-11-04',
        note: '',
      })
      if (status === 'cancelled')
        await leave.cancelLeave(actor, {
          id: leaveRequest.id,
          revision: 0,
        })
      else
        await leave.reviewLeave(
          { ...actor, id: 'review-admin', roles: ['admin'] },
          {
            id: leaveRequest.id,
            revision: 0,
            action: 'rejected',
            startDate: '2026-11-04',
            endDate: '2026-11-04',
            reason: '',
          },
        )
      expect(
        (await service.getAttendanceOverview(actor)).approvedLeave,
      ).toBeNull()
    },
  )
  it('returns an explicit unconfigured state and refuses unscheduled clock-in', async () => {
    await sql().query(
      'DELETE FROM company_schedule_day; DELETE FROM company_schedule;',
    )
    expect((await service.getAttendanceOverview(actor)).workday.kind).toBe(
      'unconfigured',
    )
    await expect(service.checkIn(actor, request())).rejects.toThrow()
    expect(
      (await sql().query('SELECT * FROM attendance_session')).rows,
    ).toHaveLength(0)
  })

  it('refuses clock-in on an active business trip day and allows it once the trip is cancelled', async () => {
    // Wednesday 4 November 2026 is a scheduled day; the trip covers it (decision 18).
    const trip = await sql().query<{ id: string }>(
      `INSERT INTO business_trip (title, start_date, end_date, daily_allowance_minor, origin_latitude, origin_longitude, created_by)
       VALUES ('ქუთაისის ობიექტი', '2026-11-03', '2026-11-05', 3000, 41.7151, 44.8271, 'review-manager') RETURNING id`,
    )
    const tripId = trip.rows[0].id
    try {
      await sql().query(
        `INSERT INTO business_trip_member (trip_id, employee_id, start_date, end_date) VALUES ($1, $2, '2026-11-03', '2026-11-05')`,
        [tripId, employeeId],
      )
      expect(
        (await service.getAttendanceOverview(actor)).businessTrip,
      ).toMatchObject({ title: 'ქუთაისის ობიექტი' })
      // The directory lists the trip day under "on a trip", never as a missing day.
      const administrator: Actor = {
        ...actor,
        id: 'review-admin',
        roles: ['admin'],
      }
      const listedUnder = async (
        attendance: 'business-trip' | 'not-recorded',
      ) =>
        (
          await companyAttendance.listCompanyAttendanceUsers(administrator, {
            attendance,
          })
        ).items.some((item) => item.userId === actor.id)
      expect(await listedUnder('business-trip')).toBe(true)
      expect(await listedUnder('not-recorded')).toBe(false)
      await expect(service.checkIn(actor, request())).rejects.toThrow(
        'დღეს მივლინებაში ხართ: სამუშაო საათები ავტომატურად ჩაითვლება.',
      )
      expect(
        (await sql().query('SELECT 1 FROM attendance_session')).rowCount,
      ).toBe(0)

      // A cancelled trip pays nothing, so the day is an ordinary working day again.
      await sql().query(
        `UPDATE business_trip SET status = 'cancelled', cancel_reason = 'ობიექტი გადაიდო', cancelled_at = now() WHERE id = $1`,
        [tripId],
      )
      expect((await service.getAttendanceOverview(actor)).businessTrip).toBe(
        null,
      )
      expect(await listedUnder('business-trip')).toBe(false)
      expect(await listedUnder('not-recorded')).toBe(true)
      await service.checkIn(actor, request())
      expect(
        (await sql().query('SELECT 1 FROM attendance_session')).rowCount,
      ).toBe(1)
    } finally {
      await sql().query('DELETE FROM business_trip_member WHERE trip_id = $1', [
        tripId,
      ])
      await sql().query('DELETE FROM business_trip WHERE id = $1', [tripId])
    }
  })

  it('uses an assigned office week while another employee inherits Saturday work', async () => {
    const days = Array.from({ length: 7 }, (_, index) => ({
      weekday: index + 1,
      hours: index < 5 ? { start: '09:00', end: '18:00' } : null,
    }))
    await sql().query(
      'INSERT INTO employee_work_schedule (employee_id, days, assigned_by) VALUES ($1, $2::jsonb, $3)',
      [employeeId, JSON.stringify(days), 'review-admin'],
    )
    time('2026-11-07T08:00:00Z')
    expect((await service.getAttendanceOverview(actor)).workday.kind).toBe(
      'day_off',
    )
    await expect(service.checkIn(actor, request())).rejects.toThrow()
    expect((await service.getAttendanceOverview(other)).workday.start).toBe(
      '10:00',
    )
    await service.checkIn(other, request())
    time('2026-11-09T05:00:00Z')
    const office = await service.getAttendanceOverview(actor)
    expect(office.workday).toMatchObject({
      kind: 'scheduled',
      start: '09:00',
      end: '18:00',
      startsAt: '2026-11-09T05:00:00.000Z',
    })
    await service.checkIn(actor, request())
    await sql().query(
      'UPDATE employee_work_schedule SET days = $1::jsonb WHERE employee_id = $2',
      [
        JSON.stringify(
          days.map((day) => ({
            ...day,
            hours: day.hours ? { start: '11:00', end: '20:00' } : null,
          })),
        ),
        employeeId,
      ],
    )
    expect(
      (await service.getAttendanceOverview(actor)).openSession?.expectedStartAt,
    ).toBe('2026-11-09T05:00:00.000Z')
  })
  it('requires date-bound confirmation for nonworking days and records all time outside schedule', async () => {
    time('2026-11-08T06:05:00Z')
    expect((await service.getAttendanceOverview(actor)).workday.kind).toBe(
      'day_off',
    )
    await expect(service.checkIn(actor, request())).rejects.toThrow()
    await expect(
      service.checkIn(actor, {
        ...request(),
        confirmedNonWorkingDate: '2026-11-07',
      }),
    ).rejects.toThrow('დაადასტურეთ')
    const input = { ...request(), confirmedNonWorkingDate: '2026-11-08' }
    const entry = await service.checkIn(actor, input)
    expect((await service.checkIn(actor, input)).id).toBe(entry.id)
    const open = (await service.getAttendanceOverview(actor)).openSession!
    expect(open.expectedStartAt).toEqual(open.expectedEndAt)
    time('2026-11-08T07:05:00Z')
    await service.checkOut(actor, { sessionId: entry.id, confirmEarly: false })
    const day = (await service.getAttendanceOverview(actor)).today
    expect(day).toMatchObject({
      seconds: 3600,
      outsideSeconds: 3600,
      lateSeconds: 0,
      earlySeconds: 0,
      earlyStartSeconds: 0,
      approvedOutsideSeconds: 0,
    })
    time('2026-11-08T08:05:00Z')
    await service.checkIn(actor, {
      ...request(entry.id),
      confirmedNonWorkingDate: '2026-11-08',
    })
    time('2026-11-08T09:05:00Z')
    expect((await service.getAttendanceOverview(actor)).today).toMatchObject({
      seconds: 7200,
      outsideSeconds: 7200,
      lateSeconds: 0,
      earlySeconds: 0,
      earlyStartSeconds: 0,
    })
  })
  it.each(['day_off', 'vacation'])(
    'requires current-date confirmation for work during approved %s',
    async (kind) => {
      const leave = await import('#/features/leave/server/leave.service.server')
      const leaveRequest = await leave.createLeave(actor, {
        kind,
        startDate: '2026-11-04',
        endDate: '2026-11-04',
        note: '',
      })
      await leave.reviewLeave(
        { ...actor, id: 'review-admin', roles: ['admin'] },
        {
          id: leaveRequest.id,
          revision: 0,
          action: 'approved',
          startDate: '2026-11-04',
          endDate: '2026-11-04',
          reason: '',
        },
      )
      await expect(service.checkIn(actor, request())).rejects.toThrow(
        'დაადასტურეთ',
      )
      await expect(
        service.checkIn(actor, {
          ...request(),
          confirmedNonWorkingDate: '2026-11-03',
        }),
      ).rejects.toThrow('დაადასტურეთ')
      const confirmed = { ...request(), confirmedNonWorkingDate: '2026-11-04' }
      const entry = await service.checkIn(actor, confirmed)
      expect((await service.checkIn(actor, confirmed)).id).toBe(entry.id)
      expect(
        (await service.getAttendanceOverview(actor)).openSession,
      ).toMatchObject({
        expectedStartAt: '2026-11-04T06:00:00.000Z',
        expectedEndAt: '2026-11-04T15:00:00.000Z',
      })
    },
  )
  it('uses server timestamps and UUIDv7, and recovers persisted time on a fresh read', async () => {
    const result = await service.checkIn(actor, {
      ...request(),
      startedAt: '2000-01-01T00:00:00Z',
      employeeId: 'untrusted',
    })
    expect(result.id.split('-')[2].startsWith('7')).toBe(true)
    time('2026-11-04T07:05:00Z')
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.openSession?.startedAt).toBe('2026-11-04T06:05:00.000Z')
    expect(overview.workday.startsAt).toBe('2026-11-04T06:00:00.000Z')
    expect(overview.today?.seconds).toBe(3600)
    expect(overview.today?.lateSeconds).toBe(0)
    expect(overview.week.days).toBe(1)
    expect(overview.week.daily).toEqual([{ date: '2026-11-04', seconds: 3600 }])
    const types = await sql().query(
      `SELECT data_type FROM information_schema.columns WHERE table_name = 'attendance_session' AND column_name IN ('started_at', 'ended_at', 'expected_start_at', 'expected_end_at')`,
    )
    expect(
      types.rows.every((row) => row.data_type === 'timestamp with time zone'),
    ).toBe(true)
  })
  it.each([
    ['2026-11-04T05:55:00Z', 0, 0, 0],
    ['2026-11-04T05:54:59Z', 301, 0, 301],
    ['2026-11-04T06:15:00Z', 0, 0, 0],
    ['2026-11-04T06:15:01Z', 0, 901, 0],
  ])(
    'applies the start grace thresholds to the day summary for a check-in at %s',
    async (checkIn, earlyStartSeconds, lateSeconds, outsideSeconds) => {
      time(checkIn)
      const session = await service.checkIn(actor, request())
      time('2026-11-04T15:00:00Z')
      await service.checkOut(actor, {
        sessionId: session.id,
        confirmEarly: false,
      })
      expect((await service.getAttendanceOverview(actor)).today).toMatchObject({
        earlyStartSeconds,
        lateSeconds,
        outsideSeconds,
      })
    },
  )
  it('copies the configured grace at check-in so later changes keep past labels', async () => {
    await sql().query(
      'insert into attendance_setting (id, late_start_grace_minutes, early_start_grace_minutes) values (1, 2, 5)',
    )
    time('2026-11-04T06:03:00Z')
    const session = await service.checkIn(actor, request())
    await sql().query(
      'update attendance_setting set late_start_grace_minutes = 30 where id = 1',
    )
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, {
      sessionId: session.id,
      confirmEarly: false,
    })
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.today?.lateSeconds).toBe(180)
  })
  it('accepts an idempotent check-in retry only once', async () => {
    const input = request()
    const first = await service.checkIn(actor, input)
    const second = await service.checkIn(actor, input)
    expect(second.id).toBe(first.id)
    expect(
      (await sql().query('SELECT * FROM attendance_session')).rows,
    ).toHaveLength(1)
  })
  it('serializes competing check-ins and also enforces one open interval at the database', async () => {
    const results = await Promise.allSettled([
      service.checkIn(actor, request()),
      service.checkIn(actor, request()),
    ])
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1)
    // The second waits for the first and is refused by the workflow, never as a deadlock victim.
    expect(
      results.flatMap((result) =>
        result.status === 'rejected' ? [String(result.reason)] : [],
      ),
    ).toEqual([expect.stringContaining('დასწრების მდგომარეობა შეიცვალა')])
    await expect(
      sql().query(
        `INSERT INTO attendance_session (employee_id, request_id, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at) SELECT employee_id, $1, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at FROM attendance_session LIMIT 1`,
        [randomUUID()],
      ),
    ).rejects.toMatchObject({ code: '23505' })
  })
  it('blocks out-of-scope check-out and scopes all history and counts to the actor', async () => {
    const record = await service.checkIn(actor, request())
    await expect(
      service.checkOut(other, { sessionId: record.id, confirmEarly: true }),
    ).rejects.toThrow()
    const overview = await service.getAttendanceOverview(other)
    expect(overview.recent).toEqual([])
    expect(overview.week.seconds).toBe(0)
    expect(overview.openSession).toBeNull()
  })
  it('requires early-out confirmation, then preserves exact early and late differences', async () => {
    const record = await service.checkIn(actor, request())
    time('2026-11-04T09:00:00Z')
    await expect(
      service.checkOut(actor, { sessionId: record.id, confirmEarly: false }),
    ).rejects.toThrow()
    expect(
      (await service.getAttendanceOverview(actor)).openSession,
    ).not.toBeNull()
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: true })
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.today?.seconds).toBe(10500)
    expect(overview.today?.earlySeconds).toBe(21600)
    expect(overview.today?.lateSeconds).toBe(0)
    expect(overview.openSession).toBeNull()
  })
  it('prevents a duplicate checkout and stale check-in after the original interval closes', async () => {
    const record = await service.checkIn(actor, request())
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    await expect(
      service.checkOut(actor, { sessionId: record.id, confirmEarly: false }),
    ).rejects.toThrow()
    await expect(service.checkIn(actor, request())).rejects.toThrow()
  })
  it('sums multiple intervals without counting the gap or treating re-entry as first-arrival lateness', async () => {
    const first = await service.checkIn(actor, request())
    time('2026-11-04T09:00:00Z')
    await service.checkOut(actor, { sessionId: first.id, confirmEarly: true })
    time('2026-11-04T10:00:00Z')
    const next = await service.checkIn(actor, request(first.id))
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: next.id, confirmEarly: false })
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.today?.seconds).toBe(28500)
    expect(overview.today?.lateSeconds).toBe(0)
    expect(overview.today?.earlySeconds).toBe(0)
    expect(overview.recent).toHaveLength(1)
  })
  it('keeps an unresolved previous-day session open and refuses a second check-in', async () => {
    await service.checkIn(actor, request())
    time('2026-11-05T07:00:00Z')
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.today).toBeNull()
    expect(overview.openSession?.workDate).toBe('2026-11-04')
    expect(overview.recent[0].incomplete).toBe(true)
    await expect(
      service.checkIn(actor, request(overview.lastSessionId)),
    ).rejects.toThrow()
  })
  it('preserves expected instants even if schedule storage changes', async () => {
    await service.checkIn(actor, request())
    await sql().query(
      `UPDATE company_schedule_day SET end_time = '20:00' WHERE start_time is not null`,
    )
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.openSession?.expectedEndAt).toBe('2026-11-04T15:00:00.000Z')
    expect(overview.workday.end).toBe('20:00')
  })
  it('rejects nonexistent DST wall-clock hours and resolves repeated hours to standard time', async () => {
    await sql().query(
      `UPDATE company_schedule SET timezone = 'America/New_York'; UPDATE company_schedule_day SET start_time = '02:30', end_time = '09:00' WHERE weekday = 7`,
    )
    expect(
      (await scheduling.getCompanyWorkday(new Date('2026-03-08T12:00:00Z')))
        .kind,
    ).toBe('unconfigured')
    await sql().query(
      `UPDATE company_schedule_day SET start_time = '01:30' WHERE weekday = 7`,
    )
    expect(
      (await scheduling.getCompanyWorkday(new Date('2026-11-01T12:00:00Z')))
        .startsAt,
    ).toBe('2026-11-01T06:30:00.000Z')
  })
  it('validates mutation inputs before writes and retains attendance on employee deletion', async () => {
    await expect(
      service.checkIn(actor, { requestId: 'invalid' }),
    ).rejects.toThrow()
    await service.checkIn(actor, request())
    await expect(
      sql().query('DELETE FROM employee WHERE id = $1', [employeeId]),
    ).rejects.toMatchObject({ code: '23001' })
  })
  it('allows only one of two concurrent check-outs to change the session', async () => {
    const record = await service.checkIn(actor, request())
    time('2026-11-04T15:00:00Z')
    const input = { sessionId: record.id, confirmEarly: false }
    const results = await Promise.allSettled([
      service.checkOut(actor, input),
      service.checkOut(actor, input),
    ])
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1)
    expect((await service.getAttendanceOverview(actor)).openSession).toBeNull()
  })
  it('rejects a new interval if the server clock moved behind the last checkout', async () => {
    const record = await service.checkIn(actor, request())
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    time('2026-11-04T14:00:00Z')
    await expect(service.checkIn(actor, request(record.id))).rejects.toThrow()
  })
  it('waits for a concurrent schedule write before resolving company-local date and hours', async () => {
    time('2026-11-04T22:30:00Z')
    await sql().query('BEGIN')
    await sql().query('SELECT pg_advisory_xact_lock(812734, 1)')
    const reading = service.getAttendanceOverview(actor)
    let committed = false
    try {
      let waiting = false
      for (let attempt = 0; attempt < 100 && !waiting; attempt++) {
        const locks = await sql().query(
          `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND classid = 812734 AND objid = 1 AND mode = 'ShareLock' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
        )
        waiting = locks.rows.length > 0
        if (!waiting) await new Promise((resolve) => setTimeout(resolve, 10))
      }
      expect(waiting).toBe(true)
      await sql().query(`UPDATE company_schedule SET timezone = 'UTC'`)
      await sql().query('COMMIT')
      committed = true
      const overview = await reading
      expect(overview.workday.timezone).toBe('UTC')
      expect(overview.workday.date).toBe('2026-11-04')
      expect(overview.workday.startsAt).toBe('2026-11-04T10:00:00.000Z')
    } finally {
      if (!committed) await sql().query('ROLLBACK')
      await reading.catch(() => undefined)
    }
  })

  const manager: Actor = {
    ...actor,
    id: 'review-manager',
    roles: ['hr_manager'],
  }
  it('unifies employee attendance and hours without widening assignment scope or review rights', async () => {
    await service.checkIn(actor, request())
    await service.checkIn(other, request())
    await service.checkIn(manager, request())
    await assign()
    const directory = await companyAttendance.listCompanyAttendanceUsers(
      manager,
      {},
    )
    expect(directory.scope).toBe('assigned')
    expect(directory.total).toBe(1)
    expect(directory.items.map((item) => item.userId)).toEqual([actor.id])
    expect(
      (
        await companyAttendance.listCompanyAttendanceUsers(manager, {
          q: other.id,
        })
      ).total,
    ).toBe(0)
    const detail = await companyAttendance.readCompanyAttendanceUser(manager, {
      userId: actor.id,
    })
    expect(detail).toMatchObject({
      canReadAttendance: true,
      canReadTimesheets: true,
    })
    expect(detail?.sessions[0].canReview).toBe(true)
    expect(
      await companyAttendance.readCompanyAttendanceUser(manager, {
        userId: other.id,
      }),
    ).toBeNull()
    expect(
      await companyAttendance.readCompanyAttendanceUser(manager, {
        userId: manager.id,
      }),
    ).toBeNull()
    expect(
      (
        await timesheets.readTimesheets(
          manager,
          { month: '2026-11' },
          'company',
        )
      ).rows.map((row) => row.userId),
    ).toEqual([actor.id])
    expect(
      (
        await timesheets.readTimesheets(
          manager,
          { month: '2026-11', userId: other.id },
          'company',
        )
      ).total,
    ).toBe(0)
    expect(
      (
        await companyAttendance.readCompanyAttendanceUser(administrator, {
          userId: actor.id,
        })
      )?.sessions[0].canReview,
    ).toBe(true)
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":["attendance.read.all","attendance.correct.all","attendance.read.team"]}'::jsonb WHERE id = 'review-manager'`,
    )
    const hoursOnly = await companyAttendance.readCompanyAttendanceUser(
      manager,
      { userId: actor.id },
    )
    expect(hoursOnly).toMatchObject({
      canReadAttendance: false,
      canReadTimesheets: true,
      sessions: [],
    })
    expect(
      (
        await timesheets.readTimesheets(
          manager,
          { month: '2026-11', userId: actor.id },
          'company',
        )
      ).total,
    ).toBe(1)
    await sql().query(
      `DELETE FROM attendance_reviewer WHERE reviewer_id = 'review-manager'`,
    )
    expect(
      (await companyAttendance.listCompanyAttendanceUsers(manager, {})).total,
    ).toBe(0)
    expect(
      await companyAttendance.readCompanyAttendanceUser(manager, {
        userId: actor.id,
      }),
    ).toBeNull()
    expect(
      (
        await timesheets.readTimesheets(
          manager,
          { month: '2026-11' },
          'company',
        )
      ).total,
    ).toBe(0)
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":["attendance.read.all","attendance.correct.all"]}'::jsonb WHERE id = 'review-manager'`,
    )
  })
  it('reads complete monthly timesheets and preserves work-date ownership across midnight', async () => {
    time('2026-11-04T06:00:00Z')
    const first = await service.checkIn(actor, request())
    time('2026-11-04T10:00:00Z')
    await service.checkOut(actor, { sessionId: first.id, confirmEarly: true })
    time('2026-11-04T11:00:00Z')
    const second = await service.checkIn(actor, request(first.id))
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: second.id, confirmEarly: true })
    time('2026-11-05T18:00:00Z')
    const overnight = await service.checkIn(actor, request(second.id))
    time('2026-11-06T01:00:00Z')
    const open = await timesheets.readTimesheets(
      actor,
      { month: '2026-11' },
      'self',
    )
    expect(open.totals.seconds).toBe(15 * 3600)
    expect(open.totals.days).toBe(2)
    expect(open.totals.open).toBe(1)
    expect(
      open.rows.find((row) => row.date === '2026-11-05')?.lastOut,
    ).toBeNull()
    await service.checkOut(actor, {
      sessionId: overnight.id,
      confirmEarly: true,
    })
    const closed = await timesheets.readTimesheets(
      actor,
      { month: '2026-11' },
      'self',
    )
    expect(closed.totals.seconds).toBe(15 * 3600)
    expect(closed.totals.pending).toBe(3)
    expect(closed.rows).toHaveLength(2)
    expect(closed.rows[0].seconds).toBe(8 * 3600)
    expect(closed.rows[1].date).toBe('2026-11-05')
    expect(closed.rows[1].lastOut).toBe('2026-11-06T01:00:00.000Z')
    expect(
      (await timesheets.readTimesheets(actor, { month: '2026-12' }, 'self'))
        .totals.seconds,
    ).toBe(0)
  })

  it('protects timesheet reads, filters and totals by the current actor and explicit reviewer scope', async () => {
    await expect(
      timesheets.readTimesheets(null, { month: '2026-11' }, 'self'),
    ).rejects.toThrow()
    await expect(
      timesheets.readTimesheets(actor, { month: '2026-13' }, 'self'),
    ).rejects.toThrow()
    await expect(
      timesheets.readTimesheets(
        actor,
        { userId: other.id, month: '2026-11' },
        'self',
      ),
    ).rejects.toThrow()
    const entry = await service.checkIn(actor, request())
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: entry.id, confirmEarly: true })
    expect(
      (await timesheets.readTimesheets(manager, { month: '2026-11' }, 'team'))
        .rows,
    ).toHaveLength(0)
    await assign()
    const scoped = await timesheets.readTimesheets(
      manager,
      { month: '2026-11', userId: actor.id },
      'team',
    )
    expect(scoped.rows).toHaveLength(1)
    expect(scoped.rows[0].userId).toBe(actor.id)
    expect(
      (
        await review.listAttendanceForReview(manager, {
          page: 0,
          userId: other.id,
        })
      ).items,
    ).toHaveLength(0)
    expect(
      (
        await review.listAttendanceForReview(manager, {
          page: 0,
          userId: actor.id,
        })
      ).items,
    ).toHaveLength(1)
    expect(
      (
        await timesheets.readTimesheets(
          manager,
          { month: '2026-11', userId: other.id },
          'team',
        )
      ).totals.seconds,
    ).toBe(0)
    expect(
      (
        await timesheets.readTimesheets(
          administrator,
          { month: '2026-11' },
          'team',
        )
      ).rows,
    ).toEqual([])
    await sql().query(
      `UPDATE "user" SET roles = 'employee' WHERE id = 'review-manager'`,
    )
    await expect(
      timesheets.readTimesheets(manager, { month: '2026-11' }, 'team'),
    ).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET roles = 'hr_manager' WHERE id = 'review-manager'`,
    )
    await sql().query(
      `UPDATE "user" SET access_state = 'suspended' WHERE id = 'attendance-a'`,
    )
    await expect(
      timesheets.readTimesheets(actor, { month: '2026-11' }, 'self'),
    ).rejects.toThrow()
  })
  it('keeps monthly totals complete across paginated timesheet days and scoped employee filters', async () => {
    await sql().query(
      `INSERT INTO attendance_reviewer (reviewer_id, employee_id) SELECT 'review-manager', id FROM employee WHERE user_id IN ('attendance-a', 'attendance-b')`,
    )
    await sql()
      .query(`INSERT INTO attendance_session (employee_id, request_id, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at, ended_at)
      SELECT e.id, uuidv7(), date '2026-11-01' + d, 'Asia/Tbilisi', date '2026-01-01',
        timestamptz '2026-11-01 06:00:00+00' + d * interval '1 day', timestamptz '2026-11-01 07:00:00+00' + d * interval '1 day',
        timestamptz '2026-11-01 06:00:00+00' + d * interval '1 day', timestamptz '2026-11-01 07:00:00+00' + d * interval '1 day'
      FROM employee e CROSS JOIN generate_series(0, 25) AS d WHERE e.user_id IN ('attendance-a', 'attendance-b')`)
    const first = await timesheets.readTimesheets(
      manager,
      { month: '2026-11', page: 0 },
      'team',
    )
    const second = await timesheets.readTimesheets(
      manager,
      { month: '2026-11', page: 1 },
      'team',
    )
    expect(first.rows).toHaveLength(50)
    expect(first.hasMore).toBe(true)
    expect(first.total).toBe(52)
    expect(first.pageSize).toBe(50)
    expect(second.rows).toHaveLength(2)
    expect(second.hasMore).toBe(false)
    expect(first.totals.seconds).toBe(52 * 3600)
    expect(second.totals.seconds).toBe(52 * 3600)
    const filtered = await timesheets.readTimesheets(
      manager,
      {
        month: '2026-11',
        q: actor.name,
        sort: 'date-desc',
        status: 'pending',
      },
      'team',
    )
    expect(filtered.total).toBe(26)
    expect(filtered.rows[0].date).toBe('2026-11-26')
    expect(filtered.rows.every((row) => row.userId === actor.id)).toBe(true)
    expect(filtered.totals.seconds).toBe(26 * 3600)
    expect(
      (
        await timesheets.readTimesheets(
          manager,
          { month: '2026-11', userId: other.id },
          'team',
        )
      ).totals.seconds,
    ).toBe(26 * 3600)
    await sql().query(
      `DELETE FROM attendance_reviewer WHERE reviewer_id = 'review-manager'`,
    )
    expect(
      (await timesheets.readTimesheets(manager, { month: '2026-11' }, 'team'))
        .totals.seconds,
    ).toBe(0)
  })

  it('filters complete timesheet days and keeps their hours and totals together', async () => {
    await sql()
      .query(`INSERT INTO attendance_session (employee_id, request_id, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at, ended_at, review_state)
      SELECT e.id, uuidv7(), date '2026-11-04' + v.day, 'Asia/Tbilisi', date '2026-01-01',
        timestamptz '2026-11-04 06:00:00+00' + v.day * interval '1 day', timestamptz '2026-11-04 15:00:00+00' + v.day * interval '1 day',
        timestamptz '2026-11-04 06:00:00+00' + v.day * interval '1 day' + v.hour * interval '1 hour',
        timestamptz '2026-11-04 06:00:00+00' + v.day * interval '1 day' + (v.hour + v.duration) * interval '1 hour', v.state
      FROM employee e CROSS JOIN (VALUES (0, 0, 1, 'pending'), (0, 2, 1, 'approved'), (1, 0, 3, 'approved'), (2, 0, 4, 'rejected')) AS v(day, hour, duration, state)
      WHERE e.user_id = 'attendance-a'`)
    const pending = await timesheets.readTimesheets(
      administrator,
      { month: '2026-11', status: 'pending' },
      'company',
    )
    expect(pending.total).toBe(1)
    expect(pending.rows[0].seconds).toBe(7200)
    expect(pending.totals.seconds).toBe(7200)
    const approved = await timesheets.readTimesheets(
      administrator,
      { month: '2026-11', status: 'approved' },
      'company',
    )
    expect(approved.total).toBe(1)
    expect(approved.totals.seconds).toBe(10800)
    const rejected = await timesheets.readTimesheets(
      administrator,
      { month: '2026-11', status: 'rejected' },
      'company',
    )
    expect(rejected.total).toBe(1)
    expect(rejected.totals.seconds).toBe(14400)
    const sorted = await timesheets.readTimesheets(
      administrator,
      { month: '2026-11', sort: 'seconds-desc' },
      'company',
    )
    expect(sorted.rows.map((row) => row.seconds)).toEqual([14400, 10800, 7200])
    const noMatch = await timesheets.readTimesheets(
      administrator,
      { month: '2026-11', q: '%' },
      'company',
    )
    expect(noMatch.total).toBe(0)
    expect(noMatch.totals.seconds).toBe(0)
  })

  it('defaults the timesheet month using company timezone rather than browser or host time', async () => {
    time('2026-11-01T02:00:00Z')
    await sql().query(
      `UPDATE company_schedule SET timezone = 'Pacific/Honolulu'`,
    )
    expect((await timesheets.readTimesheets(actor, {}, 'self')).month).toBe(
      '2026-10',
    )
  })

  it('allows HR company-wide reads and rule configuration without granting unassigned review or retaining revoked access', async () => {
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":[]}' WHERE id = 'review-manager'`,
    )
    const hr: Actor = { ...manager, roles: ['hr_manager'] }
    try {
      const entry = await service.checkIn(actor, request())
      expect(
        (await companyAttendance.listCompanyAttendanceUsers(hr, {})).total,
      ).toBeGreaterThan(0)
      expect(
        (
          await companyAttendance.readCompanyAttendanceUser(hr, {
            userId: actor.id,
          })
        )?.sessions,
      ).toHaveLength(1)
      expect(
        (await timesheets.readTimesheets(hr, { month: '2026-11' }, 'company'))
          .rows,
      ).toHaveLength(1)
      const company = await review.listAttendanceForReview(
        hr,
        { page: 0 },
        'company',
      )
      expect(company.items[0]).toMatchObject({ id: entry.id, canReview: true })
      await expect(
        review.reviewAttendance(hr, {
          sessionId: entry.id,
          revision: 0,
          decision: 'approve',
          approveOutside: false,
          reason: 'გუნდის ფარგლების შემოწმება',
        }),
      ).rejects.toThrow()
      const schedule = (await scheduling.readScheduleSettings(hr)).current
      if (!schedule) throw new Error('The test requires a configured schedule.')
      expect(
        await scheduling.saveScheduleVersion(hr, {
          ...schedule,
          effectiveFrom: '2026-11-05',
        }),
      ).toEqual({ effectiveFrom: '2026-11-05' })
      await review.saveAttendanceAutoCheckout(hr, {
        eveningCheckoutTime: '20:00',
        morningCheckoutTime: '09:30',
        checkoutAllowanceMinutes: 45,
        restPeriodEndTime: '21:00',
        revision: 0,
      })
      expect(
        (await review.readAttendanceConfiguration(hr)).setting,
      ).toMatchObject({
        eveningCheckoutTime: '20:00',
        morningCheckoutTime: '09:30',
        restPeriodEndTime: '21:00',
      })
      const limitAudit = await sql().query(
        "select actor_id, reason, before, after from attendance_audit where target_id='attendance-setting' and action='attendance.limit_changed' order by created_at desc limit 1",
      )
      expect(limitAudit.rows[0]).toMatchObject({
        actor_id: hr.id,
        reason: 'სამუშაოს ავტომატური დასრულების დროის ცვლილება',
        before: { eveningCheckoutTime: '19:00', morningCheckoutTime: '10:00' },
        after: {
          eveningCheckoutTime: '20:00',
          morningCheckoutTime: '09:30',
          restPeriodEndTime: '21:00',
        },
      })
      await expect(
        review.saveAttendanceStartGrace(hr, {
          lateStartGraceMinutes: 30,
          earlyStartGraceMinutes: 0,
          revision: 0,
        }),
      ).rejects.toThrow('პარამეტრები შეიცვალა')
      await expect(
        review.saveAttendanceStartGrace(actor, {
          lateStartGraceMinutes: 30,
          earlyStartGraceMinutes: 0,
          revision: 1,
        }),
      ).rejects.toThrow()
      await review.saveAttendanceStartGrace(hr, {
        lateStartGraceMinutes: 30,
        earlyStartGraceMinutes: 0,
        revision: 1,
      })
      expect(
        (await review.readAttendanceConfiguration(hr)).setting,
      ).toMatchObject({
        eveningCheckoutTime: '20:00',
        lateStartGraceMinutes: 30,
        earlyStartGraceMinutes: 0,
        revision: 2,
      })
      const graceAudit = await sql().query(
        "select reason, before, after from attendance_audit where target_id='attendance-setting' and action='attendance.start_grace_changed' order by created_at desc limit 1",
      )
      expect(graceAudit.rows[0]).toMatchObject({
        reason: 'დაგვიანებისა და ადრე მოსვლის ზღვრის ცვლილება',
        before: { lateStartGraceMinutes: 15, earlyStartGraceMinutes: 5 },
        after: { lateStartGraceMinutes: 30, earlyStartGraceMinutes: 0 },
      })
      for (const denied of [null, actor]) {
        await expect(
          companyAttendance.listCompanyAttendanceUsers(denied, {}),
        ).rejects.toThrow()
        await expect(
          timesheets.readTimesheets(denied, { month: '2026-11' }, 'company'),
        ).rejects.toThrow()
        await expect(scheduling.readScheduleSettings(denied)).rejects.toThrow()
      }
      await sql().query(
        `UPDATE "user" SET roles = 'employee' WHERE id = 'review-manager'`,
      )
      await expect(
        companyAttendance.listCompanyAttendanceUsers(hr, {}),
      ).rejects.toThrow()
      await expect(
        companyAttendance.readCompanyAttendanceUser(hr, { userId: actor.id }),
      ).rejects.toThrow()
      await expect(
        timesheets.readTimesheets(hr, { month: '2026-11' }, 'company'),
      ).rejects.toThrow()
      await expect(scheduling.readScheduleSettings(hr)).rejects.toThrow()
      await expect(
        scheduling.saveScheduleVersion(hr, {
          ...schedule,
          effectiveFrom: '2026-11-06',
        }),
      ).rejects.toThrow()
      await expect(
        review.saveAttendanceAutoCheckout(hr, {
          eveningCheckoutTime: '19:00',
          morningCheckoutTime: '10:00',
          revision: 1,
        }),
      ).rejects.toThrow()
    } finally {
      await sql().query(
        `UPDATE "user" SET roles = 'hr_manager' WHERE id = 'review-manager'`,
      )
    }
  })

  it('allows administrators company-wide read access without reviewer assignments while retaining mutation scope', async () => {
    const entry = await service.checkIn(actor, request())
    const own = await service.checkIn(administrator, request())
    const company = await review.listAttendanceForReview(
      administrator,
      { page: 0 },
      'company',
    )
    expect(company.items.map((row) => row.id)).toEqual(
      expect.arrayContaining([entry.id, own.id]),
    )
    expect(company.items.find((row) => row.id === entry.id)?.canReview).toBe(
      true,
    )
    // Their own record too, through the explicit self-review grant.
    expect(company.items.find((row) => row.id === own.id)?.canReview).toBe(true)
    expect(
      (
        await review.listAttendanceForReview(
          administrator,
          { page: 0, userId: actor.id },
          'company',
        )
      ).items,
    ).toHaveLength(1)
    const allTimesheets = await timesheets.readTimesheets(
      administrator,
      { month: '2026-11' },
      'company',
    )
    expect(allTimesheets.rows).toHaveLength(2)
    expect(allTimesheets.totals.open).toBe(2)
    await expect(
      review.listAttendanceForReview(manager, { page: 0 }, 'company'),
    ).rejects.toThrow()
    expect(
      (
        await timesheets.readTimesheets(
          manager,
          { month: '2026-11' },
          'company',
        )
      ).rows,
    ).toHaveLength(0)
    await expect(
      review.reviewAttendance(administrator, {
        sessionId: entry.id,
        revision: 0,
        decision: 'approve',
        approveOutside: false,
        reason: 'ადმინისტრაციული დათვალიერება',
      }),
    ).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET roles = 'owner' WHERE id = 'review-admin'`,
    )
    expect(
      (
        await review.listAttendanceForReview(
          administrator,
          { page: 0 },
          'company',
        )
      ).items,
    ).toHaveLength(2)
    await expect(
      review.reviewAttendance(administrator, {
        sessionId: entry.id,
        revision: 0,
        decision: 'approve',
        approveOutside: false,
        reason: 'მფლობელის დათვალიერება',
      }),
    ).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET roles = 'admin' WHERE id = 'review-admin'`,
    )
    await sql().query(
      `UPDATE "user" SET access_state = 'suspended' WHERE id = 'review-admin'`,
    )
    await expect(
      review.listAttendanceForReview(administrator, { page: 0 }, 'company'),
    ).rejects.toThrow()
    await expect(
      timesheets.readTimesheets(administrator, { month: '2026-11' }, 'company'),
    ).rejects.toThrow()
  })

  it('refuses clock-in but allows HR records during the evening rest period until its saved end', async () => {
    const { createManualAttendance } =
      await import('./manual-attendance.service.server')
    // 10:00 to 19:00 with the default 15 minutes: rest from 19:15 to 20:00 Tbilisi.
    time('2026-11-04T15:30:00Z')
    expect((await service.getAttendanceOverview(actor)).restPeriod).toEqual({
      startsAt: '2026-11-04T15:15:00.000Z',
      endsAt: '2026-11-04T16:00:00.000Z',
    })
    await expect(service.checkIn(actor, request())).rejects.toThrow(
      'დასვენების პერიოდია',
    )
    const open = {
      userId: actor.id,
      requestId: randomUUID(),
      start: '2026-11-04T19:20',
      includeEnd: false,
      end: '',
      reason: '',
    }
    // HR may record work inside the rest period: the employee may really have worked then.
    const recorded = await createManualAttendance(administrator, {
      ...open,
      includeEnd: true,
      end: '2026-11-04T19:25',
    })
    expect(recorded.id).toEqual(expect.any(String))
    // A later saved end extends the window at once; it is not copied to sessions.
    await review.saveAttendanceAutoCheckout(administrator, {
      eveningCheckoutTime: '19:00',
      morningCheckoutTime: '10:00',
      checkoutAllowanceMinutes: 15,
      restPeriodEndTime: '20:30',
      revision: 0,
    })
    time('2026-11-04T16:10:00Z')
    // The HR record above is now the last session, so the punch names it to reach the rest check.
    await expect(service.checkIn(actor, request(recorded.id))).rejects.toThrow(
      'შესაძლებელია 20:30-დან',
    )
    time('2026-11-04T16:30:00Z')
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.restPeriod).toBeNull()
    await expect(
      service.checkIn(actor, request(overview.lastSessionId)),
    ).resolves.toMatchObject({ id: expect.any(String) })
  })
  it('approves a verified manual record on save, never an open record or an own one without the grant', async () => {
    const { createManualAttendance } =
      await import('./manual-attendance.service.server')
    time('2026-11-04T17:00:00Z')
    // 19:15 to 19:45 Tbilisi after the 10:00-19:00 schedule: 30 minutes outside it.
    const input = {
      userId: actor.id,
      requestId: randomUUID(),
      start: '2026-11-04T19:15',
      includeEnd: true,
      end: '2026-11-04T19:45',
      reason: 'ობიექტზე დარჩა',
      approve: true,
      approveOutside: true,
    }
    // An open record cannot be approved, nor one's own when the self-review grant is denied.
    await expect(
      createManualAttendance(administrator, {
        ...input,
        includeEnd: false,
        end: '',
      }),
    ).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":["attendance.review.self"]}' WHERE id = 'review-admin'`,
    )
    await expect(
      createManualAttendance(administrator, {
        ...input,
        userId: administrator.id,
      }),
    ).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":[]}' WHERE id = 'review-admin'`,
    )
    const ownRecord = await createManualAttendance(administrator, {
      ...input,
      requestId: randomUUID(),
      userId: administrator.id,
    })
    expect(
      (
        await sql().query(
          'SELECT review_state FROM attendance_session WHERE id = $1',
          [ownRecord.id],
        )
      ).rows[0].review_state,
    ).toBe('approved')
    const approvedRecord = await createManualAttendance(administrator, input)
    const detail = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id },
    )
    expect(
      detail?.sessions.find((session) => session.id === approvedRecord.id),
    ).toMatchObject({ reviewState: 'approved', approvedOutsideSeconds: 1800 })
    expect(
      (
        await sql().query(
          'SELECT action FROM attendance_audit WHERE target_id = $1',
          [approvedRecord.id],
        )
      ).rows
        .map((row) => row.action)
        .sort(),
    ).toEqual(['attendance.approved', 'attendance.created'])
    // Approved, so it is no longer in the needs-check list.
    expect(
      (
        await companyAttendance.listCompanyAttendanceUsers(administrator, {
          attendance: 'needs-check',
          date: '2026-11-04',
        })
      ).items.map((item) => item.userId),
    ).not.toContain(actor.id)
  })
  it('creates audited manual attendance with optional checkout, rejects overlaps, and enforces permissions', async () => {
    const { createManualAttendance } =
      await import('./manual-attendance.service.server')
    time('2026-11-04T17:00:00Z')
    const input = {
      userId: actor.id,
      requestId: randomUUID(),
      start: '2026-11-04T10:00',
      includeEnd: true,
      end: '2026-11-04T12:00',
      reason: '',
    }
    await expect(createManualAttendance(actor, input)).rejects.toThrow()
    const createdSession = await createManualAttendance(administrator, input)
    expect(await createManualAttendance(administrator, input)).toEqual(
      createdSession,
    )
    const detail = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id },
    )
    expect(detail?.sessions[0]).toMatchObject({
      id: createdSession.id,
      manuallyRecorded: true,
      startedBy: 'ადმინისტრატორი',
      endedBy: 'ადმინისტრატორი',
      startedAt: '2026-11-04T06:00:00.000Z',
      endedAt: '2026-11-04T08:00:00.000Z',
      reviewState: 'pending',
      approvedOutsideSeconds: 0,
    })
    expect(
      (
        await sql().query(
          'SELECT action, actor_id, reason FROM attendance_audit WHERE target_id = $1',
          [createdSession.id],
        )
      ).rows,
    ).toEqual([
      { action: 'attendance.created', actor_id: administrator.id, reason: '' },
    ])
    await expect(
      createManualAttendance(administrator, {
        ...input,
        requestId: randomUUID(),
        start: '2026-11-04T11:00',
      }),
    ).rejects.toThrow('ემთხვევა')
    await expect(
      createManualAttendance(administrator, {
        ...input,
        requestId: randomUUID(),
        start: '2026-11-05T10:00',
        end: '2026-11-05T12:00',
      }),
    ).rejects.toThrow('მომავალშია')
    const open = await createManualAttendance(administrator, {
      ...input,
      requestId: randomUUID(),
      start: '2026-11-04T13:00',
      includeEnd: false,
      end: '',
    })
    expect(
      (
        await companyAttendance.readCompanyAttendanceUser(administrator, {
          userId: actor.id,
        })
      )?.sessions.find((session) => session.id === open.id)?.endedAt,
    ).toBeNull()
    await expect(
      createManualAttendance(administrator, {
        ...input,
        requestId: randomUUID(),
        start: '2026-11-04T14:00',
        includeEnd: false,
        end: '',
      }),
    ).rejects.toThrow()
    await expect(
      createManualAttendance(administrator, {
        ...input,
        userId: administrator.id,
        requestId: randomUUID(),
      }),
    ).resolves.toBeDefined()
    try {
      await sql().query(
        `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":["attendance.record.manage"]}' WHERE id = $1`,
        [administrator.id],
      )
      await expect(
        createManualAttendance(administrator, {
          ...input,
          requestId: randomUUID(),
        }),
      ).rejects.toThrow()
    } finally {
      await sql().query(
        `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":[]}' WHERE id = $1`,
        [administrator.id],
      )
    }
  })
  it('bounds employee attendance to the selected calendar month', async () => {
    const administrator: Actor = {
      ...actor,
      id: 'review-admin',
      roles: ['admin'],
    }
    time('2026-11-04T06:30:00Z')
    const first = await service.checkIn(actor, request())
    time('2026-11-04T07:30:00Z')
    await service.checkOut(actor, { sessionId: first.id, confirmEarly: true })
    time('2026-11-05T06:30:00Z')
    const latest = await service.checkIn(actor, request(first.id))
    const november = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id, date: '2026-11-15', period: 'month' },
    )
    expect(november).toMatchObject({
      date: '2026-11-01',
      endDate: '2026-11-30',
    })
    expect(november?.sessions.map((session) => session.id)).toEqual([
      latest.id,
      first.id,
    ])
    const october = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id, date: '2026-10-15', period: 'month' },
    )
    expect(october).toMatchObject({
      date: '2026-10-01',
      endDate: '2026-10-31',
      sessions: [],
    })
    const leap = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id, date: '2024-02-15', period: 'month' },
    )
    expect(leap?.endDate).toBe('2024-02-29')
  })
  it('summarizes current attendance, overnight sessions and historical daily punches in the directory', async () => {
    const administrator: Actor = {
      ...actor,
      id: 'review-admin',
      roles: ['admin'],
    }
    const read = async (date?: string) =>
      (
        await companyAttendance.listCompanyAttendanceUsers(
          administrator,
          date ? { date } : {},
        )
      ).items.find((item) => item.userId === actor.id)
    expect(await read()).toMatchObject({
      attendanceStatus: 'not-recorded',
      dayCheckIn: null,
      dayCheckOut: null,
      dayWorkedSeconds: null,
      daySessionCount: 0,
    })
    time('2026-11-04T06:30:00Z')
    const entry = await service.checkIn(actor, request())
    expect(await read()).toMatchObject({
      attendanceStatus: 'working',
      dayCheckIn: '2026-11-04T06:30:00.000Z',
      dayCheckOut: null,
      dayWorkedSeconds: 0,
      daySessionCount: 1,
    })
    time('2026-11-04T07:30:00Z')
    await service.checkOut(actor, {
      sessionId: entry.id,
      confirmEarly: true,
    })
    expect(await read()).toMatchObject({
      attendanceStatus: 'recorded',
      dayCheckIn: '2026-11-04T06:30:00.000Z',
      dayCheckOut: '2026-11-04T07:30:00.000Z',
      dayWorkedSeconds: 3600,
      daySessionCount: 1,
    })
    // A second session on the same day keeps first check-in, latest check-out, and summed duration.
    time('2026-11-04T09:00:00Z')
    const secondEntry = await service.checkIn(actor, request(entry.id))
    time('2026-11-04T11:30:00Z')
    expect(await read()).toMatchObject({
      attendanceStatus: 'working',
      dayCheckIn: '2026-11-04T06:30:00.000Z',
      dayCheckOut: null,
      dayWorkedSeconds: 12600,
      daySessionCount: 2,
    })
    await service.checkOut(actor, {
      sessionId: secondEntry.id,
      confirmEarly: true,
    })
    expect(await read()).toMatchObject({
      attendanceStatus: 'recorded',
      dayCheckIn: '2026-11-04T06:30:00.000Z',
      dayCheckOut: '2026-11-04T11:30:00.000Z',
      dayWorkedSeconds: 12600,
      daySessionCount: 2,
    })
    // UTC is still November 4, but the company-local date has changed to November 5.
    time('2026-11-04T21:30:00Z')
    expect(await read()).toMatchObject({
      attendanceStatus: 'not-recorded',
      dayCheckIn: null,
      dayCheckOut: null,
      dayWorkedSeconds: null,
      daySessionCount: 0,
    })
    // Filtering by the historical calendar day returns that day's first check-in, last check-out, and total duration.
    expect(await read('2026-11-04')).toMatchObject({
      attendanceStatus: 'recorded',
      dayCheckIn: '2026-11-04T06:30:00.000Z',
      dayCheckOut: '2026-11-04T11:30:00.000Z',
      dayWorkedSeconds: 12600,
      daySessionCount: 2,
    })
    await sql().query(
      'UPDATE attendance_session SET ended_at = null WHERE id = $1',
      [secondEntry.id],
    )
    expect(await read()).toMatchObject({
      attendanceStatus: 'working',
      dayCheckIn: '2026-11-04T09:00:00.000Z',
      dayCheckOut: null,
      dayWorkedSeconds: 45000,
      daySessionCount: 1,
    })
  })
  it('reports remoteWorkday in the attendance directory for effective remote workdays only', async () => {
    const administrator: Actor = {
      ...actor,
      id: 'review-admin',
      roles: ['admin'],
    }
    const readFor = async (viewer: Actor, employment?: 'active' | 'former') =>
      (
        await companyAttendance.listCompanyAttendanceUsers(viewer, {
          employment,
        })
      ).items.find((item) => item.userId === actor.id)

    expect(await readFor(administrator)).toMatchObject({
      remoteWorkday: false,
    })
    await sql().query(
      `INSERT INTO employee_work_location (employee_id, weekday, remote) VALUES ($1, 3, true)`,
      [employeeId],
    )
    expect(await readFor(administrator)).toMatchObject({
      remoteWorkday: true,
    })
    // Dated overrides take precedence over recurring weekdays.
    await sql().query(
      `INSERT INTO employee_work_location (employee_id, date, remote) VALUES ($1, '2026-11-04', false), ($1, '2026-11-05', true), ($1, '2026-11-08', true)`,
      [employeeId],
    )
    expect(await readFor(administrator)).toMatchObject({
      remoteWorkday: false,
    })
    time('2026-11-05T06:05:00Z')
    expect(await readFor(administrator)).toMatchObject({
      remoteWorkday: true,
    })
    // Non-working company day is not remote unless an individual schedule makes it a working day.
    time('2026-11-08T06:05:00Z')
    expect(await readFor(administrator)).toMatchObject({
      remoteWorkday: false,
    })
    await sql().query(
      `INSERT INTO employee_work_schedule (employee_id, days, assigned_by) VALUES ($1, $2::jsonb, 'review-admin')`,
      [
        employeeId,
        JSON.stringify(
          [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
            weekday,
            hours: weekday === 7 ? { start: '10:00', end: '18:00' } : null,
          })),
        ),
      ],
    )
    expect(await readFor(administrator)).toMatchObject({
      remoteWorkday: true,
    })
    // Former employees and summary-only readers never expose remoteWorkday.
    await sql().query(
      `INSERT INTO attendance_reviewer (reviewer_id, employee_id) VALUES ('review-manager', $1) ON CONFLICT DO NOTHING`,
      [employeeId],
    )
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":["manage.access","timesheets.review.team"],"deny":["attendance.read.all","attendance.read.team"]}' WHERE id = 'review-manager'`,
    )
    expect(
      await readFor({
        ...actor,
        id: 'review-manager',
        roles: ['supervisor'],
      }),
    ).toMatchObject({
      attendanceStatus: 'unavailable',
      remoteWorkday: false,
    })
    await sql().query(`UPDATE employee SET status = 'inactive' WHERE id = $1`, [
      employeeId,
    ])
    expect(await readFor(administrator, 'former')).toMatchObject({
      attendanceStatus: 'former',
      remoteWorkday: false,
    })
  })
  it('lists all attendance accounts including empty accounts with server search, sorting and pagination', async () => {
    await sql().query(
      `UPDATE employee SET username = 'separate-employee-code' WHERE user_id = 'attendance-a'`,
    )
    await sql().query(
      `UPDATE "user" SET username = 'separate-login-name' WHERE id = 'attendance-a'`,
    )
    const byUsername = await companyAttendance.listCompanyAttendanceUsers(
      administrator,
      { q: 'separate-login-name', sort: 'username-asc' },
    )
    expect(byUsername.items.map((item) => item.username)).toEqual([
      'separate-login-name',
    ])
    expect(
      (
        await companyAttendance.listCompanyAttendanceUsers(administrator, {
          q: 'separate-employee-code',
        })
      ).total,
    ).toBe(0)
    await expect(
      companyAttendance.listCompanyAttendanceUsers(null, {}),
    ).rejects.toThrow()
    await expect(
      companyAttendance.listCompanyAttendanceUsers(actor, {}),
    ).rejects.toThrow()
    await expect(
      companyAttendance.listCompanyAttendanceUsers(administrator, {
        sort: 'sql-injection',
      }),
    ).rejects.toThrow()
    await sql().query(
      `INSERT INTO "user" (id, name, email, username) SELECT 'attendance-list-' || lpad(n::text, 2, '0'), 'სატესტო ' || lpad(n::text, 2, '0'), 'list-' || n || '@attendance.invalid', 'list-' || lpad(n::text, 2, '0') FROM generate_series(0, 21) AS n`,
    )
    try {
      const first = await companyAttendance.listCompanyAttendanceUsers(
        administrator,
        { q: 'list-', page: 1, sort: 'code-asc' },
      )
      const second = await companyAttendance.listCompanyAttendanceUsers(
        administrator,
        { q: 'list-', page: 2, sort: 'code-asc' },
      )
      expect(first.items).toHaveLength(20)
      expect(second.items).toHaveLength(2)
      expect(first.total).toBe(22)
      expect(first.items[0].username).toBe('list-00')
      expect(first.items[0].jobTitle).toBeNull()
      expect(first.items[0].attendanceStatus).toBe('not-recorded')
      expect(first.items[0].dayCheckIn).toBeNull()
      expect(first.items[0].dayCheckOut).toBeNull()
      expect(first.items[0].dayWorkedSeconds).toBeNull()
      expect(first.items[0].daySessionCount).toBe(0)
      expect(first.items[0].gpsZone).toBeNull()
      expect(first.items[0].premium).toBeNull()
      expect(first.items[0].businessTrip).toBeNull()
      expect(Object.keys(first.items[0]).sort()).toEqual([
        'attendanceStatus',
        'autoClosed',
        'autoClosedPending',
        'businessTrip',
        'clockBlocked',
        'dayCheckIn',
        'dayCheckOut',
        'daySessionCount',
        'dayWorkedSeconds',
        'gpsZone',
        'jobTitle',
        'name',
        'needsCheck',
        'premium',
        'remoteWorkday',
        'salaryKind',
        'state',
        'userId',
        'username',
      ])
      const reversed = await companyAttendance.listCompanyAttendanceUsers(
        administrator,
        { q: 'list-', sort: 'code-desc' },
      )
      expect(reversed.items[0].username).toBe('list-21')
      await sql().query(
        `UPDATE "user" SET access_state = 'suspended' WHERE id = 'attendance-list-00'`,
      )
      expect(
        (
          await companyAttendance.listCompanyAttendanceUsers(administrator, {
            q: 'list-',
            state: 'suspended',
          })
        ).total,
      ).toBe(1)
      expect(
        (
          await companyAttendance.listCompanyAttendanceUsers(administrator, {
            q: 'list-',
            state: 'active',
          })
        ).total,
      ).toBe(21)
      await expect(
        companyAttendance.listCompanyAttendanceUsers(administrator, {
          state: 'invalid',
        }),
      ).rejects.toThrow()
      expect(
        (
          await companyAttendance.listCompanyAttendanceUsers(administrator, {
            q: '%',
          })
        ).total,
      ).toBe(0)
      expect(
        (
          await companyAttendance.listCompanyAttendanceUsers(administrator, {
            q: '_',
          })
        ).total,
      ).toBe(0)
      const empty = await companyAttendance.readCompanyAttendanceUser(
        administrator,
        { userId: 'attendance-list-00' },
      )
      expect(empty?.sessions).toEqual([])
      expect(empty?.subject.name).toBe('სატესტო 00')
    } finally {
      await sql().query(`DELETE FROM "user" WHERE id LIKE 'attendance-list-%'`)
    }
  })

  it('defaults to the company-local day and returns only the selected work date in chronological order', async () => {
    await sql()
      .query(`INSERT INTO attendance_session (employee_id, request_id, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at, ended_at)
      SELECT e.id, uuidv7(), date '2026-11-01' + d, 'Asia/Tbilisi', date '2026-01-01',
        timestamptz '2026-11-01 06:00:00+00' + d * interval '1 day', timestamptz '2026-11-01 07:00:00+00' + d * interval '1 day',
        timestamptz '2026-11-01 06:00:00+00' + d * interval '1 day', timestamptz '2026-11-01 07:00:00+00' + d * interval '1 day'
      FROM employee e CROSS JOIN generate_series(0, 10) AS d WHERE e.user_id = 'attendance-a'`)
    await sql()
      .query(`INSERT INTO attendance_session (employee_id, request_id, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at, ended_at)
      SELECT e.id, uuidv7(), date '2026-11-01', 'Asia/Tbilisi', date '2026-01-01',
        timestamptz '2026-11-01 08:00:00+00', timestamptz '2026-11-01 09:00:00+00', timestamptz '2026-11-01 08:00:00+00', timestamptz '2026-11-01 09:00:00+00' FROM employee e WHERE e.user_id = 'attendance-a'`)
    const current = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id },
    )
    expect(current).toMatchObject({
      date: '2026-11-04',
      today: '2026-11-04',
      companyTimezone: 'Asia/Tbilisi',
    })
    expect(current?.sessions).toHaveLength(1)
    expect(current?.sessions[0].date).toBe('2026-11-04')
    const selected = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id, date: '2026-11-01' },
    )
    expect(selected?.sessions).toHaveLength(2)
    expect(selected?.sessions.map((row) => row.startedAt)).toEqual([
      '2026-11-01T06:00:00.000Z',
      '2026-11-01T08:00:00.000Z',
    ])
    expect(selected?.sessions[0]).toMatchObject({
      isFirstOfDay: true,
      isLastOfDay: false,
    })
    expect(selected?.sessions[1]).toMatchObject({
      isFirstOfDay: false,
      isLastOfDay: true,
    })
    expect(
      (
        await companyAttendance.readCompanyAttendanceUser(administrator, {
          userId: actor.id,
          date: '2026-11-12',
        })
      )?.sessions,
    ).toEqual([])
    expect(
      (
        await companyAttendance.readCompanyAttendanceUser(administrator, {
          userId: other.id,
        })
      )?.sessions,
    ).toEqual([])
    expect(
      await companyAttendance.readCompanyAttendanceUser(administrator, {
        userId: 'missing-user',
      }),
    ).toBeNull()
    expect(
      await companyAttendance.readCompanyAttendanceUser(manager, {
        userId: actor.id,
      }),
    ).toBeNull()
    await expect(
      companyAttendance.readCompanyAttendanceUser(administrator, {
        userId: actor.id,
        date: '2026-02-30',
      }),
    ).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET roles = 'employee' WHERE id = 'review-admin'`,
    )
    await expect(
      companyAttendance.readCompanyAttendanceUser(administrator, {
        userId: actor.id,
      }),
    ).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET roles = 'admin' WHERE id = 'review-admin'`,
    )
  })

  it('reads the entire company-local week with inclusive Sunday and excludes adjacent weeks', async () => {
    time('2026-11-05T10:00:00Z')
    await sql()
      .query(`INSERT INTO attendance_session(employee_id,request_id,work_date,timezone,schedule_effective_from,expected_start_at,expected_end_at,started_at,ended_at)
      SELECT e.id,uuidv7(),d,'Asia/Tbilisi','2026-01-01', (d+time '10:00') at time zone 'Asia/Tbilisi', (d+time '19:00') at time zone 'Asia/Tbilisi', (d+time '10:00') at time zone 'Asia/Tbilisi', (d+time '11:00') at time zone 'Asia/Tbilisi'
      FROM employee e CROSS JOIN unnest(ARRAY['2026-11-01','2026-11-02','2026-11-04','2026-11-08','2026-11-09']::date[]) d WHERE e.user_id='attendance-a'`)
    const result = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id, period: 'week' },
    )
    expect(result).toMatchObject({
      date: '2026-11-02',
      endDate: '2026-11-08',
      today: '2026-11-05',
    })
    expect(result?.sessions.map((row) => row.date)).toEqual([
      '2026-11-08',
      '2026-11-04',
      '2026-11-02',
    ])
    expect(
      (
        await companyAttendance.readCompanyAttendanceUser(administrator, {
          userId: actor.id,
          period: 'week',
          date: '2026-11-01',
        })
      )?.sessions.map((row) => row.date),
    ).toEqual(['2026-11-01'])
    expect(
      await companyAttendance.readCompanyAttendanceUser(manager, {
        userId: other.id,
        period: 'week',
      }),
    ).toBeNull()
  })

  it('uses the configured company timezone for today and retains overnight sessions on their start work date', async () => {
    const entry = await service.checkIn(actor, request())
    time('2026-11-04T22:30:00Z')
    const current = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id },
    )
    expect(current).toMatchObject({ date: '2026-11-05', today: '2026-11-05' })
    expect(current?.sessions).toEqual([])
    expect(
      (
        await companyAttendance.readCompanyAttendanceUser(administrator, {
          userId: actor.id,
          date: '2026-11-04',
        })
      )?.sessions[0].id,
    ).toBe(entry.id)
    await sql().query(
      `UPDATE company_schedule SET timezone = 'America/Los_Angeles'`,
    )
    const shifted = await companyAttendance.readCompanyAttendanceUser(
      administrator,
      { userId: actor.id },
    )
    expect(shifted).toMatchObject({
      date: '2026-11-04',
      today: '2026-11-04',
      companyTimezone: 'America/Los_Angeles',
    })
    expect(shifted?.sessions[0].timezone).toBe('Asia/Tbilisi')
    for (const date of [
      '2026-02-30',
      '1999-12-31',
      '2101-01-01',
      'not-a-date',
    ]) {
      await expect(
        companyAttendance.readCompanyAttendanceUser(administrator, {
          userId: actor.id,
          date,
        }),
      ).rejects.toThrow()
    }
  })

  const administrator: Actor = {
    ...actor,
    id: 'review-admin',
    roles: ['admin'],
  }
  // These review tests record overtime after 19:00, so they move the evening cutoff out of the way.
  /** Legacy scenarios clock out up to four hours after the 19:00 end; allow it. */
  async function lateEveningCutoff() {
    await sql().query(
      `INSERT INTO attendance_setting (id, checkout_allowance_minutes) VALUES (1, 240)`,
    )
  }
  async function assign() {
    await sql().query(
      `INSERT INTO attendance_reviewer (reviewer_id, employee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [manager.id, employeeId],
    )
  }
  it('records early starts and outside-schedule time without deducting a hypothetical break', async () => {
    await lateEveningCutoff()
    time('2026-11-04T04:00:00Z')
    const record = await service.checkIn(actor, request())
    time('2026-11-04T16:00:00Z')
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.today).toMatchObject({
      seconds: 12 * 3600,
      earlyStartSeconds: 2 * 3600,
      lateSeconds: 0,
      earlySeconds: 0,
      outsideSeconds: 3 * 3600,
      approvedOutsideSeconds: 0,
      pendingReviews: 1,
    })
    await assign()
    await review.reviewAttendance(manager, {
      sessionId: record.id,
      revision: 1,
      decision: 'approve',
      approveOutside: true,
      reason: 'დადასტურდა დამატებით შესრულებული სამუშაო',
    })
    expect(
      (await service.getAttendanceOverview(actor)).today
        ?.approvedOutsideSeconds,
    ).toBe(3 * 3600)
    await expect(
      review.reviewAttendance(manager, {
        sessionId: record.id,
        revision: 1,
        decision: 'approve',
        approveOutside: true,
        reason: 'განმეორებითი დადასტურება',
      }),
    ).rejects.toThrow()
  })
  it('preserves an overnight session on its starting date and permits the next morning early check-in', async () => {
    time('2026-11-04T18:58:00Z')
    const record = await service.checkIn(actor, request())
    time('2026-11-04T20:15:00Z')
    const overnight = await service.getAttendanceOverview(actor)
    expect(overnight.workday.date).toBe('2026-11-05')
    expect(overnight.recent[0]).toMatchObject({
      date: '2026-11-04',
      seconds: 77 * 60,
      requiresReview: false,
    })
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    time('2026-11-05T04:00:00Z')
    await service.checkIn(actor, request(record.id))
    expect((await service.getAttendanceOverview(actor)).today).toMatchObject({
      date: '2026-11-05',
      earlyStartSeconds: 2 * 3600,
    })
  })
  it('requires explicit scope and fresh permissions, forbids self-review without the grant and enforces revocation', async () => {
    const record = await service.checkIn(actor, request())
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    const decision = {
      sessionId: record.id,
      revision: 1,
      decision: 'approve',
      approveOutside: false,
      reason: 'შესრულებული დრო გადამოწმებულია',
    }
    await expect(review.reviewAttendance(null, decision)).rejects.toThrow()
    await expect(review.reviewAttendance(manager, decision)).rejects.toThrow()
    await expect(
      review.reviewAttendance({ ...actor, roles: ['owner'] }, decision),
    ).rejects.toThrow()
    expect(
      (await review.listAttendanceForReview(manager, { page: 0 })).items,
    ).toEqual([])
    await assign()
    expect(
      (await review.listAttendanceForReview(manager, { page: 0 })).items.map(
        (item) => item.id,
      ),
    ).toEqual([record.id])
    await sql().query(
      `UPDATE "user" SET roles='supervisor' WHERE id='review-manager'`,
    )
    await expect(review.reviewAttendance(manager, decision)).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET roles='hr_manager' WHERE id='review-manager'`,
    )
    await sql().query(
      `DELETE FROM attendance_reviewer WHERE employee_id = $1 AND reviewer_id = $2`,
      [employeeId, manager.id],
    )
    await expect(review.reviewAttendance(manager, decision)).rejects.toThrow()
  })
  it.each(['hr_manager', 'admin', 'owner'] as const)(
    'allows audited self-correction and self-approval for %s and honors revocation',
    async (role) => {
      const record = await service.checkIn(actor, request())
      time('2026-11-04T17:00:00Z')
      const input = {
        sessionId: record.id,
        revision: 0,
        start: '2026-11-04T10:00',
        end: '2026-11-04T12:00',
        reason: '',
      }
      try {
        await sql().query('UPDATE "user" SET roles = $1 WHERE id = $2', [
          role,
          actor.id,
        ])
        const before = await companyAttendance.readCompanyAttendanceUser(
          actor,
          { userId: actor.id },
        )
        // A running session has nothing to decide yet; the form itself waits for the end.
        expect(before?.sessions[0]).toMatchObject({
          canCorrect: true,
          canReview: true,
        })
        await expect(
          review.correctAttendance(actor, {
            ...input,
            reason: 'x'.repeat(501),
          }),
        ).rejects.toThrow()
        await review.correctAttendance(actor, input)
        const after = await companyAttendance.readCompanyAttendanceUser(actor, {
          userId: actor.id,
        })
        expect(after?.sessions[0]).toMatchObject({
          startedAt: '2026-11-04T06:00:00.000Z',
          endedAt: '2026-11-04T08:00:00.000Z',
          originalStartedAt: '2026-11-04T06:05:00.000Z',
          reviewState: 'pending',
          approvedOutsideSeconds: 0,
          revision: 1,
          canReview: true,
          canCorrect: true,
        })
        expect(
          (
            await review.attendanceReviewHistory(actor, {
              sessionId: record.id,
            })
          ).items,
        ).toEqual([
          expect.objectContaining({
            action: 'attendance.corrected',
            reason: input.reason,
            actorName: 'ანა',
          }),
        ])
        expect(
          (await service.readEmployeeCorrections(actor, { page: 0 })).items,
        ).toHaveLength(1)
        await expect(review.correctAttendance(actor, input)).rejects.toThrow()
        const decision = {
          sessionId: record.id,
          revision: 1,
          decision: 'approve',
          approveOutside: false,
          reason: 'საკუთარი ჩანაწერის დადასტურება',
        }
        // Each part of the grant is required, whatever the client was shown.
        for (const denied of [
          'attendance.review.self',
          'attendance.review.team',
          'attendance.read.all',
        ]) {
          await sql().query(
            'UPDATE "user" SET permission_overrides = $1 WHERE id = $2',
            [JSON.stringify({ allow: [], deny: [denied] }), actor.id],
          )
          await expect(
            review.reviewAttendance(actor, decision),
          ).rejects.toThrow()
        }
        await sql().query(
          `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":[]}' WHERE id = $1`,
          [actor.id],
        )
        await review.reviewAttendance(actor, decision)
        await expect(
          review.reviewAttendance(actor, { ...decision, revision: 2 }),
        ).rejects.toThrow()
        const approved = await sql().query(
          `SELECT s.review_state, a.actor_id FROM attendance_session s
             JOIN attendance_audit a ON a.target_id = s.id::text AND a.action = 'attendance.approved'
           WHERE s.id = $1`,
          [record.id],
        )
        expect(approved.rows).toEqual([
          { review_state: 'approved', actor_id: actor.id },
        ])
        // Correcting an approved record returns it to pending.
        await review.correctAttendance(actor, {
          ...input,
          revision: 2,
          start: '2026-11-04T10:02',
        })
        expect(
          (
            await companyAttendance.readCompanyAttendanceUser(actor, {
              userId: actor.id,
            })
          )?.sessions[0],
        ).toMatchObject({ reviewState: 'pending', revision: 3 })
        await sql().query(
          `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":["attendance.correct.self"]}' WHERE id = $1`,
          [actor.id],
        )
        expect(
          (
            await companyAttendance.readCompanyAttendanceUser(actor, {
              userId: actor.id,
            })
          )?.sessions[0].canCorrect,
        ).toBe(false)
        await expect(
          review.correctAttendance(actor, {
            ...input,
            revision: 3,
            start: '2026-11-04T10:01',
          }),
        ).rejects.toThrow()
      } finally {
        await sql().query(
          `UPDATE "user" SET roles = 'employee', permission_overrides = '{"allow":[],"deny":[]}' WHERE id = $1`,
          [actor.id],
        )
      }
    },
  )
  it('lets HR, admins and owners correct company attendance with employee-visible exact changes while honoring explicit denials', async () => {
    const record = await service.checkIn(actor, request())
    time('2026-11-04T17:00:00Z')
    const input = {
      sessionId: record.id,
      revision: 0,
      start: '2026-11-04T10:00',
      end: '2026-11-04T19:00',
      reason: 'დროის აღრიცხვის შეცდომა შესწორდა',
    }
    await expect(review.correctAttendance(manager, input)).rejects.toThrow()
    try {
      await sql().query(
        `UPDATE "user" SET roles='hr_manager' WHERE id='review-admin'`,
      )
      const detail = await companyAttendance.readCompanyAttendanceUser(
        administrator,
        { userId: actor.id },
      )
      expect(detail?.sessions[0]).toMatchObject({
        canCorrect: true,
        canReview: true,
      })
      await review.correctAttendance(administrator, input)
      expect(
        (
          await review.attendanceReviewHistory(administrator, {
            sessionId: record.id,
          })
        ).items,
      ).toHaveLength(1)
      const own = await service.readEmployeeCorrections(actor, { page: 0 })
      expect(own.items).toEqual([
        expect.objectContaining({
          actorName: 'ადმინისტრატორი',
          reason: input.reason,
          workDate: '2026-11-04',
          timezone: 'Asia/Tbilisi',
          before: { startedAt: '2026-11-04T06:05:00.000Z', endedAt: null },
          after: {
            startedAt: '2026-11-04T06:00:00.000Z',
            endedAt: '2026-11-04T15:00:00.000Z',
          },
        }),
      ])
      expect(
        (await service.readEmployeeCorrections(other, { page: 0 })).items,
      ).toEqual([])
      await expect(
        service.readEmployeeCorrections(null, { page: 0 }),
      ).rejects.toThrow()
      await expect(
        service.readEmployeeCorrections(actor, { page: -1 }),
      ).rejects.toThrow()
      await sql().query(
        `UPDATE "user" SET roles='owner' WHERE id='review-admin'`,
      )
      await review.correctAttendance(administrator, {
        ...input,
        revision: 1,
        start: '2026-11-04T10:01',
      })
      const updated = await service.readEmployeeCorrections(actor, { page: 0 })
      expect(updated.items).toHaveLength(2)
      expect(updated.items[0]).toMatchObject({
        before: own.items[0].after,
        after: { startedAt: '2026-11-04T06:01:00.000Z' },
      })
      // Company-wide correction alone never covers one's own record.
      await sql().query(
        `UPDATE "user" SET roles='hr_manager', permission_overrides='{"allow":[],"deny":["attendance.correct.self"]}' WHERE id='attendance-a'`,
      )
      expect(
        (
          await companyAttendance.readCompanyAttendanceUser(actor, {
            userId: actor.id,
          })
        )?.sessions[0].canCorrect,
      ).toBe(false)
      await expect(
        review.correctAttendance(actor, { ...input, revision: 2 }),
      ).rejects.toThrow()
      await sql().query(
        `UPDATE "user" SET roles='admin', permission_overrides='{"allow":[],"deny":["attendance.correct.all"]}' WHERE id='review-admin'`,
      )
      await expect(
        review.correctAttendance(administrator, { ...input, revision: 2 }),
      ).rejects.toThrow()
      await sql().query(
        `UPDATE "user" SET roles='admin', permission_overrides='{"allow":[],"deny":[]}' WHERE id='review-admin'`,
      )
      await review.correctAttendance(administrator, { ...input, revision: 2 })
    } finally {
      await sql().query(
        `UPDATE "user" SET roles='admin', permission_overrides='{"allow":[],"deny":[]}' WHERE id='review-admin'; UPDATE "user" SET roles='employee', permission_overrides='{"allow":[],"deny":[]}' WHERE id='attendance-a'`,
      )
    }
  })
  it('paginates employee corrections without exposing another employee history', async () => {
    const record = await service.checkIn(actor, request())
    time('2026-11-04T17:00:00Z')
    await assign()
    await review.correctAttendance(manager, {
      sessionId: record.id,
      revision: 0,
      start: '2026-11-04T10:00',
      end: '2026-11-04T19:00',
      reason: 'დროის ჩანაწერის შესწორება',
    })
    await sql().query(
      `INSERT INTO attendance_audit(actor_id,target_id,action,reason,"before","after") SELECT actor_id,target_id,action,reason,"before","after" FROM attendance_audit CROSS JOIN generate_series(1,20) WHERE target_id=$1`,
      [record.id],
    )
    const first = await service.readEmployeeCorrections(actor, { page: 0 })
    const second = await service.readEmployeeCorrections(actor, { page: 1 })
    expect(first.items).toHaveLength(20)
    expect(first.hasMore).toBe(true)
    expect(second.items).toHaveLength(1)
    expect(second.hasMore).toBe(false)
    expect(first.items.some((item) => item.id === second.items[0].id)).toBe(
      false,
    )
    expect(
      (await service.readEmployeeCorrections(other, { page: 0 })).items,
    ).toEqual([])
  })
  it('identifies the corrected session among multiple punches in employee day details and daily hours', async () => {
    const first = await service.checkIn(actor, request())
    time('2026-11-04T10:00:00Z')
    await service.checkOut(actor, { sessionId: first.id, confirmEarly: true })
    time('2026-11-04T11:00:00Z')
    const second = await service.checkIn(actor, request(first.id))
    time('2026-11-04T12:00:00Z')
    await service.checkOut(actor, { sessionId: second.id, confirmEarly: true })
    await assign()
    await review.correctAttendance(manager, {
      sessionId: first.id,
      revision: 1,
      start: '2026-11-04T10:05',
      end: '2026-11-04T13:00',
      reason: 'პირველი სესიის გასვლის შესწორება',
    })
    const own = await service.readEmployeeDaySessions(actor, {
      date: '2026-11-04',
      page: 0,
    })
    expect(own.items).toEqual([
      expect.objectContaining({
        id: second.id,
        corrected: false,
        endedAt: '2026-11-04T12:00:00.000Z',
        originalEndedAt: '2026-11-04T12:00:00.000Z',
      }),
      expect.objectContaining({
        id: first.id,
        corrected: true,
        endedAt: '2026-11-04T09:00:00.000Z',
        originalEndedAt: '2026-11-04T10:00:00.000Z',
      }),
    ])
    const hours = await timesheets.readTimesheets(
      actor,
      { month: '2026-11', page: 0 },
      'self',
    )
    expect(hours.rows[0].corrected).toBe(true)
    expect(
      (
        await service.readEmployeeDaySessions(other, {
          date: '2026-11-04',
          page: 0,
        })
      ).items,
    ).toEqual([])
    expect(
      (
        await service.readEmployeeDaySessions(actor, {
          date: '2026-11-03',
          page: 0,
        })
      ).items,
    ).toEqual([])
    expect(
      (
        await service.readEmployeeDaySessions(actor, {
          date: '2026-11-04',
          page: 1,
        })
      ).items,
    ).toEqual([])
    await sql()
      .query(`INSERT INTO attendance_session(employee_id,request_id,work_date,timezone,schedule_effective_from,expected_start_at,expected_end_at,started_at,ended_at)
      SELECT e.id,uuidv7(),'2026-11-03','Asia/Tbilisi','2026-01-01',timestamptz '2026-11-03 06:00:00+00',timestamptz '2026-11-03 15:00:00+00',timestamptz '2026-11-03 06:00:00+00'+n*interval '2 minutes',timestamptz '2026-11-03 06:01:00+00'+n*interval '2 minutes' FROM employee e CROSS JOIN generate_series(1,21) n WHERE e.user_id='attendance-a'`)
    const firstPage = await service.readEmployeeDaySessions(actor, {
      date: '2026-11-03',
      page: 0,
    })
    const lastPage = await service.readEmployeeDaySessions(actor, {
      date: '2026-11-03',
      page: 1,
    })
    expect(firstPage.items).toHaveLength(20)
    expect(firstPage.hasMore).toBe(true)
    expect(lastPage.items).toHaveLength(1)
    expect(lastPage.hasMore).toBe(false)
    expect(
      firstPage.items.some((item) => item.id === lastPage.items[0].id),
    ).toBe(false)
    await expect(
      service.readEmployeeDaySessions(null, { date: '2026-11-04', page: 0 }),
    ).rejects.toThrow()
    await expect(
      service.readEmployeeDaySessions(actor, { date: '2026-11-99', page: 0 }),
    ).rejects.toThrow()
    await expect(
      service.readEmployeeDaySessions(actor, { date: '2026-11-04', page: -1 }),
    ).rejects.toThrow()
  })
  it('audits corrections, preserves original punches and invalidates previous approval', async () => {
    await lateEveningCutoff()
    const record = await service.checkIn(actor, request())
    time('2026-11-04T17:00:00Z')
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    await assign()
    await review.reviewAttendance(manager, {
      sessionId: record.id,
      revision: 1,
      decision: 'approve',
      approveOutside: true,
      reason: 'თავდაპირველი დრო დადასტურებულია',
    })
    await review.correctAttendance(manager, {
      sessionId: record.id,
      revision: 2,
      start: '2026-11-04T10:00',
      end: '2026-11-04T19:00',
      reason: 'თანამშრომლის რეალური დრო გადამოწმებულია',
    })
    const item = (await review.listAttendanceForReview(manager, { page: 0 }))
      .items[0]
    expect(item).toMatchObject({
      reviewState: 'pending',
      revision: 3,
      approvedOutsideSeconds: 0,
      startedAt: '2026-11-04T06:00:00.000Z',
      endedAt: '2026-11-04T15:00:00.000Z',
      originalStartedAt: '2026-11-04T06:05:00.000Z',
      originalEndedAt: '2026-11-04T17:00:00.000Z',
    })
    expect(
      (
        await sql().query(
          `SELECT action FROM attendance_audit WHERE target_id=$1 ORDER BY created_at,id`,
          [record.id],
        )
      ).rows.map((row) => row.action),
    ).toEqual(['attendance.approved', 'attendance.corrected'])
    await expect(
      review.correctAttendance(manager, {
        sessionId: record.id,
        revision: 3,
        start: '2026-11-04T10:00',
        end: '2026-11-06T19:00',
        reason: 'მომავალი დროის დაუშვებელი ჩაწერა',
      }),
    ).rejects.toThrow()
  })
  it('rejects overlaps and serializes competing corrections and approvals', async () => {
    await lateEveningCutoff()
    const first = await service.checkIn(actor, request())
    time('2026-11-04T10:00:00Z')
    await service.checkOut(actor, { sessionId: first.id, confirmEarly: true })
    time('2026-11-04T11:00:00Z')
    const second = await service.checkIn(actor, request(first.id))
    time('2026-11-04T16:00:00Z')
    await service.checkOut(actor, { sessionId: second.id, confirmEarly: false })
    await assign()
    await expect(
      review.correctAttendance(manager, {
        sessionId: first.id,
        revision: 1,
        start: '2026-11-04T10:00',
        end: '2026-11-04T17:00',
        reason: 'გადაფარული დროის შესწორება',
      }),
    ).rejects.toThrow()
    const outcomes = await Promise.allSettled([
      review.correctAttendance(manager, {
        sessionId: first.id,
        revision: 1,
        start: '2026-11-04T10:00',
        end: '2026-11-04T14:00',
        reason: 'გადამოწმებული დროის შესწორება',
      }),
      review.reviewAttendance(manager, {
        sessionId: first.id,
        revision: 1,
        decision: 'approve',
        approveOutside: false,
        reason: 'გადამოწმებული დროის დადასტურება',
      }),
    ])
    expect(
      outcomes.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1)
  })
  it('stores the evening or after-hours cutoff at clock-in from the saved times', async () => {
    // 10:05 Tbilisi on a 10:00-19:00 day: closes at 19:15, the end plus the 15-minute allowance.
    const first = await service.checkIn(actor, request())
    const cutoffOf = async (id: string) =>
      (
        await sql().query(
          'select schedule_cutoff_at,cutoff_kind from attendance_session where id=$1',
          [id],
        )
      ).rows[0]
    expect(await cutoffOf(first.id)).toEqual({
      schedule_cutoff_at: new Date('2026-11-04T15:15:00Z'),
      cutoff_kind: 'evening',
    })
    time('2026-11-04T14:00:00Z')
    await service.checkOut(actor, { sessionId: first.id, confirmEarly: true })
    await review.saveAttendanceAutoCheckout(administrator, {
      eveningCheckoutTime: '19:00',
      morningCheckoutTime: '09:00',
      checkoutAllowanceMinutes: 60,
      restPeriodEndTime: '20:00',
      revision: 0,
    })
    // 19:30 Tbilisi is inside the 60-minute allowance but after the 19:00 end. A clock-in after
    // the shift is after hours, so it closes at 09:00 next morning, not at 20:00.
    time('2026-11-04T15:30:00Z')
    const second = await service.checkIn(actor, request(first.id))
    expect(await cutoffOf(second.id)).toEqual({
      schedule_cutoff_at: new Date('2026-11-05T05:00:00Z'),
      cutoff_kind: 'after_hours',
    })
    time('2026-11-05T05:01:00Z')
    await expect(
      service.checkOut(actor, { sessionId: second.id, confirmEarly: true }),
    ).rejects.toThrow('ავტომატური დასრულება')
  })
  it('corrects the start of a running session without ending it', async () => {
    // Clocked in at 10:05 Tbilisi; the correction is saved an hour later.
    const open = await service.checkIn(actor, request())
    time('2026-11-04T07:05:00Z')
    const input = {
      sessionId: open.id,
      revision: 0,
      start: '2026-11-04T09:55',
      end: '',
      reason: 'ქსელის ხარვეზი',
    }
    await expect(
      review.correctAttendance(administrator, {
        ...input,
        start: '2026-11-04T11:30',
      }),
    ).rejects.toThrow('მომავალშია')
    await review.correctAttendance(administrator, input)
    const row = async (id: string) =>
      (
        await sql().query(
          'SELECT started_at, ended_at, original_started_at, schedule_cutoff_at, cutoff_kind, revision FROM attendance_session WHERE id=$1',
          [id],
        )
      ).rows[0]
    expect(await row(open.id)).toEqual({
      started_at: new Date('2026-11-04T05:55:00Z'),
      ended_at: null,
      original_started_at: new Date('2026-11-04T06:05:00Z'),
      schedule_cutoff_at: new Date('2026-11-04T15:15:00Z'),
      cutoff_kind: 'evening',
      revision: 1,
    })
    expect(
      (
        await sql().query('SELECT body FROM notification WHERE event_key=$1', [
          `attendance:${open.id}:1`,
        ])
      ).rows[0].body,
    ).toContain('სესია გრძელდება')
    // The employee still ends the session, and a finished record then needs its end.
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: open.id, confirmEarly: false })
    const { revision } = await row(open.id)
    await expect(
      review.correctAttendance(administrator, {
        ...input,
        revision,
        start: '2026-11-04T09:50',
      }),
    ).rejects.toThrow('მიუთითეთ დასრულების დრო')
  })
  it('recalculates the automatic clock-out when a running session changes between working and after hours', async () => {
    const cutoffOf = async (id: string) =>
      (
        await sql().query(
          'SELECT schedule_cutoff_at, cutoff_kind, revision FROM attendance_session WHERE id=$1',
          [id],
        )
      ).rows[0]
    // 19:05 Tbilisi is after the 19:00 end, so the session closes the next morning.
    time('2026-11-04T15:05:00Z')
    const open = await service.checkIn(actor, request())
    expect(await cutoffOf(open.id)).toMatchObject({
      cutoff_kind: 'after_hours',
    })
    const input = {
      sessionId: open.id,
      revision: 0,
      start: '2026-11-04T18:50',
      end: '',
      reason: '',
    }
    time('2026-11-04T15:10:00Z')
    await review.correctAttendance(administrator, input)
    expect(await cutoffOf(open.id)).toEqual({
      schedule_cutoff_at: new Date('2026-11-04T15:15:00Z'),
      cutoff_kind: 'evening',
      revision: 1,
    })
    await review.correctAttendance(administrator, {
      ...input,
      revision: 1,
      start: '2026-11-04T19:05',
    })
    expect(await cutoffOf(open.id)).toMatchObject({
      cutoff_kind: 'after_hours',
      revision: 2,
    })
    // At 21:00 a working start would have closed at 19:15, so HR must state the end.
    time('2026-11-04T17:00:00Z')
    await expect(
      review.correctAttendance(administrator, { ...input, revision: 2 }),
    ).rejects.toThrow('მიუთითეთ დასრულების დროც')
    expect((await cutoffOf(open.id)).revision).toBe(2)
  })
  it('shows absences in the own history and to leave reviewers, never in other hours views', async () => {
    const leaveAdmin: Actor = {
      ...actor,
      id: 'review-admin',
      roles: ['admin'],
    }
    await sql().query(
      `INSERT INTO leave_request (requester_id, kind, start_date, end_date, status, reviewer_id, reviewed_at)
       VALUES ($1, 'unpaid_day_off', '2026-11-03', '2026-11-03', 'approved', $2, now())`,
      [actor.id, leaveAdmin.id],
    )
    const expected = [
      expect.objectContaining({
        kind: 'unpaid_day_off',
        startDate: '2026-11-03',
        status: 'approved',
      }),
    ]
    await service.checkIn(actor, request())
    expect((await service.getAttendanceOverview(actor)).recentAbsences).toEqual(
      expected,
    )
    expect((await service.getAttendanceOverview(other)).recentAbsences).toEqual(
      [],
    )
    const month = { month: '2026-11' }
    const own = await timesheets.readTimesheets(actor, month, 'self')
    expect(own.absences).toEqual(expected)
    // Display rows only: the day off adds no record, day or time.
    expect(own.totals).toMatchObject({ records: 1, days: 1 })
    expect(
      (
        await timesheets.readTimesheets(
          actor,
          { ...month, status: 'approved' },
          'self',
        )
      ).absences,
    ).toEqual([])
    expect(
      (
        await timesheets.readTimesheets(
          leaveAdmin,
          { ...month, userId: actor.id },
          'company',
        )
      ).absences,
    ).toEqual([])
    const detail = { userId: actor.id, period: 'week', date: '2026-11-04' }
    expect(
      (await companyAttendance.readCompanyAttendanceUser(leaveAdmin, detail))
        ?.absences,
    ).toEqual(expected)
    await sql().query(
      `UPDATE "user" SET permission_overrides='{"allow":[],"deny":["leave.review"]}' WHERE id=$1`,
      [leaveAdmin.id],
    )
    try {
      expect(
        (await companyAttendance.readCompanyAttendanceUser(leaveAdmin, detail))
          ?.absences,
      ).toEqual([])
    } finally {
      await sql().query(
        `UPDATE "user" SET permission_overrides=DEFAULT WHERE id=$1`,
        [leaveAdmin.id],
      )
    }
  })
  it("uses an approved early leave as the day's scheduled end", async () => {
    const userId = (
      await sql().query('SELECT user_id FROM employee WHERE id=$1', [
        employeeId,
      ])
    ).rows[0].user_id as string
    // 10:05 Tbilisi clock-in, then HR approves leaving at 16:00 the same day.
    const open = await service.checkIn(actor, request())
    const { applyApprovedEarlyLeave } =
      await import('./attendance-early-leave.server')
    await sql().query(
      `INSERT INTO leave_request (requester_id, kind, start_date, end_date, leave_time, status, reviewer_id, reviewed_at)
       VALUES ($1, 'early_leave', '2026-11-04', '2026-11-04', '16:00', 'approved', $2, now())`,
      [userId, administrator.id],
    )
    await database!.transaction((tx) =>
      applyApprovedEarlyLeave(tx, {
        userId,
        date: '2026-11-04',
        leaveTime: '16:00',
      }),
    )
    const row = async (id: string) =>
      (
        await sql().query(
          'SELECT expected_end_at, schedule_cutoff_at FROM attendance_session WHERE id=$1',
          [id],
        )
      ).rows[0]
    // The open session now ends at 16:00 and a forgotten clock-out closes at 16:15.
    expect(await row(open.id)).toEqual({
      expected_end_at: new Date('2026-11-04T12:00:00Z'),
      schedule_cutoff_at: new Date('2026-11-04T12:15:00Z'),
    })
    // A clock-in later that day reads the same approved time.
    time('2026-11-04T11:00:00Z')
    await service.checkOut(actor, { sessionId: open.id, confirmEarly: true })
    time('2026-11-04T11:10:00Z')
    const again = await service.checkIn(actor, request(open.id))
    expect(await row(again.id)).toEqual({
      expected_end_at: new Date('2026-11-04T12:00:00Z'),
      schedule_cutoff_at: new Date('2026-11-04T12:15:00Z'),
    })
  })
  it('blocks self and assisted clock-in until HR verifies the hours and unblocks', async () => {
    time('2026-11-04T16:30:00Z')
    const late = await service.checkIn(actor, request())
    // The scheduled task closes it at 10:00 and records the block in one statement.
    await sql().query(
      'UPDATE attendance_session SET ended_at=schedule_cutoff_at, auto_closed_at=schedule_cutoff_at, revision=1 WHERE id=$1',
      [late.id],
    )
    await sql().query(
      'INSERT INTO attendance_clock_block (employee_id, session_id, blocked_at) SELECT employee_id, id, ended_at FROM attendance_session WHERE id=$1',
      [late.id],
    )
    time('2026-11-05T07:00:00Z')
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.clockBlock?.session.id).toBe(late.id)
    await expect(service.checkIn(actor, request(late.id))).rejects.toThrow(
      'მიმართეთ HR-ს',
    )
    const block = overview.clockBlock
    if (!block) throw new Error('The test requires an active block.')
    const input = {
      blockId: block.id,
      sessionId: late.id,
      revision: 1,
      end: '2026-11-04T22:30',
      includeArrival: false,
      arrivedAt: '',
      // The reason is optional; the service stores a default note.
      reason: '',
    }
    const { unblockClockIn } =
      await import('./attendance-clock-block.service.server')
    // Unauthenticated, ordinary employee and self-unblock are all denied.
    for (const denied of [null, actor, other])
      await expect(unblockClockIn(denied, input)).rejects.toThrow()
    // Later than the automatic 10:00 close is not a valid real end.
    await expect(
      unblockClockIn(administrator, { ...input, end: '2026-11-05T10:30' }),
    ).rejects.toThrow()
    expect(await unblockClockIn(administrator, input)).toEqual({
      id: block.id,
      revision: 2,
      arrivalSessionId: null,
    })
    await expect(unblockClockIn(administrator, input)).rejects.toThrow()
    const session = (
      await sql().query(
        'select ended_at,review_state from attendance_session where id=$1',
        [late.id],
      )
    ).rows[0]
    expect(session).toEqual({
      ended_at: new Date('2026-11-04T18:30:00Z'),
      review_state: 'pending',
    })
    const audits = await sql().query(
      'select action from attendance_audit where target_id=$1 order by created_at',
      [late.id],
    )
    expect(
      (
        await sql().query(
          "select reason from attendance_audit where target_id=$1 and action='attendance.clock_unblocked'",
          [late.id],
        )
      ).rows,
    ).toEqual([
      {
        reason: 'საათები გადამოწმდა, გასვლის დრო შესწორდა და შესვლა განიბლოკა',
      },
    ])
    expect(audits.rows.map((row: { action: string }) => row.action)).toEqual(
      expect.arrayContaining([
        'attendance.corrected',
        'attendance.clock_unblocked',
      ]),
    )
    expect((await service.getAttendanceOverview(actor)).clockBlock).toBeNull()
    await expect(
      service.checkIn(actor, request(late.id)),
    ).resolves.toMatchObject({})
  })
  it('counts a forgotten session as 0 until HR unblocks, and records the real arrival that morning', async () => {
    // 10:05 to 19:00 Tbilisi worked, then 20:30 again (after the 19:15 to 20:00 rest period) and forgotten until the 10:00 close.
    const shift = await service.checkIn(actor, request())
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: shift.id, confirmEarly: false })
    time('2026-11-04T16:30:00Z')
    const late = await service.checkIn(actor, request(shift.id))
    await sql().query(
      'UPDATE attendance_session SET ended_at=schedule_cutoff_at, auto_closed_at=schedule_cutoff_at, revision=1 WHERE id=$1',
      [late.id],
    )
    await sql().query(
      'INSERT INTO attendance_clock_block (employee_id, session_id, blocked_at) SELECT employee_id, id, ended_at FROM attendance_session WHERE id=$1',
      [late.id],
    )
    time('2026-11-05T07:00:00Z')
    const dayOf = async () =>
      (await service.getAttendanceOverview(actor)).recent.find(
        (day) => day.date === '2026-11-04',
      )
    // Only the 8 h 55 min shift counts; the 13.5 hour forgotten session is left out.
    expect(await dayOf()).toMatchObject({
      seconds: 8 * 3600 + 55 * 60,
      uncounted: true,
    })
    const block = (await service.getAttendanceOverview(actor)).clockBlock
    if (!block) throw new Error('The test requires an active block.')
    const input = {
      blockId: block.id,
      sessionId: late.id,
      revision: 1,
      end: '2026-11-04T22:30',
      includeArrival: true,
      arrivedAt: '2026-11-05T09:50',
      reason: 'ხელმძღვანელმა დაადასტურა 22:30',
    }
    const { unblockClockIn } =
      await import('./attendance-clock-block.service.server')
    // Before the forgotten session's end, in the future, or missing: all refused, block kept.
    for (const arrivedAt of ['2026-11-04T22:00', '2026-11-05T11:30', ''])
      await expect(
        unblockClockIn(administrator, { ...input, arrivedAt }),
      ).rejects.toThrow()
    expect(
      (await service.getAttendanceOverview(actor)).clockBlock,
    ).not.toBeNull()
    const result = await unblockClockIn(administrator, input)
    expect(result.arrivalSessionId).toEqual(expect.any(String))
    // The forgotten session now counts with HR's end: 2 hours from 20:30 to 22:30.
    expect(await dayOf()).toMatchObject({
      seconds: 8 * 3600 + 55 * 60 + 2 * 3600,
      uncounted: false,
    })
    // The arrival is an open, HR-created session with the normal evening close at 19:15.
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.clockBlock).toBeNull()
    expect(overview.openSession).toMatchObject({
      id: result.arrivalSessionId,
      workDate: '2026-11-05',
      startedAt: '2026-11-05T05:50:00.000Z',
      scheduleCutoffAt: '2026-11-05T15:15:00.000Z',
      cutoffKind: 'evening',
    })
    expect(
      (
        await sql().query(
          "select reason from attendance_audit where target_id=$1 and action='attendance.created'",
          [result.arrivalSessionId],
        )
      ).rows,
    ).toEqual([{ reason: input.reason }])
    // The employee can now clock out of the arrival session normally.
    time('2026-11-05T15:00:00Z')
    await expect(
      service.checkOut(actor, {
        sessionId: result.arrivalSessionId ?? '',
        confirmEarly: false,
      }),
    ).resolves.toMatchObject({ nightLockEndsAt: null })
  })
  it('refuses an arrival that overlaps another session and keeps the block', async () => {
    time('2026-11-04T16:30:00Z')
    const late = await service.checkIn(actor, request())
    await sql().query(
      'UPDATE attendance_session SET ended_at=schedule_cutoff_at, auto_closed_at=schedule_cutoff_at, revision=1 WHERE id=$1',
      [late.id],
    )
    await sql().query(
      'INSERT INTO attendance_clock_block (employee_id, session_id, blocked_at) SELECT employee_id, id, ended_at FROM attendance_session WHERE id=$1',
      [late.id],
    )
    // HR already recorded 08:00 to 09:00 Tbilisi that morning by hand.
    await sql().query(
      `INSERT INTO attendance_session (employee_id, request_id, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at, ended_at)
       SELECT employee_id, gen_random_uuid(), '2026-11-05', timezone, schedule_effective_from, expected_start_at, expected_end_at, '2026-11-05T04:00:00Z', '2026-11-05T05:00:00Z' FROM attendance_session WHERE id=$1`,
      [late.id],
    )
    time('2026-11-05T07:00:00Z')
    const block = (await service.getAttendanceOverview(actor)).clockBlock
    if (!block) throw new Error('The test requires an active block.')
    const { unblockClockIn } =
      await import('./attendance-clock-block.service.server')
    await expect(
      unblockClockIn(administrator, {
        blockId: block.id,
        sessionId: late.id,
        revision: 1,
        end: '2026-11-04T22:30',
        includeArrival: true,
        arrivedAt: '2026-11-05T08:30',
        reason: '',
      }),
    ).rejects.toThrow('სხვა ჩანაწერს')
    // The whole unblock rolled back: the block and the automatic end are unchanged.
    expect(
      (await service.getAttendanceOverview(actor)).clockBlock,
    ).not.toBeNull()
    expect(
      (
        await sql().query(
          'select ended_at from attendance_session where id=$1',
          [late.id],
        )
      ).rows[0].ended_at,
    ).toEqual(new Date('2026-11-05T06:00:00Z'))
  })
  it('locks clock-in for three hours after an after-hours session ends at night', async () => {
    const lockRows = async () =>
      (
        await sql().query(
          'select session_id,ends_at,lifted_by_id from attendance_night_lock order by created_at',
        )
      ).rows
    const assisted = (last: string | null) => {
      const data = request(last)
      return service.checkIn(administrator, data, undefined, {
        intent: {
          kind: 'in',
          data,
          targetUserId: actor.id,
          reason: 'თანამშრომლის ნაცვლად დაწყება',
        },
      })
    }
    // 20:30 Tbilisi, after the 19:00 end and the rest period: an after-hours session. Ending it at 23:50, before
    // midnight, starts no lock, so a new after-hours session may start right away.
    time('2026-11-04T16:30:00Z')
    const evening = await service.checkIn(actor, request())
    time('2026-11-04T19:50:00Z')
    expect(
      await service.checkOut(actor, {
        sessionId: evening.id,
        confirmEarly: false,
      }),
    ).toMatchObject({ nightLockEndsAt: null })
    time('2026-11-04T19:55:00Z')
    const night = await service.checkIn(actor, request(evening.id))
    // The card knows that finishing after local midnight will lock.
    expect(
      (await service.getAttendanceOverview(actor)).openSession?.nightLockFrom,
    ).toBe('2026-11-04T20:00:00.000Z')
    // 00:10 clock-out: locked until 03:10. A clock-in sent at the same moment waits for the
    // clock-out and is refused; the clock-out itself always succeeds.
    time('2026-11-04T20:10:00Z')
    const [out, raced] = await Promise.allSettled([
      service.checkOut(actor, { sessionId: night.id, confirmEarly: false }),
      service.checkIn(actor, request(night.id)),
    ])
    expect(out.status === 'rejected' ? String(out.reason) : 'ok').toBe('ok')
    expect(out).toMatchObject({
      status: 'fulfilled',
      value: { id: night.id, nightLockEndsAt: '2026-11-04T23:10:00.000Z' },
    })
    expect(raced.status).toBe('rejected')
    expect(await lockRows()).toEqual([
      {
        session_id: night.id,
        ends_at: new Date('2026-11-04T23:10:00Z'),
        lifted_by_id: null,
      },
    ])
    // 02:00: self and HR-assisted clock-in are both refused, naming 03:10.
    time('2026-11-04T22:00:00Z')
    const overview = await service.getAttendanceOverview(actor)
    expect(overview.nightLock).toMatchObject({
      sessionId: night.id,
      endsAt: '2026-11-04T23:10:00.000Z',
    })
    await expect(service.checkIn(actor, request(night.id))).rejects.toThrow(
      'შესაძლებელია 03:10-დან',
    )
    await expect(assisted(night.id)).rejects.toThrow('მოხსენით შეზღუდვა')
    // HR lifts it early; only company-wide correctors may, and only once.
    const { liftNightClockLock } =
      await import('./attendance-clock-block.service.server')
    const lift = {
      lockId: overview.nightLock!.id,
      sessionId: night.id,
      reason: '',
    }
    for (const denied of [null, actor, other])
      await expect(liftNightClockLock(denied, lift)).rejects.toThrow()
    expect(await liftNightClockLock(administrator, lift)).toEqual({
      id: lift.lockId,
    })
    await expect(liftNightClockLock(administrator, lift)).rejects.toThrow()
    expect(
      (
        await sql().query(
          "select reason from attendance_audit where target_id=$1 and action='attendance.night_lock_lifted'",
          [night.id],
        )
      ).rows,
    ).toEqual([{ reason: 'ღამის შეზღუდვა ვადამდე მოიხსნა' }])
    expect((await service.getAttendanceOverview(actor)).nightLock).toBeNull()
    // 02:05: work starts again. Ending it at 02:30 locks until 05:30, which then ends by itself.
    time('2026-11-04T22:05:00Z')
    const callout = await service.checkIn(actor, request(night.id))
    time('2026-11-04T22:30:00Z')
    await service.checkOut(actor, { sessionId: callout.id, confirmEarly: true })
    time('2026-11-05T01:29:00Z')
    await expect(service.checkIn(actor, request(callout.id))).rejects.toThrow(
      'შესაძლებელია 05:30-დან',
    )
    time('2026-11-05T01:30:00Z')
    const after = await service.checkIn(actor, request(callout.id))
    expect(after.id).toBeTruthy()
  })
  it('never locks HR-assisted, exempt or scheduled night clock-outs', async () => {
    const lockCount = async () =>
      Number(
        (await sql().query('select count(*) from attendance_night_lock'))
          .rows[0].count,
      )
    // An administrator's own after-hours session ended at 00:10 locks nothing.
    time('2026-11-04T16:30:00Z')
    const own = await service.checkIn(administrator, request())
    time('2026-11-04T20:10:00Z')
    await service.checkOut(administrator, {
      sessionId: own.id,
      confirmEarly: false,
    })
    // HR ending the employee's after-hours session at 00:10 is HR's decision: no lock.
    time('2026-11-04T16:40:00Z')
    const late = await service.checkIn(actor, request())
    time('2026-11-04T20:10:00Z')
    const out = { sessionId: late.id, confirmEarly: false }
    await service.checkOut(administrator, out, undefined, {
      intent: {
        kind: 'out',
        data: out,
        targetUserId: actor.id,
        reason: 'თანამშრომლის ნაცვლად დასრულება',
      },
    })
    // A shift scheduled from 01:00 is an ordinary session even when it ends at night.
    await sql().query(
      'INSERT INTO employee_work_schedule (employee_id, days, assigned_by) VALUES ($1, $2::jsonb, $3)',
      [
        employeeId,
        JSON.stringify(
          Array.from({ length: 7 }, (_, index) => ({
            weekday: index + 1,
            hours: { start: '01:00', end: '09:00' },
          })),
        ),
        'review-admin',
      ],
    )
    time('2026-11-05T21:00:00Z')
    const shift = await service.checkIn(actor, request(late.id))
    expect(
      (
        await sql().query(
          'select cutoff_kind from attendance_session where id=$1',
          [shift.id],
        )
      ).rows[0],
    ).toEqual({ cutoff_kind: 'evening' })
    time('2026-11-05T22:00:00Z')
    await service.checkOut(actor, { sessionId: shift.id, confirmEarly: true })
    expect(await lockCount()).toBe(0)
  })
  it('treats an arrival within the early-start grace as the night shift, so it never locks', async () => {
    await sql().query(
      'INSERT INTO employee_work_schedule (employee_id, days, assigned_by) VALUES ($1, $2::jsonb, $3)',
      [
        employeeId,
        JSON.stringify(
          Array.from({ length: 7 }, (_, index) => ({
            weekday: index + 1,
            hours: { start: '01:00', end: '09:00' },
          })),
        ),
        'review-admin',
      ],
    )
    // 00:57 Tbilisi, three minutes before a 01:00 shift and within the default 5 minute grace.
    time('2026-11-05T20:57:00Z')
    const shift = await service.checkIn(actor, request())
    expect(
      (
        await sql().query(
          'select schedule_cutoff_at, cutoff_kind from attendance_session where id=$1',
          [shift.id],
        )
      ).rows[0],
    ).toEqual({
      schedule_cutoff_at: new Date('2026-11-06T05:15:00Z'),
      cutoff_kind: 'evening',
    })
    // Ending it at 09:00 is the end of a shift, not night work: no three hour lock.
    time('2026-11-06T05:00:00Z')
    await expect(
      service.checkOut(actor, { sessionId: shift.id, confirmEarly: false }),
    ).resolves.toMatchObject({ nightLockEndsAt: null })
  })
  it('lists needs-check sessions by the same rule as the session badge', async () => {
    const otherEmployeeId = (
      await sql().query("select id from employee where user_id='attendance-b'")
    ).rows[0].id as string
    // The fixture schedule is 10:00-19:00 Tbilisi (06:00Z-15:00Z).
    const session = (employee: string, end: string) =>
      sql().query(
        `INSERT INTO attendance_session (employee_id, request_id, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at, ended_at)
         VALUES ($1, $2, '2026-11-04', 'Asia/Tbilisi', '2026-01-01', '2026-11-04T06:00:00Z', '2026-11-04T15:00:00Z', '2026-11-04T06:00:00Z', $3) RETURNING id`,
        [employee, randomUUID(), end],
      )
    await session(employeeId, '2026-11-04T15:16:00Z')
    const tenMinutesLate = await session(
      otherEmployeeId,
      '2026-11-04T15:10:00Z',
    )
    const flagged = async () =>
      (
        await companyAttendance.listCompanyAttendanceUsers(administrator, {
          attendance: 'needs-check',
          date: '2026-11-04',
        })
      ).items
        .map((item) => item.userId)
        .sort()
    // 16 minutes after the scheduled end is flagged, 10 minutes is not.
    expect(await flagged()).toEqual(['attendance-a'])
    // An evening automatic checkout is not flagged by itself since 2026-12-18.
    await sql().query(
      "UPDATE attendance_session SET schedule_cutoff_at = ended_at, cutoff_kind = 'evening', schedule_closed_at = ended_at WHERE id = $1",
      [tenMinutesLate.rows[0].id],
    )
    expect(await flagged()).toEqual(['attendance-a'])
    // Arriving 35 minutes early is not flagged, 36 minutes is (09:25 and 09:24 on a 10:00 start).
    // The 10 minutes after the end are checked on their own, not added to the early time.
    const arrive = (startedAt: string) =>
      sql().query(
        'UPDATE attendance_session SET started_at = $2 WHERE id = $1',
        [tenMinutesLate.rows[0].id, startedAt],
      )
    await arrive('2026-11-04T05:25:00Z')
    expect(await flagged()).toEqual(['attendance-a'])
    await arrive('2026-11-04T05:24:00Z')
    expect(await flagged()).toEqual(['attendance-a', 'attendance-b'])
    // A decided session no longer needs a check.
    await sql().query(
      "UPDATE attendance_session SET review_state = 'approved' WHERE employee_id = $1",
      [employeeId],
    )
    expect(await flagged()).toEqual(['attendance-b'])
  })
  it('summarises blocked employees and records awaiting review for HR on the dashboard', async () => {
    const { readAttendanceAttention } =
      await import('./attendance-attention.service.server')
    const employeeOf = async (userId: string) =>
      (await sql().query('select id from employee where user_id=$1', [userId]))
        .rows[0].id as string
    const otherEmployeeId = await employeeOf('attendance-b')
    const managerEmployeeId = await employeeOf('review-manager')
    // The fixture schedule is 10:00-19:00 Tbilisi (06:00Z-15:00Z).
    const session = (employee: string, workDate: string, end: string) =>
      sql().query(
        `INSERT INTO attendance_session (employee_id, request_id, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at, ended_at)
         VALUES ($1, $2, $3::date, 'Asia/Tbilisi', '2026-01-01', ($3::date + time '06:00') at time zone 'UTC', ($3::date + time '15:00') at time zone 'UTC', ($3::date + time '06:00') at time zone 'UTC', $4) RETURNING id`,
        [employee, randomUUID(), workDate, end],
      )
    // Ordinary in-schedule days start pending too, but do not need a decision.
    await session(employeeId, '2026-11-03', '2026-11-03T15:00:00Z')
    // 20 minutes after the end needs a check; October is before the current month.
    await session(employeeId, '2026-11-02', '2026-11-02T15:20:00Z')
    await session(employeeId, '2026-10-05', '2026-10-05T15:20:00Z')
    // The HR actor's own flagged record is listed only while they may decide on it.
    await session(managerEmployeeId, '2026-11-02', '2026-11-02T15:30:00Z')
    // A morning cutoff closed this one and blocked the employee: counted once, as blocked.
    const forgotten = await session(
      otherEmployeeId,
      '2026-11-03',
      '2026-11-04T06:00:00Z',
    )
    await sql().query(
      "UPDATE attendance_session SET auto_closed_at = ended_at, schedule_cutoff_at = ended_at, cutoff_kind = 'after_hours' WHERE id = $1",
      [forgotten.rows[0].id],
    )
    const block = (sessionId: string) =>
      sql().query(
        'INSERT INTO attendance_clock_block (employee_id, session_id, blocked_at) SELECT employee_id, id, ended_at FROM attendance_session WHERE id=$1',
        [sessionId],
      )
    await block(forgotten.rows[0].id)
    // A block still in force from a last-month session is listed too: it still stops the employee.
    const lastMonth = await session(
      employeeId,
      '2026-10-30',
      '2026-10-31T06:00:00Z',
    )
    await sql().query(
      "UPDATE attendance_session SET auto_closed_at = ended_at, schedule_cutoff_at = ended_at, cutoff_kind = 'after_hours' WHERE id = $1",
      [lastMonth.rows[0].id],
    )
    await block(lastMonth.rows[0].id)

    // Ordinary employees, the unauthenticated and a reviewer limited to assigned employees (the
    // fixture's HR user, whose company-wide grants are denied) are refused on the server.
    for (const denied of [null, actor, manager])
      await expect(readAttendanceAttention(denied)).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":[]}' WHERE id = 'review-manager'`,
    )

    expect((await readAttendanceAttention(manager)).review).toMatchObject({
      sessions: 2,
      employeeTotal: 2,
    })
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":["attendance.review.self"]}' WHERE id = 'review-manager'`,
    )
    const summary = await readAttendanceAttention(manager)
    expect(summary.since).toBe('2026-11-01')
    expect(summary.blocked).toEqual({
      total: 2,
      employees: [
        // Longest blocked first.
        {
          userId: 'attendance-a',
          name: 'ანა',
          blockedAt: '2026-10-31T06:00:00.000Z',
          workDate: '2026-10-30',
          timezone: 'Asia/Tbilisi',
          startedAt: '2026-10-30T06:00:00.000Z',
        },
        {
          userId: 'attendance-b',
          name: 'ბექა',
          blockedAt: '2026-11-04T06:00:00.000Z',
          workDate: '2026-11-03',
          timezone: 'Asia/Tbilisi',
          startedAt: '2026-11-03T06:00:00.000Z',
        },
      ],
    })
    expect(summary.review).toEqual({
      sessions: 1,
      employeeTotal: 1,
      employees: [
        {
          userId: 'attendance-a',
          name: 'ანა',
          sessions: 1,
          oldestDate: '2026-11-02',
        },
      ],
    })

    // Lifting the block leaves its session pending, so it moves to the review card.
    await sql().query(
      "UPDATE attendance_clock_block SET lifted_at = now(), lifted_by_id = 'review-admin', lift_reason = 'ტესტის შემოწმება' WHERE session_id = $1",
      [forgotten.rows[0].id],
    )
    // An administrator also sees the HR actor's flagged record.
    const lifted = await readAttendanceAttention(administrator)
    expect(lifted.blocked.total).toBe(1)
    expect(lifted.review).toMatchObject({ sessions: 3, employeeTotal: 3 })
  })
  it('shows the evening premium from 21:00 to hourly employees and in the directory', async () => {
    const otherEmployeeId = (
      await sql().query("select id from employee where user_id='attendance-b'")
    ).rows[0].id as string
    const salary = (employee: string, kind: 'hourly' | 'monthly') =>
      sql().query(
        `INSERT INTO employee_salary_term (employee_id, version, effective_from, kind, amount_basis, amount_minor, currency, actor_id, reason)
         VALUES ($1, 1, '2026-01-01', $2, 'net', 2000, 'GEL', 'attendance-a', 'ტესტის ხელფასი')`,
        [employee, kind],
      )
    await salary(employeeId, 'hourly')
    await salary(otherEmployeeId, 'monthly')
    // Payroll and the premium read the retained schedule history, which the fixture leaves empty.
    const weekdays = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
      weekday,
      hours: weekday <= 5 ? { start: '10:00', end: '19:00' } : null,
    }))
    await sql().query(
      `INSERT INTO employee_schedule_version (employee_id, version, effective_from, days, source, actor_id)
       SELECT id, 1, '2026-01-01', $1::jsonb, 'provisioned', 'attendance-a' FROM employee WHERE id IN ($2, $3)`,
      [JSON.stringify(weekdays), employeeId, otherEmployeeId],
    )
    const premiums = async (viewer: Actor) =>
      Object.fromEntries(
        (await companyAttendance.listCompanyAttendanceUsers(viewer, {})).items
          .filter((item) => item.userId.startsWith('attendance-'))
          .map((item) => [item.userId, item.premium]),
      )

    // 20:30 Tbilisi on a 10:00-19:00 Wednesday: working, but before the evening band.
    time('2026-11-04T16:30:00Z')
    await service.checkIn(actor, request())
    await service.checkIn(other, request())
    expect(await premiums(administrator)).toMatchObject({
      'attendance-a': null,
      'attendance-b': null,
    })

    // 21:30: the hourly employee earns the evening premium. The fixed salary gets no badge,
    // because its premium is only a held payroll proposal.
    time('2026-11-04T17:30:00Z')
    const evening = { band: 'evening', percent: 110 }
    expect(await premiums(administrator)).toMatchObject({
      'attendance-a': evening,
      'attendance-b': null,
    })
    // 00:30: the night band (+30%) follows the same rule, hourly only.
    time('2026-11-04T20:30:00Z')
    expect(await premiums(administrator)).toMatchObject({
      'attendance-a': { band: 'night', percent: 130 },
      'attendance-b': null,
    })
    // Only company-wide readers see it: an assigned reviewer gets the row without the premium.
    await assign()
    expect(await premiums(manager)).toEqual({ 'attendance-a': null })
    // The employee's own clock card carries no premium facts.
    expect(await service.getAttendanceOverview(actor)).not.toHaveProperty(
      'premiumTime',
    )
  })
  it('denies direct self-review even if an invalid self-assignment exists in storage', async () => {
    const record = await service.checkIn(manager, request())
    time('2026-11-04T15:00:00Z')
    await service.checkOut(manager, {
      sessionId: record.id,
      confirmEarly: false,
    })
    await sql().query(
      `INSERT INTO attendance_reviewer (reviewer_id,employee_id) SELECT 'review-manager',id FROM employee WHERE user_id='review-manager'`,
    )
    await expect(
      review.reviewAttendance(manager, {
        sessionId: record.id,
        revision: 1,
        decision: 'approve',
        approveOutside: false,
        reason: 'საკუთარი დროის დადასტურება',
      }),
    ).rejects.toThrow()
    expect(
      (await review.listAttendanceForReview(manager, { page: 0 })).items,
    ).toEqual([])
    // HR may correct its own times, so it reads its own history, but the approval left no trace.
    expect(
      (await review.attendanceReviewHistory(manager, { sessionId: record.id }))
        .items,
    ).toEqual([])
  })
  it('rolls back approval if its audit cannot be persisted', async () => {
    const record = await service.checkIn(actor, request())
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    await assign()
    await sql().query(
      `CREATE FUNCTION reject_attendance_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'attendance.approved' THEN RAISE EXCEPTION 'Test audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_attendance_audit BEFORE INSERT ON attendance_audit FOR EACH ROW EXECUTE FUNCTION reject_attendance_audit();`,
    )
    try {
      await expect(
        review.reviewAttendance(manager, {
          sessionId: record.id,
          revision: 1,
          decision: 'approve',
          approveOutside: true,
          reason: 'რეალური დროის დადასტურება',
        }),
      ).rejects.toThrow()
      expect(
        (await review.listAttendanceForReview(manager, { page: 0 })).items[0],
      ).toMatchObject({
        reviewState: 'pending',
        revision: 1,
        approvedOutsideSeconds: 0,
      })
    } finally {
      await sql().query(
        'DROP TRIGGER reject_attendance_audit ON attendance_audit; DROP FUNCTION reject_attendance_audit();',
      )
    }
  })
  it('delivers attendance decisions and corrections with no notice or revision for unchanged punches', async () => {
    await lateEveningCutoff()
    await sql().query('DELETE FROM notification')
    const record = await service.checkIn(actor, request())
    time('2026-11-04T17:00:00Z')
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    await assign()
    expect(
      (await sql().query('SELECT id FROM notification')).rows,
    ).toHaveLength(0)
    await review.reviewAttendance(manager, {
      sessionId: record.id,
      revision: 1,
      decision: 'reject',
      approveOutside: false,
      reason: 'შესასწორებელია',
    })
    expect(
      (
        await sql().query(
          'SELECT recipient_id, body, destination FROM notification',
        )
      ).rows,
    ).toEqual([
      {
        recipient_id: actor.id,
        body: 'სამუშაო დღე: 4 ნოემბერი, 2026. ჩანაწერი უარყოფილია. შესასწორებელია',
        destination: {
          kind: 'attendance',
          userId: actor.id,
          workDate: '2026-11-04',
        },
      },
    ])
    await review.correctAttendance(manager, {
      sessionId: record.id,
      revision: 2,
      start: '2026-11-04T10:05',
      end: '2026-11-04T21:00',
      reason: 'უცვლელი დრო',
    })
    expect(
      (await sql().query('SELECT id FROM notification')).rows,
    ).toHaveLength(1)
    await review.correctAttendance(manager, {
      sessionId: record.id,
      revision: 2,
      start: '2026-11-04T10:00',
      end: '2026-11-04T19:00',
      reason: 'დრო შესწორდა',
    })
    expect(
      (await sql().query('SELECT recipient_id, title FROM notification')).rows,
    ).toHaveLength(2)
  })
  it.each([
    ['2026-11-04T15:00:00Z', false],
    ['2026-11-04T17:00:00Z', true],
  ])('describes outside time only when present: %s', async (end, outside) => {
    await lateEveningCutoff()
    await sql().query('DELETE FROM notification')
    const record = await service.checkIn(actor, request())
    time(end)
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    await assign()
    await review.reviewAttendance(manager, {
      sessionId: record.id,
      revision: 1,
      decision: 'approve',
      approveOutside: false,
      reason: 'განხილულია',
    })
    const body = (await sql().query('SELECT body FROM notification')).rows[0]
      .body
    expect(body).toContain('ჩანაწერი დამტკიცდა.')
    expect(body).toContain('განხილულია')
    expect(body.includes('არასამუშაო საათები არ დამტკიცდა.')).toBe(outside)
  })
  it('sends no notice for a plain approval without a note or outside time', async () => {
    await lateEveningCutoff()
    await sql().query('DELETE FROM notification')
    const record = await service.checkIn(actor, request())
    time('2026-11-04T15:00:00Z')
    await service.checkOut(actor, { sessionId: record.id, confirmEarly: false })
    await assign()
    await review.reviewAttendance(manager, {
      sessionId: record.id,
      revision: 1,
      decision: 'approve',
      approveOutside: false,
      reason: '',
    })
    expect(
      (await sql().query('SELECT id FROM notification')).rows,
    ).toHaveLength(0)
  })
  it('notifies effective schedule changes while excluding custom weeks and structural no-ops', async () => {
    await sql().query('DELETE FROM notification')
    const week = await scheduling.readCompanyWeek()
    if (!week || !database) throw new Error('Missing schedule test fixture')
    await database.transaction((tx) =>
      scheduling.replaceEmployeeWeek(employeeId, week, administrator.id, tx),
    )
    expect(
      (await sql().query('SELECT id FROM notification')).rows,
    ).toHaveLength(0)
    const changed = week.map((day) => ({
      ...day,
      hours: day.hours ? { start: '11:00', end: '19:00' } : null,
    }))
    await scheduling.saveScheduleVersion(administrator, {
      effectiveFrom: '2026-11-05',
      timezone: 'Asia/Tbilisi',
      lateGraceMinutes: 0,
      earlyDepartureGraceMinutes: 0,
      days: changed,
    })
    const companyRecipients = (
      await sql().query(
        'SELECT recipient_id FROM notification ORDER BY recipient_id',
      )
    ).rows.map((row) => row.recipient_id)
    expect(companyRecipients).toEqual(['attendance-b', 'review-manager'])
    await sql().query('DELETE FROM notification')
    await scheduling.saveScheduleVersion(administrator, {
      effectiveFrom: '2026-11-06',
      timezone: 'Asia/Tbilisi',
      lateGraceMinutes: 0,
      earlyDepartureGraceMinutes: 0,
      days: changed,
    })
    expect(
      (await sql().query('SELECT id FROM notification')).rows,
    ).toHaveLength(0)
    await database.transaction((tx) =>
      scheduling.replaceEmployeeWeek(employeeId, changed, administrator.id, tx),
    )
    expect(
      (await sql().query('SELECT recipient_id FROM notification')).rows,
    ).toEqual([{ recipient_id: actor.id }])
    await database.transaction((tx) =>
      scheduling.replaceEmployeeWeek(employeeId, null, administrator.id, tx),
    )
    expect(
      (await sql().query('SELECT recipient_id FROM notification')).rows,
    ).toHaveLength(2)
  })
})
