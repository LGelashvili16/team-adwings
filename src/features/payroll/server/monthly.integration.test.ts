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
import type * as Service from './monthly.service.server'
import type { db as Database } from '#/db'
import type { Actor } from '#/lib/authorization/actor'

vi.mock('@tanstack/react-start/server-only', () => ({}))
const originalUrl = process.env.DATABASE_URL,
  databaseName = `team_adwings_monthly_test_${randomBytes(8).toString('hex')}`
let admin: pg.Client | undefined,
  connection: pg.Client | undefined,
  applicationDatabase: typeof Database | undefined,
  service: typeof Service,
  created = false
const actor: Actor = {
  id: 'monthly-accountant',
  name: 'ბუღალტერი',
  roles: ['accountant'],
  email: null,
  emailVerified: false,
}
const month = '2026-11'
function sql() {
  if (!connection) throw new Error('Isolated local database required')
  return connection
}
const detail = (userId = 'monthly-worker', page = 1) =>
  service.readMonthlyEmployee(actor, { month, userId, page })
const save = (extra: Record<string, unknown> = {}) =>
  service.saveMonthlyAdjustments(actor, {
    month,
    userId: 'monthly-worker',
    expectedVersion: 0,
    requestId: randomUUID(),
    adjustments: [],
    ...extra,
  })
const setDate = (date: string) =>
  vi.setSystemTime(new Date(date + 'T12:00:00+04:00'))
async function salary(
  userId: string,
  version: number,
  effectiveFrom: string,
  kind = 'monthly',
  amount = 100000,
  basis = 'net',
) {
  await sql().query(
    `insert into employee_salary_term(employee_id,version,effective_from,kind,amount_minor,amount_basis,currency,actor_id,reason) select id,$2,$3,$4,$5,$6,'GEL','monthly-accountant','შეთანხმებული ტარიფი' from employee where user_id=$1`,
    [userId, version, effectiveFrom, kind, amount, basis],
  )
}
describe.runIf(process.env.RUN_MONTHLY_DB_TESTS === '1')(
  'simple monthly payroll against PostgreSQL',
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
        .sort())
        await sql().query(
          readFileSync(`drizzle/${file}`, 'utf8').replaceAll(
            '--> statement-breakpoint',
            '',
          ),
        )
      for (const [suffix, role, name] of [
        ['accountant', 'accountant', 'ბუღალტერი'],
        ['worker', 'employee', 'ანა თანამშრომელი'],
        ['other', 'employee', 'ბექა თანამშრომელი'],
        ['hr', 'hr_manager', 'კადრები'],
      ]) {
        const id = `monthly-${suffix}`
        await sql().query(
          `insert into "user"(id,name,email,roles,access_state) values ($1,$2,$3,$4,'active')`,
          [id, name, `${id}@example.invalid`, role],
        )
        await sql().query(
          `insert into employee(user_id,full_name,username,employment_revision) values ($1,$2,$1,1)`,
          [id, name],
        )
      }
      await sql().query(
        `insert into company_schedule(effective_from,timezone,late_grace_minutes,early_departure_grace_minutes) values ('2026-01-01','Asia/Tbilisi',0,0)`,
      )
      process.env.DATABASE_URL = url.toString()
      vi.resetModules()
      applicationDatabase = (await import('#/db')).db
      service = await import('./monthly.service.server')
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-25T12:00:00+04:00'))
    }, 30000)
    beforeEach(async () => {
      setDate('2026-11-25')
      await sql().query(
        'truncate notification,payroll_payment,payroll_monthly_entry,employee_salary_term,employee_employment_period cascade',
      )
      await sql().query(
        `update employee set status='active',employment_revision=1`,
      )
      await sql().query(
        `update "user" set access_state='active', permission_overrides='{"allow":[],"deny":[]}', roles=case when id='monthly-accountant' then 'accountant' when id='monthly-hr' then 'hr_manager' else 'employee' end`,
      )
      await sql().query(
        `insert into employee_employment_period(employee_id,start_date) select id,'2026-01-01' from employee`,
      )
      await salary('monthly-worker', 1, '2026-01-01')
      await salary('monthly-other', 1, '2026-01-01', 'hourly', 12345)
    })
    afterAll(async () => {
      vi.useRealTimers()
      await applicationDatabase?.$client.end()
      await connection?.end()
      process.env.DATABASE_URL = originalUrl
      if (admin) {
        if (created)
          await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`)
        await admin.end()
      }
    })

    it('saves dated lines, lists them and keeps revision history', async () => {
      await save({
        adjustments: [
          { kind: 'bonus', date: '2026-11-05', amountMinor: 1500, reason: '' },
          {
            kind: 'fine',
            date: '2026-11-20',
            amountMinor: 500,
            reason: 'დაგვიანება',
          },
        ],
      })
      const directory = await service.readMonthlyPayroll(actor, { month })
      expect(directory.records).toMatchObject([
        {
          userId: 'monthly-worker',
          version: 1,
          bonusMinor: 1500,
          fineMinor: 500,
          adjustments: [
            { kind: 'bonus', date: '2026-11-05' },
            { kind: 'fine', date: '2026-11-20' },
          ],
          paidAdjustments: null,
        },
      ])
      const view = await detail()
      expect(view.current?.version).toBe(1)
      expect(view.today).toBe('2026-11-25')
      expect(view.adjustmentsSettled).toBe(false)
    })

    it('rejects new undated lines and dates outside the month but keeps legacy undated lines', async () => {
      await expect(
        save({
          adjustments: [{ kind: 'bonus', amountMinor: 100, reason: '' }],
        }),
      ).rejects.toThrow('მიუთითეთ თითოეული ჩანაწერის თარიღი.')
      await expect(
        save({
          adjustments: [
            { kind: 'bonus', date: '2026-12-01', amountMinor: 100, reason: '' },
          ],
        }),
      ).rejects.toThrow()

      // A revision written before dates existed.
      await sql().query(
        `insert into payroll_monthly_entry(employee_id,month,version,status,adjustments,bonus_minor,premium_minor,compensation_minor,fine_minor,base_minor,total_minor,worked_seconds,actor_id,reason,request_id,command_hash,manual_base,base_reason)
         select id,'2026-11-01',1,'draft',$1::jsonb,700,0,0,0,0,700,0,'monthly-accountant','ძველი ჩანაწერი',$2,$3,false,'' from employee where user_id='monthly-worker'`,
        [
          JSON.stringify([
            { kind: 'bonus', amountMinor: 700, reason: 'ძველი' },
          ]),
          randomUUID(),
          'a'.repeat(64),
        ],
      )
      const legacy = { kind: 'bonus', amountMinor: 700, reason: 'ძველი' }
      await save({
        expectedVersion: 1,
        adjustments: [
          legacy,
          { kind: 'premium', date: '2026-11-10', amountMinor: 200, reason: '' },
        ],
      })
      await expect(
        save({
          expectedVersion: 2,
          adjustments: [{ ...legacy, amountMinor: 800 }],
        }),
      ).rejects.toThrow('მიუთითეთ თითოეული ჩანაწერის თარიღი.')
    })

    it('refuses stale versions, self edits and readers without payroll access', async () => {
      const line = {
        kind: 'bonus',
        date: '2026-11-05',
        amountMinor: 100,
        reason: '',
      }
      await save({ adjustments: [line] })
      await expect(save({ adjustments: [line] })).rejects.toThrow(
        'ჩანაწერი უკვე შეიცვალა. ხელახლა გახსენით ფორმა.',
      )
      await expect(
        service.saveMonthlyAdjustments(actor, {
          month,
          userId: actor.id,
          expectedVersion: 0,
          requestId: randomUUID(),
          adjustments: [line],
        }),
      ).rejects.toThrow('საკუთარი ჩანაწერების შეცვლა დაუშვებელია.')
      await expect(
        service.readMonthlyPayroll(
          { ...actor, id: 'monthly-worker', roles: ['employee'] },
          { month },
        ),
      ).rejects.toThrow()
    })

    it('replays a retried request once and protects lines settled by a recorded payment', async () => {
      const data = {
        month,
        userId: 'monthly-worker',
        expectedVersion: 0,
        requestId: randomUUID(),
        adjustments: [
          { kind: 'bonus', date: '2026-11-05', amountMinor: 100, reason: '' },
        ],
      }
      await service.saveMonthlyAdjustments(actor, data)
      await service.saveMonthlyAdjustments(actor, data)
      expect((await detail()).total).toBe(1)

      // A payment recorded before payouts were retired.
      await sql().query(
        `insert into payroll_payment(employee_id,month,stage,base_minor,bonus_minor,premium_minor,compensation_minor,fine_minor,total_minor,paid_on,actor_id,request_id,command_hash)
         select id,'2026-11-01','adjustments',0,100,0,0,0,100,'2026-12-15','monthly-accountant',$1,$2 from employee where user_id='monthly-worker'`,
        [randomUUID(), 'b'.repeat(64)],
      )
      expect((await detail()).adjustmentsSettled).toBe(true)
      await expect(
        save({ expectedVersion: 1, adjustments: [] }),
      ).rejects.toThrow(
        'ამ თვის ჩანაწერები უკვე გაცემულ თანხაშია და აღარ იცვლება.',
      )
    })
  },
)
