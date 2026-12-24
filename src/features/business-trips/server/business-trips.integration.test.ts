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
import type * as TripService from './business-trips.service.server'
import type * as Presence from './business-trip-presence.server'
import type * as LiveService from '#/features/payroll/server/live-payroll.service.server'
import type { db as Database } from '#/db'
import type { Actor } from '#/lib/authorization/actor'

vi.mock('@tanstack/react-start/server-only', () => ({}))

const originalUrl = process.env.DATABASE_URL
const originalOsrm = process.env.ROUTING_OSRM_URL
const originalGeoapify = process.env.GEOAPIFY_API_KEY
const databaseName = `team_adwings_trip_test_${randomBytes(8).toString('hex')}`

let admin: pg.Client | undefined
let connection: pg.Client | undefined
let applicationDatabase: typeof Database | undefined
let trips: typeof TripService
let presence: typeof Presence
let live: typeof LiveService
let created = false

const actor = (id: string, roles: Actor['roles']): Actor => ({
  id,
  name: id,
  roles,
  email: null,
  emailVerified: false,
})
// The service modules are loaded again after the database switch, so the error class differs.
const forbidden = { name: 'AuthorizationError', code: 'FORBIDDEN' }
const hr = actor('bt-hr', ['hr_manager'])
const accountant = actor('bt-accountant', ['accountant'])
const worker = actor('bt-hourly', ['employee'])

function sql() {
  if (!connection) throw new Error('Isolated local database required')
  return connection
}

async function employeeId(userId: string) {
  const result = await sql().query<{ id: string }>(
    'select id from employee where user_id = $1',
    [userId],
  )
  return result.rows[0].id
}

/** Kutaisi from 8 January, Batumi from 9 January, back on 10 January 2027. */
async function tripInput(
  members: Array<{ userId: string; startDate?: string; endDate?: string }>,
  overrides: Partial<{
    title: string
    dailyAllowance: string
    origin:
      | { kind: 'office' }
      | { kind: 'custom'; label: string; latitude: number; longitude: number }
  }> = {},
) {
  return {
    trip: {
      title: overrides.title ?? 'დასავლეთის ობიექტები',
      startDate: '2027-01-08',
      endDate: '2027-01-10',
      dailyAllowance: overrides.dailyAllowance ?? '30',
      origin: overrides.origin ?? { kind: 'office' as const },
      stops: [
        {
          label: 'ქუთაისი',
          latitude: 42.2679,
          longitude: 42.6946,
          arrivalDate: '2027-01-08',
        },
        {
          label: 'ბათუმი',
          latitude: 41.6168,
          longitude: 41.6367,
          arrivalDate: '2027-01-09',
        },
      ],
      members: await Promise.all(
        members.map(async (member) => ({
          employeeId: await employeeId(member.userId),
          startDate: member.startDate ?? '2027-01-08',
          endDate: member.endDate ?? '2027-01-10',
        })),
      ),
    },
  }
}

async function liveRow(userId: string) {
  const directory = await live.readLivePayroll(accountant, {
    month: '2027-01',
    period: 'all',
    q: '',
    onlyFlagged: false,
    page: 1,
  })
  const row = directory.records.find((record) => record.userId === userId)
  if (!row) throw new Error(`Missing live row for ${userId}`)
  return row
}

describe.runIf(process.env.RUN_MONTHLY_DB_TESTS === '1')(
  'business trips against isolated PostgreSQL',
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
        .filter((name) => /^\d+.*\.sql$/.test(name))
        .sort())
        await sql().query(
          readFileSync(`drizzle/${file}`, 'utf8').replaceAll(
            '--> statement-breakpoint',
            '',
          ),
        )
      process.env.DATABASE_URL = url.toString()
      // No routing service: every drive uses the straight line and the speeds, so numbers are stable.
      process.env.ROUTING_OSRM_URL = ''
      process.env.GEOAPIFY_API_KEY = ''
      vi.resetModules()
      applicationDatabase = (await import('#/db')).db
      trips = await import('./business-trips.service.server')
      presence = await import('./business-trip-presence.server')
      live =
        await import('#/features/payroll/server/live-payroll.service.server')
    }, 60000)

    afterAll(async () => {
      vi.useRealTimers()
      await applicationDatabase?.$client.end()
      await connection?.end()
      process.env.DATABASE_URL = originalUrl
      process.env.ROUTING_OSRM_URL = originalOsrm
      process.env.GEOAPIFY_API_KEY = originalGeoapify
      if (admin && created) {
        await admin.query(
          'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1',
          [databaseName],
        )
        await admin.query(`DROP DATABASE IF EXISTS "${databaseName}"`)
      }
      await admin?.end()
    }, 30000)

    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2027-01-20T12:00:00+04:00'))
      await sql().query(
        'truncate business_trip_event, business_trip_member, business_trip_drive, business_trip_stop, business_trip, company_office, employee_salary_term, employee_employment_period, employee_schedule_version, attendance_session, leave_request, company_schedule_day, company_schedule, employee, "user" cascade',
      )
      await sql().query(
        `insert into "user"(id, name, email, email_verified, roles, access_state) values
         ('bt-hr', 'HR მენეჯერი', 'hr@trip.local', true, 'hr_manager', 'active'),
         ('bt-accountant', 'ბუღალტერი', 'acc@trip.local', true, 'accountant', 'active'),
         ('bt-hourly', 'დათო საათობრივი', 'hourly@trip.local', true, 'employee', 'active'),
         ('bt-fixed', 'გიორგი ფიქსირებული', 'fixed@trip.local', true, 'employee', 'active')`,
      )
      await sql().query(
        `insert into employee(user_id, full_name, status, employment_revision) values
         ('bt-hr', 'HR მენეჯერი', 'active', 1),
         ('bt-accountant', 'ბუღალტერი', 'active', 1),
         ('bt-hourly', 'დათო საათობრივი', 'active', 1),
         ('bt-fixed', 'გიორგი ფიქსირებული', 'active', 1)`,
      )
      await sql().query(
        `insert into company_schedule(effective_from, timezone, late_grace_minutes, early_departure_grace_minutes) values ('2026-01-01', 'Asia/Tbilisi', 0, 0)`,
      )
      for (let day = 1; day <= 7; day++)
        await sql().query(
          'insert into company_schedule_day(effective_from, weekday, start_time, end_time) values ($1, $2, $3, $4)',
          [
            '2026-01-01',
            day,
            day <= 5 ? '10:00' : null,
            day <= 5 ? '18:00' : null,
          ],
        )
      const week = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        weekday,
        hours: weekday <= 5 ? { start: '10:00', end: '18:00' } : null,
      }))
      for (const [userId, kind, amount] of [
        ['bt-hourly', 'hourly', 1200],
        ['bt-fixed', 'monthly', 210000],
      ] as const) {
        await sql().query(
          `insert into employee_employment_period(employee_id, start_date, end_date)
           select id, '2026-01-01', null from employee where user_id = $1`,
          [userId],
        )
        await sql().query(
          `insert into employee_schedule_version(employee_id, version, effective_from, days, source, actor_id)
           select id, 1, '2026-01-01', $2::jsonb, 'provisioned', 'bt-hr' from employee where user_id = $1`,
          [userId, JSON.stringify(week)],
        )
        await sql().query(
          `insert into employee_salary_term(employee_id, version, effective_from, kind, amount_minor, amount_basis, currency, actor_id, reason)
           select id, 1, '2026-01-01', $2, $3, 'net', 'GEL', 'bt-accountant', 'შეთანხმება' from employee where user_id = $1`,
          [userId, kind, amount],
        )
      }
      await sql().query(
        `insert into company_office(version, latitude, longitude, diameter, actor_id)
         values (1, 41.7151, 44.8271, 200, 'bt-hr')`,
      )
    })

    it('lets HR create a multi-stop trip, routes each drive once and refuses other roles', async () => {
      const input = await tripInput([
        { userId: 'bt-hourly' },
        { userId: 'bt-fixed', startDate: '2027-01-09' },
      ])
      await expect(trips.saveBusinessTrip(worker, input)).rejects.toMatchObject(
        forbidden,
      )
      await expect(
        trips.saveBusinessTrip(accountant, input),
      ).rejects.toMatchObject(forbidden)
      await expect(trips.saveBusinessTrip(null, input)).rejects.toMatchObject(
        forbidden,
      )

      const { tripId } = await trips.saveBusinessTrip(hr, input)
      const detail = await trips.getBusinessTrip(hr, { tripId })
      expect(detail.stops.map((stop) => stop.label)).toEqual([
        'ქუთაისი',
        'ბათუმი',
      ])
      // office->Kutaisi, Kutaisi->Batumi, Batumi->office, and office->Batumi for the late joiner.
      expect(detail.drives).toHaveLength(4)
      expect(detail.drives.every((drive) => drive.source === 'computed')).toBe(
        true,
      )
      expect(detail.history.map((entry) => entry.action)).toEqual(['created'])
      expect(
        await presence.isUserOnBusinessTrip(
          applicationDatabase!,
          'bt-hourly',
          '2027-01-09',
        ),
      ).toBe(true)
      expect(
        await presence.isUserOnBusinessTrip(
          applicationDatabase!,
          'bt-fixed',
          '2027-01-08',
        ),
      ).toBe(false)
      await expect(
        trips.getBusinessTrip(worker, { tripId }),
      ).rejects.toMatchObject(forbidden)
    })

    it('refuses every change to a trip the actor is on', async () => {
      const own = {
        name: 'Error',
        message: expect.stringContaining('საკუთარი'),
      }
      await sql().query(
        `update "user" set roles = 'employee,hr_manager' where id = 'bt-fixed'`,
      )
      const member = actor('bt-fixed', ['employee', 'hr_manager'])
      await expect(
        trips.saveBusinessTrip(
          member,
          await tripInput([{ userId: 'bt-fixed' }]),
        ),
      ).rejects.toMatchObject(own)
      const found = await trips.searchBusinessTripCandidates(member, {
        q: '',
        roles: ['employee'],
      })
      expect(found.items.map((item) => item.fullName)).toEqual([
        'დათო საათობრივი',
      ])

      const input = await tripInput([
        { userId: 'bt-hourly' },
        { userId: 'bt-fixed' },
      ])
      const { tripId } = await trips.saveBusinessTrip(hr, input)
      const detail = await trips.getBusinessTrip(member, { tripId })
      expect(detail.ownTrip).toBe(true)
      expect((await trips.getBusinessTrip(hr, { tripId })).ownTrip).toBe(false)
      const { revision } = detail
      const withoutSelf = await tripInput([{ userId: 'bt-hourly' }])
      for (const attempt of [
        () => trips.saveBusinessTrip(member, { ...input, tripId, revision }),
        // Taking oneself off the trip changes one's own pay as well.
        () =>
          trips.saveBusinessTrip(member, { ...withoutSelf, tripId, revision }),
        () =>
          trips.cancelBusinessTrip(member, { tripId, revision, reason: '' }),
        () => trips.recalculateBusinessTrip(member, { tripId, revision }),
        () =>
          trips.correctBusinessTripDrive(member, {
            tripId,
            revision,
            driveId: detail.drives[0].id,
            distanceKm: 900,
            minutes: 900,
            reason: '',
          }),
      ])
        await expect(attempt()).rejects.toMatchObject(own)
      expect(await trips.getBusinessTrip(hr, { tripId })).toMatchObject({
        revision,
        status: 'active',
      })
      // Someone who is not on the trip still changes it.
      await trips.saveBusinessTrip(hr, { ...withoutSelf, tripId, revision })
    })

    it('pays trip days, daily money and drives in live salaries and reprices after edits and cancel', async () => {
      const { tripId } = await trips.saveBusinessTrip(
        hr,
        await tripInput([{ userId: 'bt-hourly' }, { userId: 'bt-fixed' }]),
      )
      const hourly = await liveRow('bt-hourly')
      // Friday at the base rate, Saturday and Sunday at 130%: 96 + 124.80 + 124.80 GEL.
      expect(hourly.breakdown.businessTripDayAmountMinor).toBe(34560)
      expect(hourly.breakdown.businessTripAllowanceMinor).toBe(9000)
      expect(hourly.breakdown.businessTripTravelSeconds).toBeGreaterThan(0)
      expect(hourly.totalMinor).toBe(
        (hourly.salaryMinor ?? 0) +
          (hourly.breakdown.businessTripPayMinor ?? 0),
      )
      const fixed = await liveRow('bt-fixed')
      // Two rest days at 2,100 / 21 x 130% plus three days of daily money, before travel.
      expect(fixed.breakdown.businessTripRestDayAmountMinor).toBe(26000)
      expect(fixed.salaryMinor).toBe(210000)

      const detail = await trips.getBusinessTrip(hr, { tripId })
      const edit = await tripInput(
        [{ userId: 'bt-hourly' }, { userId: 'bt-fixed' }],
        {
          dailyAllowance: '40',
        },
      )
      await expect(
        trips.saveBusinessTrip(hr, {
          ...edit,
          tripId,
          revision: detail.revision + 1,
        }),
      ).rejects.toThrow('სხვამ შეცვალა')
      await trips.saveBusinessTrip(hr, {
        ...edit,
        tripId,
        revision: detail.revision,
        trip: { ...edit.trip, stops: detail.stops },
      })
      expect(
        (await liveRow('bt-hourly')).breakdown.businessTripAllowanceMinor,
      ).toBe(12000)
      // Unchanged stops keep their drives: nothing is routed or stored twice.
      expect(
        (await trips.getBusinessTrip(hr, { tripId })).drives
          .map((d) => d.id)
          .sort(),
      ).toEqual(detail.drives.map((d) => d.id).sort())

      // Attendance marks these days as trip days (decision 16) until the trip is cancelled.
      const hourlyEmployee = (
        await sql().query<{ id: string }>(
          "select id from employee where user_id = 'bt-hourly'",
        )
      ).rows[0].id
      const tripDays = () =>
        presence.readBusinessTripDays(
          applicationDatabase!,
          [hourlyEmployee],
          '2027-01-10',
          '2027-01-31',
        )
      expect((await tripDays()).get(hourlyEmployee)).toEqual([
        {
          title: detail.title,
          startDate: '2027-01-08',
          endDate: '2027-01-10',
        },
      ])

      const current = await trips.getBusinessTrip(hr, { tripId })
      await trips.cancelBusinessTrip(hr, {
        tripId,
        revision: current.revision,
        reason: 'ობიექტი გადაიდო',
      })
      const cancelled = await liveRow('bt-hourly')
      expect(cancelled.breakdown.businessTripPayMinor ?? 0).toBe(0)
      expect((await tripDays()).size).toBe(0)
      expect(
        (await trips.getBusinessTrip(hr, { tripId })).history.map(
          (e) => e.action,
        ),
      ).toEqual(['cancelled', 'updated', 'created'])
    })

    it('previews the pay of an unsaved trip as live salaries pay it once saved', async () => {
      const input = await tripInput([
        { userId: 'bt-hourly' },
        { userId: 'bt-fixed' },
      ])
      // The pay preview shows salary-based amounts: business trips alone are not enough.
      await expect(
        trips.previewBusinessTripPay(worker, input),
      ).rejects.toMatchObject(forbidden)
      await expect(
        trips.previewBusinessTripPay(accountant, input),
      ).rejects.toMatchObject(forbidden)
      await expect(
        trips.previewBusinessTripPay(null, input),
      ).rejects.toMatchObject({ name: 'AuthorizationError' })

      const preview = await trips.previewBusinessTripPay(hr, input)
      // Nothing is stored by a preview.
      expect(
        (
          await sql().query(
            "select 1 from business_trip where status = 'active'",
          )
        ).rowCount,
      ).toBe(0)

      const { tripId } = await trips.saveBusinessTrip(hr, input)
      for (const [userId, member] of input.trip.members.map(
        (person, index) => [['bt-hourly', 'bt-fixed'][index], person] as const,
      )) {
        const person = preview.find(
          (row) => row.employeeId === member.employeeId,
        )
        const row = (await liveRow(userId)).breakdown
        expect(person).toMatchObject({
          days: 3,
          paidDays: 3,
          restDays: 2,
          dayPayMinor: row.businessTripDayAmountMinor ?? 0,
          restDayPayMinor: row.businessTripRestDayAmountMinor ?? 0,
          allowanceMinor: row.businessTripAllowanceMinor ?? 0,
          travelSeconds: row.businessTripTravelSeconds ?? 0,
          travelAmountMinor: row.businessTripTravelAmountMinor ?? 0,
        })
        expect(person?.totalMinor).toBe(
          (row.businessTripDayAmountMinor ?? 0) +
            (row.businessTripPayMinor ?? 0),
        )
      }

      // The reason is optional: an empty one is recorded as a fixed note.
      const saved = await trips.getBusinessTrip(hr, { tripId })
      await trips.cancelBusinessTrip(hr, {
        tripId,
        revision: saved.revision,
        reason: '  ',
      })
      const cancelled = await trips.getBusinessTrip(hr, { tripId })
      expect(cancelled.cancelReason).toBe('მიზეზი არ მიუთითებია.')
      expect(cancelled.history[0]).toMatchObject({
        action: 'cancelled',
        reason: 'მიზეზი არ მიუთითებია.',
      })
    })

    it('refuses a person on two trips or on approved leave, even when two saves race', async () => {
      await sql().query(
        `insert into leave_request(requester_id, kind, start_date, end_date, status, reviewer_id, reviewed_at)
         values ('bt-fixed', 'vacation', '2027-01-10', '2027-01-12', 'approved', 'bt-hr', now())`,
      )
      await expect(
        trips.saveBusinessTrip(hr, await tripInput([{ userId: 'bt-fixed' }])),
      ).rejects.toThrow('შვებულება')

      const first = await tripInput([{ userId: 'bt-hourly' }], {
        title: 'პირველი',
      })
      const second = await tripInput([{ userId: 'bt-hourly' }], {
        title: 'მეორე',
      })
      const results = await Promise.allSettled([
        trips.saveBusinessTrip(hr, first),
        trips.saveBusinessTrip(hr, second),
      ])
      expect(
        results.filter((result) => result.status === 'fulfilled'),
      ).toHaveLength(1)
      const refused = results.find((result) => result.status === 'rejected')
      expect(
        String((refused as PromiseRejectedResult).reason.message),
      ).toContain('სხვა მივლინებაშია')
      expect(
        await presence.businessTripTitleInRange(
          applicationDatabase!,
          'bt-hourly',
          '2027-01-10',
          null,
        ),
      ).not.toBeNull()
    })
    it('starts a trip from a custom place, reroutes only its drives when it moves, and labels them', async () => {
      const zestaponi = {
        kind: 'custom' as const,
        label: 'ზესტაფონის საწყობი',
        latitude: 42.11,
        longitude: 43.04,
      }
      const { tripId } = await trips.saveBusinessTrip(
        hr,
        await tripInput([{ userId: 'bt-hourly' }], { origin: zestaponi }),
      )
      const first = await trips.getBusinessTrip(hr, { tripId })
      expect(first.origin).toMatchObject({
        kind: 'custom',
        label: 'ზესტაფონის საწყობი',
      })
      expect(first.drives[0].fromLabel).toBe('ზესტაფონის საწყობი')
      const between = first.drives.find(
        (drive) => drive.fromStopId !== null && drive.toStopId !== null,
      )

      // Back to the office: the start's drives are routed again, the drive between stops stays.
      const input = await tripInput([{ userId: 'bt-hourly' }])
      await trips.saveBusinessTrip(hr, {
        ...input,
        tripId,
        revision: first.revision,
        trip: { ...input.trip, stops: first.stops },
      })
      const second = await trips.getBusinessTrip(hr, { tripId })
      expect(second.origin).toMatchObject({
        kind: 'office',
        label: null,
        latitude: 41.7151,
      })
      expect(
        second.drives.find((drive) => drive.id === between?.id),
      ).toBeDefined()
      expect(
        second.drives.filter((drive) => drive.fromStopId === null)[0].id,
      ).not.toBe(
        first.drives.filter((drive) => drive.fromStopId === null)[0].id,
      )
      expect(second.drives[0].fromLabel).toBeNull()
    })

    it('reroutes only the drives of a moved stop and keeps the others, corrections included', async () => {
      const { tripId } = await trips.saveBusinessTrip(
        hr,
        await tripInput([{ userId: 'bt-hourly' }]),
      )
      const saved = await trips.getBusinessTrip(hr, { tripId })
      const [kutaisi, batumi] = saved.stops
      const driveOf = (
        trip: typeof saved,
        fromStopId: string | null,
        toStopId: string | null,
      ) => {
        const drive = trip.drives.find(
          (candidate) =>
            candidate.fromStopId === fromStopId &&
            candidate.toStopId === toStopId,
        )
        if (!drive) throw new Error('Missing drive')
        return drive
      }
      // HR corrects the drive out to Kutaisi by hand (decision 14).
      await trips.correctBusinessTripDrive(hr, {
        tripId,
        revision: saved.revision,
        driveId: driveOf(saved, null, kutaisi.id).id,
        distanceKm: 240,
        minutes: 210,
        reason: 'გზის რემონტი ზესტაფონთან',
      })
      const corrected = await trips.getBusinessTrip(hr, { tripId })
      const out = driveOf(corrected, null, kutaisi.id)
      const between = driveOf(corrected, kutaisi.id, batumi.id)
      const back = driveOf(corrected, batumi.id, null)

      // The second stop moves from Batumi to Kobuleti: its two drives are routed again.
      const input = await tripInput([{ userId: 'bt-hourly' }])
      await trips.saveBusinessTrip(hr, {
        ...input,
        tripId,
        revision: corrected.revision,
        trip: {
          ...input.trip,
          stops: [
            kutaisi,
            {
              ...batumi,
              label: 'ქობულეთი',
              latitude: 41.8214,
              longitude: 41.7792,
            },
          ],
        },
      })
      const moved = await trips.getBusinessTrip(hr, { tripId })
      const kobuleti = moved.stops[1]
      // A moved place is a new stop; the unchanged first stop keeps its id.
      expect(moved.stops[0].id).toBe(kutaisi.id)
      expect(kobuleti.id).not.toBe(batumi.id)
      expect(moved.drives).toHaveLength(3)

      // The drive out is untouched: same row, HR's correction and reason kept.
      expect(driveOf(moved, null, kutaisi.id)).toEqual(out)
      expect(out).toMatchObject({
        meters: 240_000,
        seconds: 210 * 60,
        manualReason: 'გზის რემონტი ზესტაფონთან',
      })
      // The drives to and from the moved stop are new rows with their own route.
      const newBetween = driveOf(moved, kutaisi.id, kobuleti.id)
      const newBack = driveOf(moved, kobuleti.id, null)
      expect([newBetween.id, newBack.id]).not.toContain(between.id)
      expect([newBetween.id, newBack.id]).not.toContain(back.id)
      expect(newBetween.meters).not.toBe(between.meters)
      expect(newBack.toLabel).toBeNull()
      expect(newBetween.toLabel).toBe('ქობულეთი')

      // The reason is optional: a blank one stores the fixed note on the drive and its history.
      await trips.correctBusinessTripDrive(hr, {
        tripId,
        revision: moved.revision,
        driveId: newBack.id,
        distanceKm: 180,
        minutes: 150,
        reason: '   ',
      })
      const noted = await trips.getBusinessTrip(hr, { tripId })
      expect(driveOf(noted, kobuleti.id, null)).toMatchObject({
        meters: 180_000,
        source: 'manual',
        manualReason: 'მიზეზი არ მიუთითებია.',
      })
      expect(noted.history[0]).toMatchObject({
        action: 'drive_corrected',
        reason: 'მიზეზი არ მიუთითებია.',
      })

      await trips.cancelBusinessTrip(hr, {
        tripId,
        revision: noted.revision,
        reason: '',
      })
    })

    it('lists only active field-role employees matching the roles and search', async () => {
      await sql().query(
        `update "user" set roles = 'production_specialist' where id = 'bt-fixed'`,
      )
      const all = await trips.searchBusinessTripCandidates(hr, {
        q: '',
        roles: ['employee', 'production_specialist', 'supervisor'],
      })
      expect(all.items.map((item) => item.fullName).sort()).toEqual([
        'გიორგი ფიქსირებული',
        'დათო საათობრივი',
      ])
      const specialists = await trips.searchBusinessTripCandidates(hr, {
        q: '',
        roles: ['production_specialist'],
      })
      expect(specialists.items.map((item) => item.fullName)).toEqual([
        'გიორგი ფიქსირებული',
      ])
      expect(specialists.items[0].roles).toEqual(['production_specialist'])
      const searched = await trips.searchBusinessTripCandidates(hr, {
        q: 'დათო',
        roles: ['employee'],
      })
      expect(searched.total).toBe(1)
    })

    it('previews a route with the straight-line estimate when no routing service answers', async () => {
      const preview = await trips.previewBusinessTripRoute(hr, {
        from: { latitude: 41.7151, longitude: 44.8271 },
        to: { latitude: 41.6168, longitude: 41.6367 },
      })
      expect(preview.source).toBe('computed')
      expect(preview.line).toBeNull()
      expect(preview.meters).toBeGreaterThan(300000)
      await expect(
        trips.previewBusinessTripRoute(worker, {
          from: { latitude: 41.7151, longitude: 44.8271 },
          to: { latitude: 41.6168, longitude: 41.6367 },
        }),
      ).rejects.toMatchObject(forbidden)
    })
  },
)
