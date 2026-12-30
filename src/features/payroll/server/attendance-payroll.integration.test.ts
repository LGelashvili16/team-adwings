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
import type * as RestDayService from './rest-day-policy.service.server'
import type * as AttendancePayrollService from './attendance-payroll.service.server'
import type * as LiveService from './live-payroll.service.server'
import type * as MonthlyService from './monthly.service.server'
import type * as LeaveService from '#/features/leave/server/leave.service.server'
import type { db as Database } from '#/db'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import type { Actor } from '#/lib/authorization/actor'

vi.mock('@tanstack/react-start/server-only', () => ({}))

const originalUrl = process.env.DATABASE_URL
const databaseName = `team_adwings_att_payroll_test_${randomBytes(8).toString('hex')}`

let admin: pg.Client | undefined
let connection: pg.Client | undefined
let applicationDatabase: typeof Database | undefined
let restDayService: typeof RestDayService
let reviewService: typeof AttendancePayrollService
let liveService: typeof LiveService
let monthlyService: typeof MonthlyService
let leaveService: typeof LeaveService
let created = false

/** The employee's live salary row as HR and accountants see it. */
async function liveRow(
  userId: string,
  month = '2026-11',
  period: 'all' | 'first' | 'second' = 'all',
) {
  const directory = await liveService.readLivePayroll(accountantActor, {
    month,
    period,
    q: '',
    onlyFlagged: false,
    page: 1,
  })
  const row = directory.records.find((record) => record.userId === userId)
  if (!row) throw new Error(`Missing live row for ${userId}`)
  return row
}

const hrActor: Actor = {
  id: 'ap-hr',
  name: 'HR მენეჯერი',
  roles: ['hr_manager'],
  email: null,
  emailVerified: false,
}
const accountantActor: Actor = {
  id: 'ap-accountant',
  name: 'ბუღალტერი',
  roles: ['accountant'],
  email: null,
  emailVerified: false,
}
const hourlyActor: Actor = {
  id: 'ap-hourly',
  name: 'დათო საათობრივი',
  roles: ['employee'],
  email: null,
  emailVerified: false,
}
const employeeActor: Actor = {
  id: 'ap-fixed',
  name: 'ფიქსირებული თანამშრომელი',
  roles: ['employee'],
  email: null,
  emailVerified: false,
}

function sql() {
  if (!connection) throw new Error('Isolated local database required')
  return connection
}

async function seedSchedule(userId: string) {
  const days = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    weekday,
    hours: weekday <= 5 ? { start: '10:00', end: '19:00' } : null,
  }))
  await sql().query(
    `insert into employee_schedule_version(employee_id, version, effective_from, days, source, actor_id)
     select id, 1, '2026-01-01', $2::jsonb, 'provisioned', 'ap-hr'
     from employee where user_id = $1`,
    [userId, JSON.stringify(days)],
  )
}

async function seedSession(
  userId: string,
  workDate: string,
  startIso: string,
  endIso: string | null,
  reviewState = 'approved',
) {
  await sql().query(
    `insert into attendance_session(
      employee_id, request_id, work_date, timezone, schedule_effective_from,
      expected_start_at, expected_end_at, started_at, ended_at,
      original_started_at, original_ended_at, review_state
     )
     select id, $2, $3, 'Asia/Tbilisi', '2026-01-01',
            $4::timestamptz, $4::timestamptz, $4::timestamptz, $5::timestamptz,
            $4::timestamptz, $5::timestamptz, $6
     from employee where user_id = $1`,
    [userId, randomUUID(), workDate, startIso, endIso, reviewState],
  )
}

describe.runIf(process.env.RUN_MONTHLY_DB_TESTS === '1')(
  'attendance-based payroll against isolated PostgreSQL',
  () => {
    beforeAll(async () => {
      if (!originalUrl) throw new Error('Local database required')
      const url = new URL(originalUrl)
      if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
        throw new Error('Local database required')
      admin = new pg.Client({
        connectionString: originalUrl,
        connectionTimeoutMillis: 3000,
      })
      await admin.connect()
      await admin.query(`CREATE DATABASE "${databaseName}"`)
      created = true
      url.pathname = `/${databaseName}`
      connection = new pg.Client({ connectionString: url.toString() })
      await connection.connect()
      for (const file of readdirSync('drizzle')
        .filter((f) => /^\d+.*\.sql$/.test(f))
        .sort()) {
        await sql().query(
          readFileSync(`drizzle/${file}`, 'utf8').replaceAll(
            '--> statement-breakpoint',
            '',
          ),
        )
      }
      process.env.DATABASE_URL = url.toString()
      vi.resetModules()
      applicationDatabase = (await import('#/db')).db
      restDayService = await import('./rest-day-policy.service.server')
      reviewService = await import('./attendance-payroll.service.server')
      liveService = await import('./live-payroll.service.server')
      monthlyService = await import('./monthly.service.server')
      leaveService =
        await import('#/features/leave/server/leave.service.server')
    }, 30000)

    afterAll(async () => {
      vi.useRealTimers()
      await applicationDatabase?.$client.end()
      await connection?.end()
      process.env.DATABASE_URL = originalUrl
      if (admin && created) {
        await admin.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1`,
          [databaseName],
        )
        await admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`)
      }
      await admin?.end()
    }, 30000)

    beforeEach(async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-11-26T12:00:00+04:00'))
      await sql().query(
        'truncate payroll_rate_policy, employee_rest_day_policy, payroll_attendance_decision, payroll_payment, payroll_monthly_entry, employee_salary_term, employee_employment_period, employee_schedule_version, attendance_session, leave_request, company_schedule_day, company_schedule, employee, "user" cascade',
      )
      await sql().query(
        `insert into "user"(id, name, email, email_verified, roles, access_state) values
         ('ap-hr', 'HR მენეჯერი', 'hr@test.local', true, 'hr_manager', 'active'),
         ('ap-accountant', 'ბუღალტერი', 'acc@test.local', true, 'accountant', 'active'),
         ('ap-fixed', 'გიორგი ფიქსირებული', 'fixed@test.local', true, 'employee', 'active'),
         ('ap-hourly', 'დათო საათობრივი', 'hourly@test.local', true, 'employee', 'active')`,
      )
      await sql().query(
        `insert into employee(user_id, full_name, status, employment_revision) values
         ('ap-hr', 'HR მენეჯერი', 'active', 1),
         ('ap-accountant', 'ბუღალტერი', 'active', 1),
         ('ap-fixed', 'გიორგი ფიქსირებული', 'active', 1),
         ('ap-hourly', 'დათო საათობრივი', 'active', 1)`,
      )
      await sql().query(
        `insert into company_schedule(effective_from, timezone, late_grace_minutes, early_departure_grace_minutes) values ('2026-01-01', 'Asia/Tbilisi', 0, 0)`,
      )
      for (let d = 1; d <= 7; d++) {
        await sql().query(
          `insert into company_schedule_day(effective_from, weekday, start_time, end_time) values ('2026-01-01', $1, $2, $3)`,
          [d, d <= 5 ? '10:00' : null, d <= 5 ? '19:00' : null],
        )
      }
      for (const uid of ['ap-fixed', 'ap-hourly']) {
        await sql().query(
          `insert into employee_employment_period(employee_id, start_date, end_date)
           select id, '2026-01-01', null from employee where user_id = $1`,
          [uid],
        )
        await seedSchedule(uid)
      }
      await sql().query(
        `insert into employee_salary_term(employee_id, version, effective_from, kind, amount_minor, amount_basis, currency, actor_id, reason)
         select id, 1, '2026-01-01', 'monthly', 210000, 'net', 'GEL', 'ap-accountant', 'შეთანხმებული ხელფასი' from employee where user_id = 'ap-fixed'`,
      )
      await sql().query(
        `insert into employee_salary_term(employee_id, version, effective_from, kind, amount_minor, amount_basis, currency, actor_id, reason)
         select id, 1, '2026-01-01', 'hourly', 2000, 'net', 'GEL', 'ap-accountant', 'საათობრივი ტარიფი' from employee where user_id = 'ap-hourly'`,
      )
    })

    it('enforces rest-day policy defaults, effective dates, self-edit block, and permission boundaries', async () => {
      const initial = await restDayService.readEmployeeRestDayPolicy(hrActor, {
        userId: 'ap-fixed',
        page: 1,
      })
      expect(initial.current.restDayClockInAllowed).toBe(true)
      expect(initial.current.autoRestDayBonusEnabled).toBe(false)
      expect(initial.canEdit).toBe(true)

      const accView = await restDayService.readEmployeeRestDayPolicy(
        accountantActor,
        { userId: 'ap-fixed', page: 1 },
      )
      expect(accView.canEdit).toBe(false)

      await expect(
        restDayService.saveEmployeeRestDayPolicy(accountantActor, {
          userId: 'ap-fixed',
          expectedVersion: 0,
          effectiveFrom: '2026-11-01',
          restDayClockInAllowed: true,
          autoRestDayBonusEnabled: true,
        }),
      ).rejects.toThrow()

      await expect(
        restDayService.saveEmployeeRestDayPolicy(hrActor, {
          userId: 'ap-hr',
          expectedVersion: 0,
          effectiveFrom: '2026-11-01',
          restDayClockInAllowed: false,
          autoRestDayBonusEnabled: true,
        }),
      ).rejects.toThrow('საკუთარი')

      await expect(
        restDayService.readEmployeeRestDayPolicy(employeeActor, {
          userId: 'ap-fixed',
          page: 1,
        }),
      ).rejects.toThrow()

      const saved = await restDayService.saveEmployeeRestDayPolicy(hrActor, {
        userId: 'ap-fixed',
        expectedVersion: 0,
        effectiveFrom: '2026-11-01',
        restDayClockInAllowed: false,
        autoRestDayBonusEnabled: true,
        reason: 'ჩართულია დასვენების დღის ბონუსი',
      })
      expect(saved.version).toBe(1)

      const updated = await restDayService.readEmployeeRestDayPolicy(hrActor, {
        userId: 'ap-fixed',
        page: 1,
      })
      expect(updated.salaryKind).toBe('monthly')
      expect(updated.current.restDayClockInAllowed).toBe(false)
      expect(updated.current.autoRestDayBonusEnabled).toBe(true)
      expect(updated.history).toHaveLength(1)

      // Hourly employee cannot enable the fixed-salary rest-day bonus switch (they always get +30% automatically)
      const hourlyPolicy = await restDayService.readEmployeeRestDayPolicy(
        hrActor,
        { userId: 'ap-hourly', page: 1 },
      )
      expect(hourlyPolicy.salaryKind).toBe('hourly')
      await expect(
        restDayService.saveEmployeeRestDayPolicy(hrActor, {
          userId: 'ap-hourly',
          expectedVersion: 0,
          effectiveFrom: '2026-11-01',
          restDayClockInAllowed: true,
          autoRestDayBonusEnabled: true,
        }),
      ).rejects.toThrow('მხოლოდ ფიქსირებული')
    })

    it('suggests a fixed rest-day bonus that HR pays only by converting it into a manual line', async () => {
      await restDayService.saveEmployeeRestDayPolicy(hrActor, {
        userId: 'ap-fixed',
        expectedVersion: 0,
        effectiveFrom: '2026-11-01',
        restDayClockInAllowed: true,
        autoRestDayBonusEnabled: true,
      })

      // Saturday 2026-11-21 short 2-hour session -> 2100 GEL / 21 weekdays * 1.30 = 130.00 GEL + short_rest_day_session flag
      await seedSession(
        'ap-fixed',
        '2026-11-21',
        '2026-11-21T10:00:00+04:00',
        '2026-11-21T12:00:00+04:00',
      )

      // The suggested bonus counts in no total.
      const before = await liveRow('ap-fixed')
      expect(before.needsReviewCount).toBeGreaterThan(0)
      expect(before.totalMinor).toBe(before.salaryMinor)

      const detail = await reviewService.readEmployeeAttendancePayrollDetail(
        hrActor,
        { month: '2026-11', userId: 'ap-fixed' },
      )
      const bonusItem = detail.items.find(
        (i) => i.itemKind === 'fixed_rest_day_bonus',
      )!
      expect(bonusItem.calculatedAmountMinor).toBe(13000)
      expect(bonusItem.flags).toContain('short_rest_day_session')

      const decide = (
        action: 'overridden' | 'converted',
        expectedVersion: number,
      ) =>
        reviewService.saveAttendancePayrollDecision(hrActor, {
          month: '2026-11',
          userId: 'ap-fixed',
          itemKey: bonusItem.itemKey,
          itemKind: bonusItem.itemKind,
          expectedVersion,
          sourceHash: bonusItem.sourceHash,
          action,
          overrideAmountMinor: 9500,
          lineKind: 'bonus',
          note: 'დასვენების დღეს მუშაობა',
          reason: '2 საათიანი ვიზიტის ანაზღაურება',
          requestId: randomUUID(),
        })
      // An automatic amount can no longer be approved or adjusted into pay.
      await expect(decide('overridden', 0)).rejects.toThrow(
        'ავტომატური თანხა ხელფასში აღარ ითვლება',
      )

      // HR pays 95.00 GEL as an ordinary bonus line dated on the rest day.
      await decide('converted', 0)
      const after = await liveRow('ap-fixed')
      expect(after.adjustments.bonusMinor).toBe(9500)
      expect(after.totalMinor).toBe((after.salaryMinor ?? 0) + 9500)
      expect(after.salaryMinor).toBe(before.salaryMinor)
      const lines = (
        await sql().query<{ adjustments: unknown }>(
          `select e.adjustments from payroll_monthly_entry e
             join employee m on m.id = e.employee_id
            where m.user_id = 'ap-fixed' order by e.version desc limit 1`,
        )
      ).rows[0]?.adjustments
      expect(lines).toEqual([
        {
          kind: 'bonus',
          date: '2026-11-21',
          amountMinor: 9500,
          reason: 'დასვენების დღეს მუშაობა',
        },
      ])
      // The same suggestion cannot be paid twice.
      await expect(decide('converted', 1)).rejects.toThrow(
        'უკვე დაემატა ბონუსად',
      )

      // The employee sees the same total: the salary plus the bonus line, and the extra hours.
      const own = await liveService.readMyLivePayroll(employeeActor, {
        month: '2026-11',
      })
      expect(own.salaryMinor).toBe(after.salaryMinor)
      expect(own.totalMinor).toBe(after.totalMinor)
      expect(own.adjustments.bonusMinor).toBe(9500)
      expect(own.extraWorkedSeconds).toBe(7200)
      const saturday = own.days.find((day) => day.date === '2026-11-21')
      expect(saturday).toMatchObject({
        restDayAmountMinor: 0,
        earnedMinor: 0,
        extraWorkedSeconds: 7200,
      })
    })

    it('decides several waiting items together with one reason, all or nothing', async () => {
      await restDayService.saveEmployeeRestDayPolicy(hrActor, {
        userId: 'ap-fixed',
        expectedVersion: 0,
        effectiveFrom: '2026-11-01',
        restDayClockInAllowed: true,
        autoRestDayBonusEnabled: true,
      })
      // Saturday and Sunday sessions: two waiting rest-day bonus suggestions.
      await seedSession(
        'ap-fixed',
        '2026-11-21',
        '2026-11-21T10:00:00+04:00',
        '2026-11-21T12:00:00+04:00',
      )
      await seedSession(
        'ap-fixed',
        '2026-11-22',
        '2026-11-22T10:00:00+04:00',
        '2026-11-22T12:00:00+04:00',
      )
      const read = () =>
        reviewService.readEmployeeAttendancePayrollDetail(hrActor, {
          month: '2026-11',
          userId: 'ap-fixed',
        })
      const bonuses = (await read()).items.filter(
        (item) => item.itemKind === 'fixed_rest_day_bonus',
      )
      expect(bonuses).toHaveLength(2)
      const items = bonuses.map((item) => ({
        itemKey: item.itemKey,
        itemKind: item.itemKind,
        expectedVersion: 0,
        sourceHash: item.sourceHash,
        requestId: randomUUID(),
      }))
      const bulk = (choice: 'confirm' | 'decline') =>
        reviewService.saveAttendancePayrollBulkDecision(hrActor, {
          month: '2026-11',
          userId: 'ap-fixed',
          choice,
          reason: 'დასვენების დღეებში მოკლე ვიზიტები',
          items,
        })

      // A fixed-salary extra is paid only with an amount, so it cannot be confirmed in bulk, and
      // the failed batch leaves both items waiting.
      await expect(bulk('confirm')).rejects.toThrow('ცალკე გადაწყვეტილება')
      expect(
        (await read()).items
          .filter((item) => item.itemKind === 'fixed_rest_day_bonus')
          .every((item) => item.reviewStatus === 'needs_review'),
      ).toBe(true)

      await expect(bulk('decline')).resolves.toEqual({ decided: 2 })
      // The same batch sent again is recognised and records nothing twice.
      await expect(bulk('decline')).resolves.toEqual({ decided: 2 })

      const decided = (await read()).items.filter(
        (item) => item.itemKind === 'fixed_rest_day_bonus',
      )
      for (const item of decided) {
        expect(item.reviewStatus).toBe('voided')
        expect(item.decision).toMatchObject({
          action: 'voided',
          version: 1,
          reason: 'დასვენების დღეებში მოკლე ვიზიტები',
        })
      }

      // Nobody decides their own pay, in bulk either.
      await expect(
        reviewService.saveAttendancePayrollBulkDecision(employeeActor, {
          month: '2026-11',
          userId: 'ap-fixed',
          choice: 'decline',
          reason: 'საკუთარი ჩანაწერები',
          items: items.map((item) => ({ ...item, requestId: randomUUID() })),
        }),
      ).rejects.toThrow()
    })

    it('prices an hour-based rest-day bonus from stored rules and pays it once HR converts it', async () => {
      // A saved company rule switches November to per-hour rest-day pricing. It keeps the stored
      // shape used before 2026-12-10, with a flat GPS percent, which must still read correctly.
      await sql().query(
        `insert into payroll_rate_policy(version, effective_month, rules, actor_id, reason)
         values (1, '2026-11-01', $1::jsonb, 'ap-accountant', 'საათობრივი ბონუსი')`,
        [
          JSON.stringify({
            bands: {
              daytimeStart: '10:00',
              eveningStart: '21:00',
              nightStart: '00:00',
            },
            eveningPercent: 110,
            nightPercent: 130,
            hourlyRestDayPercent: 130,
            fixedRestDayBonusPercent: 130,
            fixedRestDayBasis: 'hour',
            gpsPercent: 130,
            gpsAllowanceMinutes: 20,
            daytimeAllowanceMinutes: 120,
            shortRestDayMinutes: 240,
          }),
        ],
      )
      await restDayService.saveEmployeeRestDayPolicy(hrActor, {
        userId: 'ap-fixed',
        expectedVersion: 0,
        effectiveFrom: '2026-11-01',
        restDayClockInAllowed: true,
        autoRestDayBonusEnabled: true,
      })
      // Friday night into Saturday, then Saturday night into Sunday: both cross local midnight.
      await seedSession(
        'ap-fixed',
        '2026-11-20',
        '2026-11-20T22:00:00+04:00',
        '2026-11-21T03:00:00+04:00',
      )
      await seedSession(
        'ap-fixed',
        '2026-11-21',
        '2026-11-21T20:00:00+04:00',
        '2026-11-22T01:00:00+04:00',
      )

      const detail = await reviewService.readEmployeeAttendancePayrollDetail(
        hrActor,
        { month: '2026-11', userId: 'ap-fixed' },
      )
      expect(detail.rates.fixedRestDayBasis).toBe('hour')
      const bonuses = detail.items.filter(
        (item) => item.itemKind === 'fixed_rest_day_bonus',
      )
      const byDate = new Map(bonuses.map((item) => [item.date, item]))
      // 2,100 GEL over 21 x 9 scheduled hours = 11.11 GEL/h. Saturday 3h + 4h = 101.10 GEL.
      expect(byDate.get('2026-11-21')).toMatchObject({
        calculatedSeconds: 7 * 3600,
        calculatedAmountMinor: 10110,
        effectiveAmountMinor: 0,
        reviewStatus: 'needs_review',
      })
      // Sunday 00:00-01:00 = 14.44 GEL.
      expect(byDate.get('2026-11-22')).toMatchObject({
        calculatedSeconds: 3600,
        calculatedAmountMinor: 1444,
        effectiveAmountMinor: 0,
      })

      const held = await liveRow('ap-fixed')
      expect(held.needsReviewCount).toBeGreaterThan(0)
      expect(held.totalMinor).toBe(held.salaryMinor)

      for (const item of bonuses) {
        await reviewService.saveAttendancePayrollDecision(hrActor, {
          month: '2026-11',
          userId: 'ap-fixed',
          itemKey: item.itemKey,
          itemKind: item.itemKind,
          expectedVersion: 0,
          sourceHash: item.sourceHash,
          action: 'converted',
          overrideAmountMinor: item.calculatedAmountMinor ?? 0,
          lineKind: 'premium',
          note: 'დასვენების დღის საათები',
          reason: 'დასვენების დღის საათები შემოწმდა',
          requestId: randomUUID(),
        })
      }

      const converted = await liveRow('ap-fixed')
      expect(converted.adjustments.premiumMinor).toBe(10110 + 1444)
      expect(converted.needsReviewCount).toBe(held.needsReviewCount - 2)
    })

    it('takes an unpaid day from request to salary, warns when it was worked and pays it once cancelled', async () => {
      const date = '2026-11-10'
      const salary = async (userId = 'ap-fixed') =>
        (await liveRow(userId)).salaryMinor
      const warning = async () =>
        (
          await reviewService.readEmployeeAttendancePayrollDetail(hrActor, {
            month: '2026-11',
            userId: 'ap-fixed',
          })
        ).items.find((item) => item.itemKind === 'worked_unpaid_day')
      const request = async (requester: Actor) => {
        const saved = await leaveService.createLeave(requester, {
          kind: 'unpaid_day_off',
          startDate: date,
          endDate: date,
          note: '',
        })
        return saved.id
      }
      const approve = (id: string) =>
        leaveService.reviewLeave(hrActor, {
          id,
          revision: 0,
          action: 'approved',
          startDate: date,
          endDate: date,
          reason: '',
        })

      // 2100 GEL over 21 working days: a pending request costs nothing, an approved one 100 GEL.
      const id = await request(employeeActor)
      expect(await salary()).toBe(210000)
      await approve(id)
      expect(await salary()).toBe(200000)
      expect(await warning()).toBeUndefined()

      await seedSession(
        'ap-fixed',
        date,
        `${date}T10:00:00+04:00`,
        `${date}T19:00:00+04:00`,
      )
      const item = await warning()
      expect(item).toMatchObject({ date, reviewStatus: 'needs_review' })
      expect(await salary()).toBe(200000)

      // Resolving keeps the day unpaid; only cancelling the request pays it again.
      await reviewService.saveAttendancePayrollDecision(hrActor, {
        month: '2026-11',
        userId: 'ap-fixed',
        itemKey: item!.itemKey,
        itemKind: item!.itemKind,
        expectedVersion: 0,
        sourceHash: item!.sourceHash,
        action: 'resolved',
        note: '',
        reason: '',
        requestId: randomUUID(),
      })
      expect((await warning())?.reviewStatus).toBe('resolved')
      expect(await salary()).toBe(200000)
      await leaveService.cancelApprovedLeave(hrActor, {
        id,
        revision: 1,
        reason: '',
      })
      expect(await warning()).toBeUndefined()
      expect(await salary()).toBe(210000)
      const own = await liveService.readMyLivePayroll(employeeActor, {
        month: '2026-11',
      })
      expect(own).toMatchObject({ salaryMinor: 210000, unpaidLeaveDays: 0 })

      // Hourly pay only ever follows the worked hours.
      await seedSession(
        'ap-hourly',
        '2026-11-11',
        '2026-11-11T10:00:00+04:00',
        '2026-11-11T19:00:00+04:00',
      )
      const hourly = await salary('ap-hourly')
      await approve(await request(hourlyActor))
      expect(await salary('ap-hourly')).toBe(hourly)
    })

    it('calculates hourly time bands and overnight splits into the first half and the whole month', async () => {
      // First half: 2026-11-10 (Tue) 10:00-21:00 = 11h @ 20 GEL = 220.00 GEL
      await seedSession(
        'ap-hourly',
        '2026-11-10',
        '2026-11-10T10:00:00+04:00',
        '2026-11-10T21:00:00+04:00',
      )
      // Second half: 2026-11-18 20:00 -> 2026-11-19 01:00 = 20 + 66 + 26 = 112.00 GEL
      await seedSession(
        'ap-hourly',
        '2026-11-18',
        '2026-11-18T20:00:00+04:00',
        '2026-11-19T01:00:00+04:00',
      )

      expect((await liveRow('ap-hourly', '2026-11', 'first')).salaryMinor).toBe(
        22000,
      )
      expect(
        (await liveRow('ap-hourly', '2026-11', 'second')).salaryMinor,
      ).toBe(11200)
      // Whole month = 220 + 112 = 332.00 GEL
      expect((await liveRow('ap-hourly')).salaryMinor).toBe(33200)
    })

    it('shows an employee only their own live month with dated lines and worked days', async () => {
      await seedSession(
        'ap-hourly',
        '2026-11-10',
        '2026-11-10T10:00:00+04:00',
        '2026-11-10T21:00:00+04:00',
      )
      await seedSession(
        'ap-fixed',
        '2026-11-11',
        '2026-11-11T10:00:00+04:00',
        '2026-11-11T19:00:00+04:00',
      )
      await monthlyService.saveMonthlyAdjustments(accountantActor, {
        month: '2026-11',
        userId: 'ap-hourly',
        expectedVersion: 0,
        requestId: randomUUID(),
        adjustments: [
          {
            kind: 'fine',
            date: '2026-11-20',
            amountMinor: 1500,
            reason: 'დაგვიანება',
          },
          { kind: 'bonus', date: '2026-11-05', amountMinor: 5000, reason: '' },
        ],
      })

      const month = await liveService.readMyLivePayroll(hourlyActor, {})
      expect(month).toMatchObject({
        month: '2026-11',
        inProgress: true,
        final: false,
        salaryKind: 'hourly',
        salaryMinor: 22000,
        hourlyPayableSeconds: 11 * 3600,
        totalMinor: 22000 + 5000 - 1500,
      })
      // Individual lines stay with HR; the employee gets only the totals.
      expect(month).not.toHaveProperty('lines')
      // Only the employee's own day appears; the colleague's session on the 11th does not.
      expect(month.days.map((day) => day.date)).toEqual(['2026-11-10'])
      expect(month.days[0]).not.toHaveProperty('gpsVisits')

      const secondHalf = await liveService.readMyLivePayroll(hourlyActor, {
        period: 'second',
      })
      expect(secondHalf.salaryMinor).toBe(0)
      expect(secondHalf.adjustments.fineMinor).toBe(1500)

      await expect(
        liveService.readMyLivePayroll(hourlyActor, { month: '2026-12' }),
      ).rejects.toThrow('მომავალი თვის')
      await expect(liveService.readMyLivePayroll(null, {})).rejects.toThrow()
      // The subject comes only from the session; extra fields are refused.
      await expect(
        liveService.readMyLivePayroll(hourlyActor, { userId: 'ap-fixed' }),
      ).rejects.toThrow()

      await sql().query(
        `update "user" set access_state = 'suspended' where id = 'ap-hourly'`,
      )
      await expect(
        liveService.readMyLivePayroll(hourlyActor, {}),
      ).rejects.toThrow()
    })

    it('exports every matching live row only to payroll readers, with the same amounts as the table', async () => {
      await seedSession(
        'ap-hourly',
        '2026-11-10',
        '2026-11-10T10:00:00+04:00',
        '2026-11-10T21:00:00+04:00',
      )
      await monthlyService.saveMonthlyAdjustments(accountantActor, {
        month: '2026-11',
        userId: 'ap-hourly',
        expectedVersion: 0,
        requestId: randomUUID(),
        adjustments: [
          { kind: 'bonus', date: '2026-11-20', amountMinor: 5000, reason: '' },
        ],
      })

      const firstHalf = await liveService.readLivePayrollExport(
        accountantActor,
        { month: '2026-11', period: 'first', q: '', onlyFlagged: false },
      )
      expect(firstHalf).toMatchObject({
        month: '2026-11',
        period: 'first',
        inProgress: true,
        exportedOn: '2026-11-26',
      })
      const table = await liveService.readLivePayroll(accountantActor, {
        month: '2026-11',
        period: 'first',
        q: '',
        onlyFlagged: false,
        page: 1,
      })
      expect(firstHalf.rows).toEqual(table.records)
      const hourly = firstHalf.rows.find((row) => row.userId === 'ap-hourly')
      // The bonus is dated in the second half, so the first-half file leaves it out.
      expect(hourly?.adjustments.bonusMinor).toBe(0)
      const secondHalf = await liveService.readLivePayrollExport(
        accountantActor,
        { month: '2026-11', period: 'second', q: 'დათო', onlyFlagged: false },
      )
      expect(secondHalf.rows.map((row) => row.userId)).toEqual(['ap-hourly'])
      expect(secondHalf.rows[0].adjustments.bonusMinor).toBe(5000)

      // An attendance-only reviewer may open the table but never the file with bonuses and fines.
      await sql().query(
        `update "user" set permission_overrides = $1 where id = 'ap-hr'`,
        [JSON.stringify({ allow: [], deny: ['payroll.read.all'] })],
      )
      await expect(
        liveService.readLivePayroll(hrActor, {
          month: '2026-11',
          period: 'all',
          q: '',
          onlyFlagged: false,
          page: 1,
        }),
      ).resolves.toMatchObject({ canReadPayroll: false })
      await expect(
        liveService.readLivePayrollExport(hrActor, {
          month: '2026-11',
          period: 'all',
          q: '',
          onlyFlagged: false,
        }),
      ).rejects.toThrow(new AuthorizationError().message)
      await expect(
        liveService.readLivePayrollExport(hourlyActor, {
          month: '2026-11',
          period: 'all',
          q: '',
          onlyFlagged: false,
        }),
      ).rejects.toThrow(new AuthorizationError().message)
      await expect(
        liveService.readLivePayrollExport(null, { month: '2026-11' }),
      ).rejects.toThrow(new AuthorizationError().message)
    })

    it('blocks self rest-day clock-in on the server when restDayClockInAllowed is OFF', async () => {
      await sql().query(
        `insert into attendance_security_policy(id, passkey_required) values (1, false) on conflict do nothing;
         insert into attendance_device(user_id, token_hash, name, state) values ('ap-fixed', 'ap-fixed', 'ტესტის ბრაუზერი', 'approved') on conflict do nothing;`,
      )
      // Saturday 2026-11-21 is a configured rest day
      vi.setSystemTime(new Date('2026-11-21T11:00:00+04:00'))
      await restDayService.saveEmployeeRestDayPolicy(hrActor, {
        userId: 'ap-fixed',
        expectedVersion: 0,
        effectiveFrom: '2026-11-01',
        restDayClockInAllowed: false,
        autoRestDayBonusEnabled: false,
      })

      const attendanceService =
        await import('#/features/attendance/server/attendance.service.server')
      const overview =
        await attendanceService.getAttendanceOverview(employeeActor)
      expect(overview.workday.kind).toBe('day_off')
      expect(overview.restDayClockInAllowed).toBe(false)

      await expect(
        attendanceService.checkIn(
          employeeActor,
          {
            requestId: randomUUID(),
            expectedLastSessionId: null,
            confirmedNonWorkingDate: '2026-11-21',
          },
          {
            userId: employeeActor.id,
            tokenHash: employeeActor.id,
            sessionHash: employeeActor.id,
            ip: '127.0.0.1',
          },
        ),
      ).rejects.toThrow('გამორთულია')
    })

    it('auto-prorates Fixed -> Hourly and Hourly -> Fixed transitions on Dec 9 in the whole month and each half', async () => {
      vi.setSystemTime(new Date('2026-12-28T12:00:00+04:00'))

      // Set Fixed 2,300 GEL -> Hourly 20 GEL on 2026-12-09 for ap-fixed
      await sql().query(
        `update employee_salary_term set amount_minor = 230000 where employee_id = (select id from employee where user_id = 'ap-fixed')`,
      )
      await sql().query(
        `insert into employee_salary_term(employee_id, version, effective_from, kind, amount_minor, amount_basis, currency, actor_id, reason)
         select id, 2, '2026-12-09', 'hourly', 2000, 'net', 'GEL', 'ap-accountant', 'საათობრივზე გადასვლა' from employee where user_id = 'ap-fixed'`,
      )

      // Set Hourly 20 GEL -> Fixed 2,300 GEL on 2026-12-09 for ap-hourly
      await sql().query(
        `insert into employee_salary_term(employee_id, version, effective_from, kind, amount_minor, amount_basis, currency, actor_id, reason)
         select id, 2, '2026-12-09', 'monthly', 230000, 'net', 'GEL', 'ap-accountant', 'ფიქსირებულზე გადასვლა' from employee where user_id = 'ap-hourly'`,
      )

      // ap-fixed attends all 6 fixed scheduled days (Dec 1-4, 7-8) + hourly sessions Dec 10 (8h = 160 GEL) and Dec 18 (8h = 160 GEL)
      for (const d of [
        '2026-12-01',
        '2026-12-02',
        '2026-12-03',
        '2026-12-04',
        '2026-12-07',
        '2026-12-08',
      ]) {
        await seedSession(
          'ap-fixed',
          d,
          `${d}T10:00:00+04:00`,
          `${d}T19:00:00+04:00`,
        )
      }
      await seedSession(
        'ap-fixed',
        '2026-12-10',
        '2026-12-10T10:00:00+04:00',
        '2026-12-10T18:00:00+04:00',
      )
      await seedSession(
        'ap-fixed',
        '2026-12-18',
        '2026-12-18T10:00:00+04:00',
        '2026-12-18T18:00:00+04:00',
      )

      // ap-hourly works 8h on Dec 3 (160 GEL) and attends all past fixed scheduled days Dec 9-25
      await seedSession(
        'ap-hourly',
        '2026-12-03',
        '2026-12-03T10:00:00+04:00',
        '2026-12-03T18:00:00+04:00',
      )
      for (const d of [
        '2026-12-09',
        '2026-12-10',
        '2026-12-11',
        '2026-12-14',
        '2026-12-15',
        '2026-12-16',
        '2026-12-17',
        '2026-12-18',
        '2026-12-21',
        '2026-12-22',
        '2026-12-23',
        '2026-12-24',
        '2026-12-25',
      ]) {
        await seedSession(
          'ap-hourly',
          d,
          `${d}T10:00:00+04:00`,
          `${d}T19:00:00+04:00`,
        )
      }

      // Whole month: ap-fixed = 600 + 320 = 920 GEL, ap-hourly = 160 + 1700 = 1860 GEL
      const fixedRow = await liveRow('ap-fixed', '2026-12')
      const hourlyRow = await liveRow('ap-hourly', '2026-12')
      expect(fixedRow.hasMixedSalaryKinds).toBe(true)
      expect(fixedRow.salaryMinor).toBe(92000)
      expect(fixedRow.breakdown.fixedBaseNeedsConfirmation).toBe(false)
      expect(hourlyRow.hasMixedSalaryKinds).toBe(true)
      expect(hourlyRow.salaryMinor).toBe(186000)

      // Dec 1-15: ap-fixed 600 fixed + 160 hourly = 760 GEL; ap-hourly 160 hourly + 500 fixed (5/23) = 660 GEL
      expect((await liveRow('ap-fixed', '2026-12', 'first')).salaryMinor).toBe(
        76000,
      )
      expect((await liveRow('ap-hourly', '2026-12', 'first')).salaryMinor).toBe(
        66000,
      )
      // Dec 16-31: the remainders, 160 GEL and 1,200 GEL.
      expect((await liveRow('ap-fixed', '2026-12', 'second')).salaryMinor).toBe(
        16000,
      )
      expect(
        (await liveRow('ap-hourly', '2026-12', 'second')).salaryMinor,
      ).toBe(120000)
    })
  },
)
