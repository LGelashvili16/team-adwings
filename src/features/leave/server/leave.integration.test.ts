import type * as AllowanceService from './day-off-allowance.service.server'
// @vitest-environment node
import 'dotenv/config'
import { randomBytes } from 'node:crypto'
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
import type * as Service from './leave.service.server'
import type { db as Database } from '#/db'

vi.mock('@tanstack/react-start/server-only', () => ({}))
const enabled = process.env.RUN_LEAVE_DB_TESTS === '1'
const originalUrl = process.env.DATABASE_URL
const databaseName = `team_adwings_leave_test_${randomBytes(8).toString('hex')}`
let admin: pg.Client | undefined
let connection: pg.Client | undefined
let database: typeof Database | undefined
let allowance: typeof AllowanceService
let service: typeof Service
let created = false
const actor: Actor = {
  id: 'vacation-employee',
  name: 'ანა',
  email: null,
  emailVerified: false,
  roles: ['employee'],
}
const hr: Actor = { ...actor, id: 'vacation-hr', roles: ['hr_manager'] }
const administrator: Actor = {
  ...actor,
  id: 'vacation-admin',
  roles: ['admin'],
}
const input = {
  kind: 'day_off',
  startDate: '2026-11-09',
  endDate: '2026-11-09',
  note: 'პირადი საქმე',
}
const decision = (id: string, action = 'approved') => ({
  id,
  action,
  revision: 0,
  startDate: input.startDate,
  endDate: input.endDate,
  reason: 'განხილვის მიზეზი',
})
function sql() {
  if (!connection) throw new Error('Isolated database is unavailable')
  return connection
}

describe.runIf(enabled)('vacation workflow against isolated PostgreSQL', () => {
  beforeAll(async () => {
    if (!originalUrl)
      throw new Error('Local PostgreSQL configuration is required')
    const target = new URL(originalUrl)
    if (!['localhost', '127.0.0.1', '[::1]'].includes(target.hostname))
      throw new Error('Vacation tests require local PostgreSQL')
    admin = new pg.Client({
      connectionString: originalUrl,
      connectionTimeoutMillis: 3000,
    })
    await admin.connect()
    const version = await admin.query('show server_version_num')
    expect(Number(version.rows[0].server_version_num)).toBeGreaterThanOrEqual(
      180000,
    )
    await admin.query(`CREATE DATABASE "${databaseName}"`)
    created = true
    target.pathname = `/${databaseName}`
    connection = new pg.Client({ connectionString: target.toString() })
    await connection.connect()
    for (const file of readdirSync('drizzle')
      .filter((value) => /^\d+.*\.sql$/.test(value))
      .sort()) {
      if (file === '0023_vacation_terminology.sql') {
        await connection.query(
          `INSERT INTO "user" (id, name, email, permission_overrides) VALUES ('vacation-migration-check', 'Migration fixture', 'migration@vacation.invalid', '{"allow":["leave.review","jobs.claim"],"deny":["leave.configure"]}')`,
        )
        await connection.query(
          `INSERT INTO leave_request (requester_id, kind, start_date, end_date, note) VALUES ('vacation-migration-check', 'day_off', '2026-11-09', '2026-11-09', 'Retained request')`,
        )
        await connection.query(
          `INSERT INTO leave_audit (request_id, actor_id, action, reason, "after") SELECT id, requester_id, 'created', 'Migration fixture', '{}' FROM leave_request WHERE requester_id='vacation-migration-check'`,
        )
        await connection.query(
          `INSERT INTO day_off_balance (user_id, annual_days, remaining_days, period_year) VALUES ('vacation-migration-check', 4, 2, 2026)`,
        )
      }
      if (file === '0024_paid_vacation_allowances.sql') {
        await connection.query(
          `INSERT INTO "user" (id, name, email) VALUES ('vacation-migration-reviewer', 'Migration reviewer', 'reviewer@migration.invalid')`,
        )
        await connection.query(
          `INSERT INTO vacation_request (requester_id, kind, start_date, end_date, status, reviewer_id, reviewed_at) VALUES ('vacation-migration-check', 'vacation', '2026-11-20', '2026-11-24', 'approved', 'vacation-migration-reviewer', now())`,
        )
      }
      await connection.query(
        readFileSync(`drizzle/${file}`, 'utf8').replaceAll(
          '--> statement-breakpoint',
          '',
        ),
      )
    }
    expect(
      (
        await connection.query(
          `SELECT permission_overrides FROM "user" WHERE id='vacation-migration-check'`,
        )
      ).rows[0].permission_overrides,
    ).toEqual({
      allow: ['leave.review', 'jobs.claim'],
      deny: ['leave.configure'],
    })
    expect(
      (
        await connection.query(
          `SELECT r.note, a.action, b.remaining_days FROM leave_request r JOIN leave_audit a ON a.request_id=r.id JOIN day_off_balance b ON b.user_id=r.requester_id WHERE r.requester_id='vacation-migration-check' AND r.kind='day_off'`,
        )
      ).rows,
    ).toEqual([
      { note: 'Retained request', action: 'created', remaining_days: 2 },
    ])
    expect(
      (
        await connection.query(
          `SELECT charged_vacation_days FROM leave_request WHERE requester_id='vacation-migration-check' AND kind='vacation'`,
        )
      ).rows[0].charged_vacation_days,
    ).toBe(2)
    expect(
      (
        await connection.query(
          `SELECT vacation_remaining_days FROM day_off_balance WHERE user_id='vacation-migration-check'`,
        )
      ).rows[0].vacation_remaining_days,
    ).toBe(22)
    await connection.query(
      `DELETE FROM day_off_allowance_audit WHERE target_user_id='vacation-migration-check'; DELETE FROM leave_audit WHERE actor_id='vacation-migration-check'; DELETE FROM leave_request WHERE requester_id='vacation-migration-check'; DELETE FROM day_off_balance WHERE user_id='vacation-migration-check'; DELETE FROM "user" WHERE id IN ('vacation-migration-check', 'vacation-migration-reviewer');`,
    )
    process.env.DATABASE_URL = target.toString()
    service = await import('./leave.service.server')
    allowance = await import('./day-off-allowance.service.server')
    database = (await import('#/db')).db
    await sql().query(
      `INSERT INTO "user" (id, name, email, roles) VALUES ('vacation-employee', 'ანა', 'a@vacation.invalid', 'employee'), ('vacation-other', 'ბექა', 'b@vacation.invalid', 'production_specialist'), ('vacation-hr', 'პერსონალი', 'hr@vacation.invalid', 'hr_manager'), ('vacation-admin', 'ადმინისტრატორი', 'admin@vacation.invalid', 'admin'), ('vacation-supervisor', 'ხელმძღვანელი', 'supervisor@vacation.invalid', 'supervisor')`,
    )
    await sql().query(
      `INSERT INTO employee (username, user_id, full_name) SELECT id, id, name FROM "user"`,
    )
  }, 30000)
  beforeEach(async () => {
    vi.useRealTimers()
    await sql()
      .query(`DELETE FROM employee_work_schedule; DELETE FROM company_schedule_audit; DELETE FROM company_schedule_day; DELETE FROM company_schedule;
      INSERT INTO company_schedule (effective_from, timezone, late_grace_minutes, early_departure_grace_minutes) VALUES ('2020-01-01', 'Asia/Tbilisi', 0, 0);
      INSERT INTO company_schedule_day (effective_from, weekday, start_time, end_time) SELECT '2020-01-01', day, CASE WHEN day <= 5 THEN '10:00'::time ELSE null END, CASE WHEN day <= 5 THEN '19:00'::time ELSE null END FROM generate_series(1,7) day;`)

    await sql().query(
      `DELETE FROM day_off_allowance_audit; DELETE FROM day_off_balance; UPDATE day_off_setting SET default_days=3, default_vacation_days=24, reset_yearly=true, revision=0; DELETE FROM leave_audit; DELETE FROM leave_request; UPDATE "user" SET access_state = 'active', permission_overrides = '{"allow":[],"deny":[]}'; UPDATE "user" SET roles = 'production_specialist' WHERE id = 'vacation-other'; UPDATE "user" SET roles = 'supervisor' WHERE id = 'vacation-supervisor'; UPDATE employee SET status = 'active';`,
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
  it('approves early leave with a reviewer-adjusted time and unpaid leave without charging any allowance', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-05T08:00:00Z'))
    await expect(
      service.createLeave(actor, { ...input, kind: 'early_leave' }),
    ).rejects.toThrow()
    const early = await service.createLeave(actor, {
      ...input,
      kind: 'early_leave',
      leaveTime: '16:00',
    })
    await service.reviewLeave(hr, {
      ...decision(early.id),
      leaveTime: '15:30',
    })
    const read = (date: string) =>
      database!.transaction(async (tx) => ({
        absence: await service.readApprovedLeaveForAttendance(
          tx,
          actor.id,
          date,
        ),
        leaveTime: await service.readApprovedEarlyLeaveTime(tx, actor.id, date),
      }))
    // An early leave keeps the day a working day and carries the approved time.
    expect(await read('2026-11-09')).toEqual({
      absence: null,
      leaveTime: '15:30',
    })
    expect(
      (
        await sql().query(
          'SELECT body FROM notification WHERE event_key LIKE $1 AND recipient_id=$2',
          [`leave:${early.id}:%:approved`, actor.id],
        )
      ).rows[0]?.body,
    ).toContain('15:30-დან')
    const unpaid = await service.createLeave(actor, {
      ...input,
      kind: 'unpaid_leave',
      startDate: '2026-11-16',
      endDate: '2026-11-17',
    })
    await service.reviewLeave(hr, {
      ...decision(unpaid.id),
      startDate: '2026-11-16',
      endDate: '2026-11-17',
    })
    expect((await read('2026-11-17')).absence).toMatchObject({
      kind: 'unpaid_leave',
    })
    expect(await allowance.readOwnDayOffBalance(actor)).toMatchObject({
      remainingDays: 3,
      vacationRemainingDays: 24,
    })
  })
  it('approves an unpaid day off with no balance left and lists it for the attendance history', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-05T08:00:00Z'))
    await expect(
      service.createLeave(actor, {
        ...input,
        kind: 'unpaid_day_off',
        endDate: '2026-11-10',
      }),
    ).rejects.toThrow()
    const unpaid = await service.createLeave(actor, {
      ...input,
      kind: 'unpaid_day_off',
    })
    const history = (start: string, end: string) =>
      database!.transaction((tx) =>
        service.readAbsencesForAttendance(tx, actor.id, { start, end }),
      )
    const expected = {
      id: unpaid.id,
      kind: 'unpaid_day_off',
      startDate: '2026-11-09',
      endDate: '2026-11-09',
    }
    expect(await history('2026-11-01', '2026-11-30')).toEqual([
      { ...expected, status: 'pending' },
    ])
    const before = await allowance.readOwnDayOffBalance(actor)
    await service.reviewLeave(hr, decision(unpaid.id))
    expect(await allowance.readOwnDayOffBalance(actor)).toEqual(before)
    expect(await history('2026-11-09', '2026-11-09')).toEqual([
      { ...expected, status: 'approved' },
    ])
    expect(await history('2026-11-10', '2026-11-30')).toEqual([])
    // An early leave keeps the day a working day and a rejected request changed nothing.
    await service.createLeave(actor, {
      ...input,
      kind: 'early_leave',
      startDate: '2026-11-11',
      endDate: '2026-11-11',
      leaveTime: '16:00',
    })
    const rejected = await service.createLeave(actor, {
      ...input,
      kind: 'unpaid_day_off',
      startDate: '2026-11-12',
      endDate: '2026-11-12',
    })
    await service.reviewLeave(hr, {
      ...decision(rejected.id, 'rejected'),
      startDate: '2026-11-12',
      endDate: '2026-11-12',
    })
    expect(await history('2026-11-10', '2026-11-30')).toEqual([])
  })
  it('opens and approves sick leave without charging either allowance, then records the last sick day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-12T08:00:00Z'))
    const request = await service.createLeave(actor, {
      ...input,
      kind: 'sick_leave',
      endDate: null,
      note: '',
    })
    await service.reviewLeave(hr, { ...decision(request.id), endDate: null })
    expect(
      await database!.transaction((tx) =>
        service.readApprovedLeaveForAttendance(tx, actor.id, '2026-12-01'),
      ),
    ).toBeTruthy()
    expect(await allowance.readOwnDayOffBalance(actor)).toMatchObject({
      remainingDays: 3,
      vacationRemainingDays: 24,
    })
    await service.closeSickLeave(actor, {
      id: request.id,
      revision: 1,
      endDate: '2026-11-11',
    })
    const row = (
      await sql().query(
        'SELECT status, end_date::text, reviewer_id, charged_vacation_days FROM leave_request WHERE id=$1',
        [request.id],
      )
    ).rows[0]
    expect(row).toMatchObject({
      status: 'approved',
      end_date: '2026-11-11',
      reviewer_id: hr.id,
      charged_vacation_days: 0,
    })
    expect(
      await database!.transaction((tx) =>
        service.readApprovedLeaveForAttendance(tx, actor.id, '2026-11-12'),
      ),
    ).toBeNull()
    expect(
      (
        await sql().query(
          'SELECT action FROM leave_audit WHERE request_id=$1 ORDER BY created_at, id',
          [request.id],
        )
      ).rows.map((auditRow) => auditRow.action),
    ).toEqual(['created', 'approved', 'closed'])
    await expect(
      service.closeSickLeave(actor, {
        id: request.id,
        revision: 2,
        endDate: '2026-11-12',
      }),
    ).rejects.toThrow()
  })
  it('allows pending sick-leave closure and HR closure, with ownership, dates, kind and stale revision protected', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-12T08:00:00Z'))
    const request = await service.createLeave(actor, {
      ...input,
      kind: 'sick_leave',
      endDate: null,
    })
    const close = { id: request.id, revision: 0, endDate: '2026-11-11' }
    await expect(
      service.closeSickLeave({ ...actor, id: 'vacation-other' }, close),
    ).rejects.toThrow()
    await expect(service.closeSickLeave(null, close)).rejects.toThrow()
    await expect(
      service.closeSickLeave(actor, { ...close, endDate: '2026-11-13' }),
    ).rejects.toThrow()
    await expect(
      service.closeSickLeave(actor, { ...close, endDate: '2026-11-08' }),
    ).rejects.toThrow()
    await expect(
      service.closeSickLeave(actor, { ...close, revision: 5 }),
    ).rejects.toThrow()
    await service.closeSickLeave(hr, close)
    expect(
      (
        await sql().query('SELECT status FROM leave_request WHERE id=$1', [
          request.id,
        ])
      ).rows[0].status,
    ).toBe('pending')
    await expect(
      service.reviewLeave(hr, { ...decision(request.id), endDate: null }),
    ).rejects.toThrow()
    const ordinary = await service.createLeave(actor, {
      ...input,
      startDate: '2026-11-12',
      endDate: '2026-11-12',
    })
    await expect(
      service.closeSickLeave(actor, {
        id: ordinary.id,
        revision: 0,
        endDate: '2026-11-12',
      }),
    ).rejects.toThrow()
  })
  it('keeps open sick-leave overlap checks and cancellation serialized with closure', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-12T08:00:00Z'))
    const request = await service.createLeave(actor, {
      ...input,
      kind: 'sick_leave',
      endDate: null,
    })
    await expect(
      service.createLeave(actor, {
        ...input,
        startDate: '2027-01-04',
        endDate: '2027-01-04',
      }),
    ).rejects.toThrow()
    const results = await Promise.allSettled([
      service.closeSickLeave(actor, {
        id: request.id,
        revision: 0,
        endDate: '2026-11-11',
      }),
      service.cancelLeave(actor, { id: request.id, revision: 0 }),
    ])
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1)
    const row = (
      await sql().query('SELECT revision FROM leave_request WHERE id=$1', [
        request.id,
      ])
    ).rows[0]
    expect(row.revision).toBe(1)
  })
  it('charges only paid working days on vacation approval, retaining a stable charge and the separate day-off balance', async () => {
    const request = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
      startDate: '2026-11-20',
      endDate: '2026-11-24',
    })
    const review = {
      ...decision(request.id),
      startDate: '2026-11-20',
      endDate: '2026-11-24',
    }
    await service.reviewLeave(hr, review)
    expect(await allowance.readOwnDayOffBalance(actor)).toMatchObject({
      remainingDays: 3,
      vacationAnnualDays: 24,
      vacationRemainingDays: 22,
    })
    expect(
      (
        await sql().query(
          'SELECT charged_vacation_days FROM leave_request WHERE id=$1',
          [request.id],
        )
      ).rows[0].charged_vacation_days,
    ).toBe(2)
    await expect(service.reviewLeave(hr, review)).rejects.toThrow()
    expect(
      (await allowance.readOwnDayOffBalance(actor)).vacationRemainingDays,
    ).toBe(22)
  })
  it('corrects approved vacation dates and moves only the charge difference', async () => {
    const request = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
      startDate: '2026-12-21',
      endDate: '2026-12-28',
    })
    await service.reviewLeave(hr, {
      ...decision(request.id),
      startDate: '2026-12-21',
      endDate: '2026-12-28',
    })
    const balance = async () =>
      (await allowance.readOwnDayOffBalance(actor)).vacationRemainingDays
    expect(await balance()).toBe(18)
    const correction = {
      id: request.id,
      revision: 1,
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      reason: '',
    }
    for (const denied of [null, actor, { ...actor, id: 'vacation-other' }])
      await expect(service.correctLeave(denied, correction)).rejects.toThrow()
    await expect(
      service.correctLeave(hr, { ...correction, endDate: '2026-12-28' }),
    ).rejects.toThrow('შეცვალეთ თარიღები')
    expect(
      (await service.listLeave(administrator, {}, true)).items[0].canCorrect,
    ).toBe(true)
    expect((await service.listLeave(actor, {})).items[0].canCorrect).toBe(false)
    await service.correctLeave(administrator, correction)
    expect(await balance()).toBe(19)
    expect(
      (
        await sql().query(
          'SELECT status, end_date::text, reviewer_id, charged_vacation_days, revision FROM leave_request WHERE id=$1',
          [request.id],
        )
      ).rows[0],
    ).toEqual({
      status: 'approved',
      end_date: '2026-12-27',
      reviewer_id: hr.id,
      charged_vacation_days: 5,
      revision: 2,
    })
    expect(
      await database!.transaction((tx) =>
        service.readApprovedLeaveForAttendance(tx, actor.id, '2026-12-28'),
      ),
    ).toBeNull()
    expect(
      (
        await sql().query(
          "SELECT actor_id, before->>'endDate' AS before, after->>'endDate' AS after FROM leave_audit WHERE request_id=$1 AND action='corrected'",
          [request.id],
        )
      ).rows,
    ).toEqual([
      { actor_id: administrator.id, before: '2026-12-28', after: '2026-12-27' },
    ])
    expect(
      (
        await sql().query(
          'SELECT recipient_id FROM notification WHERE event_key=$1',
          [`leave:${request.id}:2:modified`],
        )
      ).rows,
    ).toEqual([{ recipient_id: actor.id }])
    // A stale tab cannot return the same day twice, and extra days are charged again.
    await expect(service.correctLeave(hr, correction)).rejects.toThrow()
    await service.correctLeave(hr, {
      ...correction,
      revision: 2,
      endDate: '2026-12-29',
    })
    expect(await balance()).toBe(17)
  })
  it('refuses corrections that overlap, exceed the balance, or touch pending and early leave', async () => {
    const vacation = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
      startDate: '2026-11-09',
      endDate: '2026-11-10',
    })
    const correction = {
      id: vacation.id,
      revision: 0,
      startDate: '2026-11-09',
      endDate: '2026-11-11',
      reason: '',
    }
    await expect(service.correctLeave(hr, correction)).rejects.toThrow()
    await service.reviewLeave(hr, {
      ...decision(vacation.id),
      endDate: '2026-11-10',
    })
    await service.createLeave(actor, {
      ...input,
      startDate: '2026-11-12',
      endDate: '2026-11-12',
    })
    await expect(
      service.correctLeave(hr, {
        ...correction,
        revision: 1,
        endDate: '2026-11-12',
      }),
    ).rejects.toThrow('ემთხვევა')
    await sql().query('UPDATE day_off_balance SET vacation_remaining_days=0')
    await expect(
      service.correctLeave(hr, { ...correction, revision: 1 }),
    ).rejects.toThrow('ბალანსი')
    expect(
      (
        await sql().query(
          'SELECT end_date::text, revision FROM leave_request WHERE id=$1',
          [vacation.id],
        )
      ).rows[0],
    ).toEqual({ end_date: '2026-11-10', revision: 1 })
    const early = await service.createLeave(actor, {
      ...input,
      kind: 'early_leave',
      leaveTime: '16:00',
      startDate: '2026-11-16',
      endDate: '2026-11-16',
    })
    await service.reviewLeave(hr, {
      ...decision(early.id),
      startDate: '2026-11-16',
      endDate: '2026-11-16',
    })
    await expect(
      service.correctLeave(hr, {
        id: early.id,
        revision: 1,
        startDate: '2026-11-17',
        endDate: '2026-11-17',
        reason: '',
      }),
    ).rejects.toThrow('ადრე წასვლა')
  })
  it('lets only administrators and owners correct their own leave, and only to shorten it', async () => {
    const approved = async (requester: Actor, approver: Actor) => {
      const request = await service.createLeave(requester, {
        ...input,
        kind: 'vacation',
        startDate: '2026-12-21',
        endDate: '2026-12-28',
      })
      await service.reviewLeave(approver, {
        ...decision(request.id),
        startDate: '2026-12-21',
        endDate: '2026-12-28',
      })
      return {
        id: request.id,
        revision: 1,
        startDate: '2026-12-21',
        endDate: '2026-12-27',
        reason: '',
      }
    }
    const canCorrect = async (viewer: Actor, id: string) =>
      (await service.listLeave(viewer, { requestId: id }, true)).items[0]
        .canCorrect
    const ownHr = await approved(hr, administrator)
    expect(await canCorrect(hr, ownHr.id)).toBe(false)
    await expect(service.correctLeave(hr, ownHr)).rejects.toThrow('საკუთარი')
    const ownAdmin = await approved(administrator, hr)
    expect(await canCorrect(administrator, ownAdmin.id)).toBe(true)
    await expect(
      service.correctLeave(administrator, {
        ...ownAdmin,
        endDate: '2026-12-29',
      }),
    ).rejects.toThrow('მხოლოდ შემცირება')
    await service.correctLeave(administrator, ownAdmin)
    expect(
      (await allowance.readOwnDayOffBalance(administrator))
        .vacationRemainingDays,
    ).toBe(19)
    expect(
      (
        await sql().query(
          'SELECT recipient_id FROM notification WHERE event_key=$1',
          [`leave:${ownAdmin.id}:2:modified`],
        )
      ).rows,
    ).toEqual([{ recipient_id: hr.id }])
  })
  it('adds vacation allowance at company-local January 1 with unused days preserved and no duplicate credit', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T19:59:00Z'))
    const before = await allowance.readOwnDayOffBalance(actor)
    await allowance.adjustEmployeeDayOffBalance(hr, {
      ...before,
      userId: actor.id,
      vacationAnnualDays: 30,
      vacationRemainingDays: 2,
      reason: 'შვებულების ბალანსის ცვლილება',
    })
    const policy = await allowance.readDayOffSettings(hr)
    await allowance.saveDayOffSettings(hr, {
      ...policy,
      resetYearly: false,
      reason: 'დასვენების განახლების გამორთვა',
    })
    vi.setSystemTime(new Date('2026-12-31T20:01:00Z'))
    expect(
      (await allowance.readOwnDayOffBalance(actor)).vacationRemainingDays,
    ).toBe(32)
    expect(
      (await allowance.readOwnDayOffBalance(actor)).vacationRemainingDays,
    ).toBe(32)
    expect(
      (
        await sql().query(
          'SELECT vacation_remaining_days FROM day_off_balance WHERE user_id=$1',
          [actor.id],
        )
      ).rows[0].vacation_remaining_days,
    ).toBe(2)
    const request = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
      startDate: '2027-01-04',
      endDate: '2027-01-04',
    })
    await service.reviewLeave(hr, {
      ...decision(request.id),
      startDate: '2027-01-04',
      endDate: '2027-01-04',
    })
    expect(
      (await allowance.readOwnDayOffBalance(actor)).vacationRemainingDays,
    ).toBe(31)
    expect(
      (
        await sql().query(
          "SELECT count(*)::int AS count FROM day_off_allowance_audit WHERE action='vacation_credited'",
        )
      ).rows[0].count,
    ).toBe(1)
    vi.setSystemTime(new Date('2028-01-01T00:00:00Z'))
    expect(
      (await allowance.readOwnDayOffBalance(actor)).vacationRemainingDays,
    ).toBe(61)
  })
  it('serializes competing approvals against the last vacation day and rejects below-minimum annual policies', async () => {
    const balance = await allowance.readOwnDayOffBalance(actor)
    await allowance.adjustEmployeeDayOffBalance(hr, {
      ...balance,
      userId: actor.id,
      vacationRemainingDays: 1,
      reason: 'ბალანსის ცვლილება',
    })
    const a = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
    })
    const b = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
      startDate: '2026-11-10',
      endDate: '2026-11-10',
    })
    const results = await Promise.allSettled([
      service.reviewLeave(hr, decision(a.id)),
      service.reviewLeave(administrator, {
        ...decision(b.id),
        startDate: '2026-11-10',
        endDate: '2026-11-10',
      }),
    ])
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(
      1,
    )
    expect(
      (await allowance.readOwnDayOffBalance(actor)).vacationRemainingDays,
    ).toBe(0)
    const policy = await allowance.readDayOffSettings(hr)
    await expect(
      allowance.saveDayOffSettings(hr, {
        ...policy,
        defaultVacationDays: 23,
        reason: 'წესის ცვლილება',
      }),
    ).rejects.toThrow()
    await expect(
      allowance.adjustEmployeeDayOffBalance(hr, {
        ...balance,
        userId: actor.id,
        vacationAnnualDays: 23,
        reason: 'წესის ცვლილება',
      }),
    ).rejects.toThrow()
  })
  it('uses the employee custom week and blocks approval without a configured schedule', async () => {
    const days = Array.from({ length: 7 }, (_, index) => ({
      weekday: index + 1,
      hours: index === 5 ? { start: '10:00', end: '19:00' } : null,
    }))
    await sql().query(
      `INSERT INTO employee_work_schedule (employee_id, days, assigned_by) SELECT id, $1::jsonb, $2 FROM employee WHERE user_id=$3`,
      [JSON.stringify(days), hr.id, actor.id],
    )
    const request = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
      startDate: '2026-11-09',
      endDate: '2026-11-15',
    })
    await service.reviewLeave(hr, {
      ...decision(request.id),
      endDate: '2026-11-15',
    })
    expect(
      (await allowance.readOwnDayOffBalance(actor)).vacationRemainingDays,
    ).toBe(23)
    await sql().query(
      'DELETE FROM company_schedule_day; DELETE FROM company_schedule;',
    )
    const missing = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
      startDate: '2026-11-16',
      endDate: '2026-11-16',
    })
    await expect(
      service.reviewLeave(hr, {
        ...decision(missing.id),
        startDate: '2026-11-16',
        endDate: '2026-11-16',
      }),
    ).rejects.toThrow('სამუშაო განრიგი')
    expect(
      (await allowance.readOwnDayOffBalance(actor)).vacationRemainingDays,
    ).toBe(23)
  })
  it('deducts once after approval and rolls back approval when the balance is exhausted', async () => {
    const initial = await allowance.readOwnDayOffBalance(actor)
    expect(initial.remainingDays).toBe(3)
    for (let day = 10; day <= 13; day++) {
      const date = `2026-11-${day}`
      const request = await service.createLeave(actor, {
        ...input,
        startDate: date,
        endDate: date,
      })
      const approve = () =>
        service.reviewLeave(hr, {
          ...decision(request.id),
          startDate: date,
          endDate: date,
        })
      if (day < 13) {
        await approve()
        await expect(approve()).rejects.toThrow()
      } else {
        await expect(approve()).rejects.toThrow('ამოწურულია')
        expect(
          (
            await sql().query('SELECT status FROM leave_request WHERE id=$1', [
              request.id,
            ])
          ).rows[0].status,
        ).toBe('pending')
      }
    }
    // Day offs are part of the 24-day vacation total, so each approval debits it too.
    expect(await allowance.readOwnDayOffBalance(actor)).toMatchObject({
      remainingDays: 0,
      vacationRemainingDays: 21,
      includedDayOffDays: 3,
    })
    expect(
      (
        await sql().query(
          "SELECT count(*)::int AS count FROM day_off_allowance_audit WHERE action='consumed'",
        )
      ).rows[0].count,
    ).toBe(3)
  })
  it('allows only one concurrent approval for the last remaining day', async () => {
    const balance = await allowance.readEmployeeDayOffBalance(hr, {
      userId: actor.id,
    })
    await allowance.adjustEmployeeDayOffBalance(hr, {
      ...balance,
      userId: actor.id,
      remainingDays: 1,
      reason: 'ბალანსის ცვლილება',
    })
    const a = await service.createLeave(actor, input)
    const b = await service.createLeave(actor, {
      ...input,
      startDate: '2026-11-10',
      endDate: '2026-11-10',
    })
    const results = await Promise.allSettled([
      service.reviewLeave(hr, decision(a.id)),
      service.reviewLeave(administrator, {
        ...decision(b.id),
        startDate: '2026-11-10',
        endDate: '2026-11-10',
      }),
    ])
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(
      1,
    )
    expect((await allowance.readOwnDayOffBalance(actor)).remainingDays).toBe(0)
  })
  it('does not debit vacations, rejected or cancelled requests', async () => {
    const vacation = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
    })
    await service.reviewLeave(hr, decision(vacation.id))
    const rejected = await service.createLeave(actor, {
      ...input,
      startDate: '2026-11-10',
      endDate: '2026-11-10',
    })
    await service.reviewLeave(hr, {
      ...decision(rejected.id, 'rejected'),
      startDate: '2026-11-10',
      endDate: '2026-11-10',
    })
    const cancelled = await service.createLeave(actor, {
      ...input,
      startDate: '2026-11-11',
      endDate: '2026-11-11',
    })
    await service.cancelLeave(actor, { id: cancelled.id, revision: 0 })
    expect((await allowance.readOwnDayOffBalance(actor)).remainingDays).toBe(3)
  })
  it('resets by company calendar year without writes on reads, and preserves balance when toggled', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-31T19:59:00Z'))
    const initial = await allowance.readOwnDayOffBalance(actor)
    await allowance.adjustEmployeeDayOffBalance(hr, {
      ...initial,
      userId: actor.id,
      annualDays: 6,
      remainingDays: 2,
      reason: 'ბალანსის ცვლილება',
    })
    vi.setSystemTime(new Date('2026-12-31T20:01:00Z'))
    const reset = await allowance.readOwnDayOffBalance(actor)
    expect(reset).toMatchObject({ remainingDays: 6, year: 2027 })
    expect(
      (
        await sql().query(
          'SELECT remaining_days FROM day_off_balance WHERE user_id=$1',
          [actor.id],
        )
      ).rows[0].remaining_days,
    ).toBe(2)
    const policy = await allowance.readDayOffSettings(hr)
    await allowance.saveDayOffSettings(hr, {
      ...policy,
      resetYearly: false,
      reason: 'წლიური განახლების გამორთვა',
    })
    vi.setSystemTime(new Date('2028-01-02T00:00:00Z'))
    expect((await allowance.readOwnDayOffBalance(actor)).remainingDays).toBe(6)
    const balance = await allowance.readOwnDayOffBalance(actor)
    await allowance.adjustEmployeeDayOffBalance(hr, {
      ...balance,
      userId: actor.id,
      remainingDays: 3,
      reason: 'ბალანსის ცვლილება',
    })
    const offPolicy = await allowance.readDayOffSettings(hr)
    await allowance.saveDayOffSettings(hr, {
      ...offPolicy,
      resetYearly: true,
      reason: 'წლიური განახლების ჩართვა',
    })
    expect((await allowance.readOwnDayOffBalance(actor)).remainingDays).toBe(3)
    vi.setSystemTime(new Date('2029-01-02T00:00:00Z'))
    expect((await allowance.readOwnDayOffBalance(actor)).remainingDays).toBe(6)
  })
  it('protects adjustments and policy writes with current permissions, revisions and year', async () => {
    const balance = await allowance.readOwnDayOffBalance(actor)
    const adjustment = {
      ...balance,
      userId: actor.id,
      remainingDays: 5,
      reason: 'ბალანსის ცვლილება',
    }
    await expect(
      allowance.adjustEmployeeDayOffBalance(actor, adjustment),
    ).rejects.toThrow()
    await expect(
      allowance.readEmployeeDayOffBalance(actor, { userId: hr.id }),
    ).rejects.toThrow()
    await expect(
      allowance.adjustEmployeeDayOffBalance(hr, {
        ...adjustment,
        userId: hr.id,
      }),
    ).rejects.toThrow()
    const adminBalance = await allowance.readOwnDayOffBalance(administrator)
    await allowance.adjustEmployeeDayOffBalance(administrator, {
      ...adminBalance,
      userId: administrator.id,
      annualDays: 3,
      remainingDays: 2,
      reason: '',
    })
    expect(
      (await allowance.readOwnDayOffBalance(administrator)).remainingDays,
    ).toBe(2)
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":["leave.allowance.manage.self"]}' WHERE id = $1`,
      [administrator.id],
    )
    await expect(
      allowance.adjustEmployeeDayOffBalance(administrator, {
        ...(await allowance.readOwnDayOffBalance(administrator)),
        userId: administrator.id,
        remainingDays: 1,
      }),
    ).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":[]}' WHERE id = $1`,
      [administrator.id],
    )
    await expect(
      allowance.adjustEmployeeDayOffBalance(hr, {
        ...adjustment,
        remainingDays: -1,
      }),
    ).rejects.toThrow()
    await expect(
      allowance.adjustEmployeeDayOffBalance(hr, {
        ...adjustment,
        year: balance.year - 1,
      }),
    ).rejects.toThrow()
    await allowance.adjustEmployeeDayOffBalance(hr, {
      ...adjustment,
      reason: '',
    })
    expect(
      (
        await sql().query(
          "select reason from day_off_allowance_audit where action = 'adjusted' order by created_at desc limit 1",
        )
      ).rows[0].reason,
    ).toBe('Day off-ისა და შვებულების ლიმიტების განახლება')
    await expect(
      allowance.adjustEmployeeDayOffBalance(hr, adjustment),
    ).rejects.toThrow()
    const policy = await allowance.readDayOffSettings(hr)
    await expect(
      allowance.saveDayOffSettings(actor, {
        ...policy,
        reason: 'წესის ცვლილება',
      }),
    ).rejects.toThrow()
    await allowance.saveDayOffSettings(hr, {
      ...policy,
      defaultDays: 7,
    })
    expect(
      (
        await sql().query(
          "select reason from day_off_allowance_audit where action = 'configured' order by created_at desc limit 1",
        )
      ).rows[0].reason,
    ).toBe('Day off-ისა და შვებულების ლიმიტების ცვლილება')
    await expect(
      allowance.saveDayOffSettings(hr, { ...policy, reason: 'წესის ცვლილება' }),
    ).rejects.toThrow()
    expect((await allowance.readOwnDayOffBalance(actor)).remainingDays).toBe(5)
  })
  it('denies anonymous, missing, suspended, and inactive accounts on direct reads and writes', async () => {
    for (const denied of [null, { ...actor, id: 'missing' }]) {
      await expect(service.createLeave(denied, input)).rejects.toThrow()
      await expect(service.listLeave(denied, {})).rejects.toThrow()
    }
    await sql().query(
      `UPDATE "user" SET access_state = 'suspended' WHERE id = 'vacation-employee'`,
    )
    await expect(service.createLeave(actor, input)).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET access_state = 'active'; UPDATE employee SET status = 'inactive' WHERE user_id = 'vacation-employee'`,
    )
    await expect(service.listLeave(actor, {})).rejects.toThrow()
  })
  it('allows every employee role to request and scopes personal history by trusted identity', async () => {
    for (const subject of [
      actor,
      hr,
      administrator,
      {
        ...actor,
        id: 'vacation-other',
        roles: ['production_specialist'] as const,
      },
      { ...actor, id: 'vacation-supervisor' },
    ])
      await service.createLeave(
        { ...subject, roles: [...subject.roles] },
        { ...input, requesterId: 'vacation-other' },
      )
    expect((await service.listLeave(actor, {})).items).toHaveLength(1)
    expect((await service.listLeave(actor, {})).items[0].requesterId).toBe(
      actor.id,
    )
    expect((await service.listLeave(hr, {}, true)).total).toBe(5)
  })
  it('uses current grants instead of forged or stale actor roles', async () => {
    await expect(
      service.listLeave({ ...actor, roles: ['admin'] }, {}, true),
    ).rejects.toThrow()
    await expect(
      service.listLeave(
        { ...actor, id: 'vacation-supervisor', roles: ['supervisor'] },
        {},
        true,
      ),
    ).rejects.toThrow()
    await sql().query(
      `UPDATE "user" SET permission_overrides = '{"allow":[],"deny":["leave.review"]}' WHERE id = 'vacation-hr'`,
    )
    await expect(service.listLeave(hr, {}, true)).rejects.toThrow()
  })
  it.each(['approved', 'rejected'])(
    'lets HR and administrators decide a request: %s',
    async (action) => {
      const request = await service.createLeave(actor, input)
      await service.reviewLeave(
        action === 'approved' ? hr : administrator,
        decision(request.id, action),
      )
      const item = (await service.listLeave(actor, {})).items[0]
      expect(item.status).toBe(action)
      expect(item.reviewReason).toBe('განხილვის მიზეზი')
      expect(
        (
          await sql().query(
            'select action from leave_audit order by created_at, id',
          )
        ).rows.map((auditRow) => auditRow.action),
      ).toEqual(['created', action])
      await expect(
        service.reviewLeave(hr, decision(request.id, 'modified')),
      ).rejects.toThrow('შეიცვალა')
    },
  )
  it('preserves pending status after date edits, audits original dates, and rejects stale decisions', async () => {
    const request = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
    })
    await service.reviewLeave(hr, {
      ...decision(request.id, 'modified'),
      endDate: '2026-11-12',
    })
    expect((await service.listLeave(actor, {})).items[0]).toMatchObject({
      status: 'pending',
      revision: 1,
      endDate: '2026-11-12',
    })
    const audit = (
      await sql().query(
        `select "before", "after" from leave_audit where action = 'modified'`,
      )
    ).rows[0]
    expect(audit.before.endDate).toBe('2026-11-09')
    expect(audit.after.endDate).toBe('2026-11-12')
    await expect(
      service.reviewLeave(administrator, decision(request.id)),
    ).rejects.toThrow('შეიცვალა')
    await service.reviewLeave(administrator, {
      ...decision(request.id),
      revision: 1,
      endDate: '2026-11-12',
    })
  })
  it('rejects self-review and unauthorized direct review mutations', async () => {
    const request = await service.createLeave(hr, input)
    await expect(service.reviewLeave(hr, decision(request.id))).rejects.toThrow(
      'საკუთარი',
    )
    await expect(
      service.reviewLeave(actor, decision(request.id)),
    ).rejects.toThrow()
    await expect(
      service.reviewLeave(null, decision(request.id)),
    ).rejects.toThrow()
  })
  it('serializes overlapping submissions and competing decisions with one audit per confirmed write', async () => {
    const submissions = await Promise.allSettled([
      service.createLeave(actor, input),
      service.createLeave(actor, input),
    ])
    expect(
      submissions.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1)
    const request = (await service.listLeave(actor, {})).items[0]
    const reviews = await Promise.allSettled([
      service.reviewLeave(hr, decision(request.id)),
      service.reviewLeave(administrator, decision(request.id, 'rejected')),
    ])
    expect(
      reviews.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1)
    expect(
      (await sql().query('select count(*)::int as total from leave_audit'))
        .rows[0].total,
    ).toBe(2)
  })
  it('blocks conflicting date edits and permits a new request after rejection', async () => {
    const first = await service.createLeave(actor, input)
    const second = await service.createLeave(actor, {
      ...input,
      kind: 'vacation',
      startDate: '2026-11-12',
      endDate: '2026-11-12',
    })
    await expect(
      service.reviewLeave(hr, {
        ...decision(second.id, 'modified'),
        startDate: input.startDate,
        endDate: '2026-11-12',
      }),
    ).rejects.toThrow('ემთხვევა')
    await service.reviewLeave(hr, decision(first.id, 'rejected'))
    await expect(service.createLeave(actor, input)).resolves.toHaveProperty(
      'id',
    )
  })
  it('enforces a single day for submissions and reviews using the persisted request type', async () => {
    await expect(
      service.createLeave(actor, { ...input, endDate: '2026-11-10' }),
    ).rejects.toThrow('მხოლოდ ერთი')
    const request = await service.createLeave(actor, input)
    await expect(
      service.reviewLeave(hr, {
        ...decision(request.id),
        kind: 'vacation',
        endDate: '2026-11-10',
      }),
    ).rejects.toThrow('მხოლოდ ერთი')
    await service.reviewLeave(hr, {
      ...decision(request.id, 'modified'),
      startDate: '2026-11-10',
      endDate: '2026-11-10',
    })
    expect((await service.listLeave(actor, {})).items[0]).toMatchObject({
      kind: 'day_off',
      startDate: '2026-11-10',
      endDate: '2026-11-10',
      status: 'pending',
    })
  })
  it('lets the requester cancel an unreviewed request, retains history, and frees the dates', async () => {
    const request = await service.createLeave(actor, input)
    expect((await service.listLeave(actor, {})).items[0].canCancel).toBe(true)
    expect((await service.listLeave(hr, {}, true)).items[0].canCancel).toBe(
      false,
    )
    await service.cancelLeave(actor, { id: request.id, revision: 0 })
    expect(
      (await service.listLeave(actor, { status: 'cancelled' })).items[0],
    ).toMatchObject({
      id: request.id,
      status: 'cancelled',
      canCancel: false,
      revision: 1,
      reviewReason: '',
      reviewerName: null,
    })
    const history = (
      await sql().query(
        `select actor_id, action, "before", "after" from leave_audit where action = 'cancelled'`,
      )
    ).rows[0]
    expect(history).toMatchObject({
      actor_id: actor.id,
      action: 'cancelled',
      before: { status: 'pending' },
      after: { status: 'cancelled' },
    })
    await expect(
      service.cancelLeave(actor, { id: request.id, revision: 1 }),
    ).rejects.toThrow('გაუქმება შეუძლებელია')
    await expect(
      service.reviewLeave(hr, { ...decision(request.id), revision: 1 }),
    ).rejects.toThrow('შეიცვალა')
    await expect(service.createLeave(actor, input)).resolves.toHaveProperty(
      'id',
    )
  })
  it('lets a reviewer cancel an approved unpaid day, frees the date and tells the employee', async () => {
    const request = await service.createLeave(actor, {
      ...input,
      kind: 'unpaid_day_off',
    })
    const cancellation = { id: request.id, revision: 1, reason: 'იმუშავა' }
    // A pending request is decided, not cancelled, by a reviewer.
    await expect(
      service.cancelApprovedLeave(hr, { ...cancellation, revision: 0 }),
    ).rejects.toThrow('შეიცვალა')
    await service.reviewLeave(hr, decision(request.id))
    const canCancel = async (viewer: Actor, review: boolean) =>
      (await service.listLeave(viewer, {}, review)).items[0].canCancel
    expect(await canCancel(administrator, true)).toBe(true)
    expect(await canCancel(actor, false)).toBe(false)
    for (const denied of [null, actor, { ...actor, id: 'vacation-other' }])
      await expect(
        service.cancelApprovedLeave(denied, cancellation),
      ).rejects.toThrow()
    await service.cancelApprovedLeave(administrator, cancellation)
    expect(
      (await service.listLeave(actor, { status: 'cancelled' })).items[0],
    ).toMatchObject({
      status: 'cancelled',
      reviewReason: 'იმუშავა',
      reviewerName: 'ადმინისტრატორი',
      unread: true,
    })
    expect(await canCancel(administrator, true)).toBe(false)
    expect(
      await database!.transaction((tx) =>
        service.readApprovedLeaveForAttendance(tx, actor.id, input.startDate),
      ),
    ).toBeNull()
    expect(
      (
        await sql().query(
          `SELECT actor_id, reason, before->>'status' AS before FROM leave_audit WHERE request_id=$1 AND action='cancelled'`,
          [request.id],
        )
      ).rows,
    ).toEqual([
      { actor_id: administrator.id, reason: 'იმუშავა', before: 'approved' },
    ])
    expect(
      (
        await sql().query(
          'SELECT recipient_id FROM notification WHERE event_key=$1',
          [`leave:${request.id}:2:cancelled`],
        )
      ).rows,
    ).toEqual([{ recipient_id: actor.id }])
    // Unpaid days use no balance, so none is written.
    expect(
      (await sql().query('SELECT count(*)::int AS count FROM day_off_balance'))
        .rows[0].count,
    ).toBe(0)
    await expect(
      service.cancelApprovedLeave(hr, { ...cancellation, revision: 2 }),
    ).rejects.toThrow('შეიცვალა')
    await expect(service.createLeave(actor, input)).resolves.toHaveProperty(
      'id',
    )
  })
  it('returns the used Day off or vacation day exactly once when approval is cancelled', async () => {
    const balance = async () => {
      const view = await allowance.readOwnDayOffBalance(actor)
      return [view.remainingDays, view.vacationRemainingDays]
    }
    const start = await balance()
    for (const [kind, used] of [
      ['day_off', [2, 23]],
      ['vacation', [3, 23]],
    ] as const) {
      const request = await service.createLeave(actor, { ...input, kind })
      await service.reviewLeave(hr, decision(request.id))
      expect(await balance()).toEqual(used)
      const results = await Promise.allSettled(
        [hr, administrator].map((reviewer) =>
          service.cancelApprovedLeave(reviewer, {
            id: request.id,
            revision: 1,
            reason: '',
          }),
        ),
      )
      expect(results.filter((row) => row.status === 'fulfilled')).toHaveLength(
        1,
      )
      expect(await balance()).toEqual(start)
    }
    expect(
      (
        await sql().query(
          `SELECT count(*)::int AS count FROM day_off_allowance_audit WHERE action='returned'`,
        )
      ).rows[0].count,
    ).toBe(2)
  })
  it('returns only the carried-over vacation day after the Day off limit was reset', async () => {
    const request = await service.createLeave(actor, input)
    await service.reviewLeave(hr, decision(request.id))
    await sql().query(
      `UPDATE leave_request SET reviewed_at = reviewed_at - interval '1 year'; UPDATE day_off_balance SET period_year = period_year - 1, vacation_period_year = vacation_period_year - 1`,
    )
    const before = await allowance.readOwnDayOffBalance(actor)
    expect(before.remainingDays).toBe(3)
    await service.cancelApprovedLeave(hr, {
      id: request.id,
      revision: 1,
      reason: '',
    })
    const after = await allowance.readOwnDayOffBalance(actor)
    expect(after.remainingDays).toBe(3)
    expect(after.vacationRemainingDays).toBe(before.vacationRemainingDays + 1)
  })
  it('refuses to cancel longer periods, early leave and a reviewer’s own day', async () => {
    const approve = async (
      requester: Actor,
      reviewer: Actor,
      change: Record<string, string>,
    ) => {
      const data = { ...input, ...change }
      const request = await service.createLeave(requester, data)
      await service.reviewLeave(reviewer, {
        ...decision(request.id),
        startDate: data.startDate,
        endDate: data.endDate,
      })
      return { id: request.id, revision: 1, reason: '' }
    }
    const canCancel = async (viewer: Actor, id: string) =>
      (await service.listLeave(viewer, { requestId: id }, true)).items[0]
        .canCancel
    const long = await approve(actor, hr, {
      kind: 'unpaid_leave',
      endDate: '2026-11-10',
    })
    const early = await approve(actor, hr, {
      kind: 'early_leave',
      leaveTime: '16:00',
      startDate: '2026-11-16',
      endDate: '2026-11-16',
    })
    const ownHr = await approve(hr, administrator, { kind: 'unpaid_day_off' })
    for (const [data, message] of [
      [long, 'ერთდღიანი'],
      [early, 'ადრე წასვლა'],
      [ownHr, 'საკუთარი'],
    ] as const) {
      expect(await canCancel(hr, data.id)).toBe(false)
      await expect(service.cancelApprovedLeave(hr, data)).rejects.toThrow(
        message,
      )
    }
    // Administrators and owners may already shorten their own leave, so they may cancel a day.
    const ownAdmin = await approve(administrator, hr, {
      kind: 'unpaid_day_off',
    })
    expect(await canCancel(administrator, ownAdmin.id)).toBe(true)
    await service.cancelApprovedLeave(administrator, ownAdmin)
    expect((await service.listLeave(administrator, {})).items[0]).toMatchObject(
      { status: 'cancelled', unread: false },
    )
  })
  it('denies anonymous, inactive, other-account and stale cancellation calls', async () => {
    const request = await service.createLeave(actor, input)
    const data = { id: request.id, revision: 0 }
    await expect(service.cancelLeave(null, data)).rejects.toThrow()
    await expect(service.cancelLeave(hr, data)).rejects.toThrow()
    await expect(service.cancelLeave(administrator, data)).rejects.toThrow()
    await expect(
      service.cancelLeave(actor, { ...data, revision: 1 }),
    ).rejects.toThrow('გაუქმება შეუძლებელია')
    await sql().query(
      `UPDATE "user" SET access_state = 'suspended' WHERE id = 'vacation-employee'`,
    )
    await expect(service.cancelLeave(actor, data)).rejects.toThrow()
    expect(
      (await sql().query('select status from leave_request')).rows[0].status,
    ).toBe('pending')
  })
  it.each(['approved', 'rejected', 'modified'])(
    'forbids cancellation after review, including pending date edits: %s',
    async (action) => {
      const request = await service.createLeave(actor, input)
      await service.reviewLeave(hr, {
        ...decision(request.id, action),
        ...(action === 'modified'
          ? { startDate: '2026-11-10', endDate: '2026-11-10' }
          : {}),
      })
      expect((await service.listLeave(actor, {})).items[0].canCancel).toBe(
        false,
      )
      await expect(
        service.cancelLeave(actor, { id: request.id, revision: 1 }),
      ).rejects.toThrow('გაუქმება შეუძლებელია')
    },
  )
  it('serializes cancellation against review so exactly one action and audit wins', async () => {
    const request = await service.createLeave(actor, input)
    const results = await Promise.allSettled([
      service.cancelLeave(actor, { id: request.id, revision: 0 }),
      service.reviewLeave(hr, decision(request.id)),
    ])
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1)
    expect(['approved', 'cancelled']).toContain(
      (await service.listLeave(actor, {})).items[0].status,
    )
    expect(
      (await sql().query('select count(*)::int as total from leave_audit'))
        .rows[0].total,
    ).toBe(2)
  })
  it.each(['approved', 'rejected', 'modified'])(
    'persists reviews and their audits without a description: %s',
    async (action) => {
      const request = await service.createLeave(actor, input)
      await service.reviewLeave(hr, {
        ...decision(request.id, action),
        reason: undefined,
        ...(action === 'modified'
          ? { startDate: '2026-11-10', endDate: '2026-11-10' }
          : {}),
      })
      const result = (await service.listLeave(actor, {})).items[0]
      expect(result).toMatchObject({
        status: action === 'modified' ? 'pending' : action,
        reviewReason: '',
        revision: 1,
        canCancel: false,
      })
      expect(result.reviewerName).toBeTruthy()
      expect(
        (
          await sql().query(
            'select reason from leave_audit where action = $1',
            [action],
          )
        ).rows[0].reason,
      ).toBe('')
    },
  )
  it('applies bounded server pagination, status/search filters, sorting, and matching totals', async () => {
    for (let index = 1; index <= 22; index++) {
      const date = `2026-12-${String(index).padStart(2, '0')}`
      await service.createLeave(actor, {
        ...input,
        startDate: date,
        endDate: date,
        note: index === 22 ? 'საძიებო' : '',
      })
    }
    const first = await service.listLeave(
      hr,
      { sort: 'date-asc', page: 1 },
      true,
    )
    const second = await service.listLeave(
      hr,
      { sort: 'date-asc', page: 2 },
      true,
    )
    expect(first.items).toHaveLength(20)
    expect(second.items).toHaveLength(2)
    expect(first.total).toBe(22)
    expect(second.items[0].startDate).toBe('2026-12-21')
    expect(
      (await service.listLeave(hr, { q: 'საძიებო', status: 'pending' }, true))
        .total,
    ).toBe(1)
    expect((await service.listLeave(hr, { q: '%_' }, true)).total).toBe(0)
    expect(
      (await service.listLeave(hr, { status: 'approved' }, true)).total,
    ).toBe(0)
  })
  it('delivers leave events to current reviewers, respects overrides and records final modified dates once', async () => {
    // Individual allows cannot add leave review to a role without it, so the
    // supervisor becomes a current reviewer through an HR role grant instead.
    await sql().query(
      `DELETE FROM notification; UPDATE "user" SET permission_overrides='{"allow":[],"deny":["leave.review"]}' WHERE id='vacation-hr'; UPDATE "user" SET roles='supervisor,hr_manager' WHERE id='vacation-supervisor'; UPDATE employee SET status='inactive' WHERE user_id='vacation-admin'`,
    )
    const { id } = await service.createLeave(actor, input)
    const notifications = () =>
      sql().query(
        'SELECT recipient_id, title, body, destination, event_key FROM notification ORDER BY created_at, id',
      )
    expect((await notifications()).rows.map((row) => row.recipient_id)).toEqual(
      ['vacation-supervisor'],
    )
    expect((await notifications()).rows[0].destination).toEqual({
      kind: 'leave',
      requestId: id,
      review: true,
    })
    const reviewer = { ...hr, id: 'vacation-supervisor' }
    const change = {
      ...decision(id, 'modified'),
      startDate: '2026-11-10',
      endDate: '2026-11-10',
      reason: '',
    }
    await service.reviewLeave(reviewer, change)
    const employeeNotice = (await notifications()).rows.find(
      (row) => row.recipient_id === actor.id,
    )
    expect(employeeNotice).toMatchObject({
      title: 'Day off-ის თარიღი შეიცვალა',
      body: '10 ნოემბერი, 2026 - 10 ნოემბერი, 2026.',
      destination: { kind: 'leave', requestId: id, review: false },
    })
    await expect(service.reviewLeave(reviewer, change)).rejects.toThrow()
    expect((await notifications()).rows).toHaveLength(2)
  })
  it('rolls back leave data and audit when notification insertion fails', async () => {
    await sql().query(
      `DELETE FROM notification; CREATE FUNCTION fail_leave_notification() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test notification failure'; END $$; CREATE TRIGGER fail_leave_notification BEFORE INSERT ON notification FOR EACH ROW EXECUTE FUNCTION fail_leave_notification()`,
    )
    try {
      await expect(service.createLeave(actor, input)).rejects.toThrow()
    } finally {
      await sql().query(
        'DROP TRIGGER fail_leave_notification ON notification; DROP FUNCTION fail_leave_notification()',
      )
    }
    expect(
      (await sql().query('SELECT count(*)::int AS total FROM leave_request'))
        .rows[0].total,
    ).toBe(0)
    expect(
      (await sql().query('SELECT count(*)::int AS total FROM leave_audit'))
        .rows[0].total,
    ).toBe(0)
    expect(
      (await sql().query('SELECT count(*)::int AS total FROM notification'))
        .rows[0].total,
    ).toBe(0)
  })
  it('excludes the requester from reviewer notifications and records cancellation only once', async () => {
    await sql().query('DELETE FROM notification')
    const { id } = await service.createLeave(hr, input)
    expect(
      (await sql().query('SELECT recipient_id FROM notification')).rows.map(
        (row) => row.recipient_id,
      ),
    ).toEqual(['vacation-admin'])
    await service.cancelLeave(hr, { id, revision: 0 })
    await expect(service.cancelLeave(hr, { id, revision: 0 })).rejects.toThrow()
    expect(
      (await sql().query('SELECT recipient_id FROM notification')).rows.map(
        (row) => row.recipient_id,
      ),
    ).toEqual(['vacation-admin', 'vacation-admin'])
  })

  it.each([false, true])(
    'routes generic sick leave closure notices according to who closed it: reviewer=%s',
    async (byReviewer) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-12T08:00:00Z'))
      const { id } = await service.createLeave(actor, {
        ...input,
        kind: 'sick_leave',
        endDate: null,
        note: 'არ უნდა გავრცელდეს',
      })
      await sql().query('DELETE FROM notification')
      await service.closeSickLeave(byReviewer ? hr : actor, {
        id,
        revision: 0,
        endDate: '2026-11-11',
      })
      const notices = (
        await sql().query(
          'SELECT recipient_id, body, destination FROM notification ORDER BY recipient_id',
        )
      ).rows
      expect(notices.map((row) => row.recipient_id)).toEqual(
        // HR reviews leave; the administrator is only a fallback.
        byReviewer ? [actor.id] : ['vacation-hr'],
      )
      expect(
        notices.every(
          (row) => row.body === '9 ნოემბერი, 2026 - 11 ნოემბერი, 2026.',
        ),
      ).toBe(true)
      expect(
        notices.every((row) => row.destination.review === !byReviewer),
      ).toBe(true)
    },
  )
  it('requires both actionable reviewer grants and excludes explicit management denies', async () => {
    await sql().query(
      `DELETE FROM notification; UPDATE "user" SET permission_overrides='{"allow":["leave.review"],"deny":[]}' WHERE id='vacation-other'; UPDATE "user" SET permission_overrides='{"allow":[],"deny":["manage.access"]}' WHERE id='vacation-hr'`,
    )
    await service.createLeave(actor, input)
    expect(
      (await sql().query('SELECT recipient_id FROM notification')).rows,
    ).toEqual([{ recipient_id: administrator.id }])
    // Both grants as individual allows still cannot expand a production specialist's role.
    await sql().query(
      `DELETE FROM notification; UPDATE "user" SET permission_overrides='{"allow":["leave.review","manage.access"],"deny":[]}' WHERE id='vacation-other'`,
    )
    await service.createLeave(actor, {
      ...input,
      startDate: '2026-11-10',
      endDate: '2026-11-10',
    })
    expect(
      (await sql().query('SELECT recipient_id FROM notification')).rows,
    ).toEqual([{ recipient_id: administrator.id }])
    // A role that grants both makes the account a current reviewer.
    await sql().query(
      `DELETE FROM notification; UPDATE "user" SET roles='hr_manager', permission_overrides='{"allow":[],"deny":[]}' WHERE id='vacation-other'`,
    )
    await service.createLeave(actor, {
      ...input,
      startDate: '2026-11-11',
      endDate: '2026-11-11',
    })
    expect(
      (
        await sql().query(
          'SELECT recipient_id FROM notification ORDER BY recipient_id',
        )
      ).rows,
    ).toEqual([{ recipient_id: 'vacation-other' }])
  })
  it('scopes live leave indicators to reviewers and owners and clears own dots once seen', async () => {
    const { id } = await service.createLeave(actor, input)
    const signal = { topic: 'leave' as const, subjectId: id }
    expect(await service.leaveRealtimeState(hr)).toEqual({
      changed: false,
      hasPendingLeaveRequests: true,
      hasUnreadOwnLeave: false,
    })
    expect(await service.leaveRealtimeState(actor, signal)).toEqual({
      changed: true,
      hasPendingLeaveRequests: false,
      hasUnreadOwnLeave: false,
    })
    // Another employee's stream learns nothing about this request.
    expect(
      await service.leaveRealtimeState(
        { ...actor, id: 'vacation-other' },
        signal,
      ),
    ).toBeNull()
    // A forged admin role in the actor does not replace current grants.
    expect(
      await service.leaveRealtimeState(
        { ...actor, id: 'vacation-other', roles: ['admin'] },
        signal,
      ),
    ).toBeNull()
    const review = await service.listLeave(hr, {}, true)
    expect(review.items.map((item) => item.unread)).toEqual([true])
    // The reviewer's own pending request is not awaiting them.
    await sql().query('DELETE FROM leave_audit; DELETE FROM leave_request')
    const own = await service.createLeave(hr, input)
    expect(
      (await service.leaveRealtimeState(hr))?.hasPendingLeaveRequests,
    ).toBe(false)
    expect(
      (await service.listLeave(administrator, {}, true)).items[0].unread,
    ).toBe(true)
    expect((await service.listLeave(hr, {}, true)).items[0].unread).toBe(false)
    await service.cancelLeave(hr, { id: own.id, revision: 0 })

    const request = await service.createLeave(actor, input)
    await service.reviewLeave(hr, decision(request.id, 'rejected'))
    expect(await service.leaveRealtimeState(actor)).toMatchObject({
      hasUnreadOwnLeave: true,
    })
    expect(
      (await service.leaveRealtimeState(hr))?.hasPendingLeaveRequests,
    ).toBe(false)
    expect((await service.listLeave(actor, {})).items[0]).toMatchObject({
      id: request.id,
      unread: true,
      revision: 1,
    })
    // Receipts are owner-scoped and cannot claim an unseen future revision.
    expect(
      await service.acknowledgeOwnLeave(hr, {
        items: [{ id: request.id, revision: 1 }],
      }),
    ).toEqual({ changed: false })
    expect(
      await service.acknowledgeOwnLeave(actor, {
        items: [{ id: request.id, revision: 2 }],
      }),
    ).toEqual({ changed: false })
    await expect(
      service.acknowledgeOwnLeave(null, {
        items: [{ id: request.id, revision: 1 }],
      }),
    ).rejects.toThrow()
    expect(
      await service.acknowledgeOwnLeave(actor, {
        items: [{ id: request.id, revision: 1 }],
      }),
    ).toEqual({ changed: true })
    expect(
      await service.acknowledgeOwnLeave(actor, {
        items: [{ id: request.id, revision: 1 }],
      }),
    ).toEqual({ changed: false })
    expect(await service.leaveRealtimeState(actor)).toMatchObject({
      hasUnreadOwnLeave: false,
    })
    expect((await service.listLeave(actor, {})).items[0].unread).toBe(false)
    await sql().query(
      `UPDATE "user" SET access_state='suspended' WHERE id='vacation-hr'`,
    )
    expect(await service.leaveRealtimeState(hr)).toBeNull()
  })

  it('keeps a requester-closed sick leave read and marks an HR closure unread', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-12T08:00:00Z'))
    const sick = { ...input, kind: 'sick_leave', endDate: null }
    const first = await service.createLeave(actor, sick)
    await service.reviewLeave(hr, { ...decision(first.id), endDate: null })
    await service.acknowledgeOwnLeave(actor, {
      items: [{ id: first.id, revision: 1 }],
    })
    await service.closeSickLeave(actor, {
      id: first.id,
      revision: 1,
      endDate: '2026-11-10',
    })
    expect(await service.leaveRealtimeState(actor)).toMatchObject({
      hasUnreadOwnLeave: false,
    })
    const second = await service.createLeave(actor, {
      ...sick,
      startDate: '2026-11-11',
    })
    await service.reviewLeave(hr, {
      ...decision(second.id),
      startDate: '2026-11-11',
      endDate: null,
    })
    await service.acknowledgeOwnLeave(actor, {
      items: [{ id: second.id, revision: 1 }],
    })
    await service.closeSickLeave(hr, {
      id: second.id,
      revision: 1,
      endDate: '2026-11-11',
    })
    expect(await service.leaveRealtimeState(actor)).toMatchObject({
      hasUnreadOwnLeave: true,
    })
  })
})
