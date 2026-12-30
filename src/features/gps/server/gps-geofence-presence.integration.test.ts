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
import type * as GpsPresenceService from './gps-geofence-presence.service.server'
import type * as GpsOfficePresenceService from './gps-office-presence.service.server'
import type * as GpsDepartureService from '#/features/attendance/server/attendance-gps-departure.service.server'
import type * as GpsManagementService from './gps-management.service.server'
import type * as GpsRetentionService from './gps-retention.service.server'
import type * as AttendancePayrollService from '#/features/payroll/server/attendance-payroll.service.server'
import type * as CompanyAttendanceService from '#/features/attendance/server/company-attendance.service.server'
import type { db as Database } from '#/db'
import type { Actor } from '#/lib/authorization/actor'

vi.mock('@tanstack/react-start/server-only', () => ({}))

const originalUrl = process.env.DATABASE_URL
const databaseName = `team_adwings_gps_presence_test_${randomBytes(8).toString('hex')}`

let admin: pg.Client | undefined
let connection: pg.Client | undefined
let applicationDatabase: typeof Database | undefined
let presenceService: typeof GpsPresenceService
let officeService: typeof GpsOfficePresenceService
let departureService: typeof GpsDepartureService
let managementService: typeof GpsManagementService
let retentionService: typeof GpsRetentionService
let payrollReviewService: typeof AttendancePayrollService
let companyAttendanceService: typeof CompanyAttendanceService
let created = false

const hrActor: Actor = {
  id: 'gps-hr',
  name: 'HR მენეჯერი',
  roles: ['hr_manager'],
  email: null,
  emailVerified: false,
}
const adminActor: Actor = {
  id: 'gps-admin',
  name: 'ადმინისტრატორი',
  roles: ['admin'],
  email: null,
  emailVerified: false,
}

/** One sleep-mode visit 11:00-13:00 Tbilisi: a single inside fix, then outside, confirmed at 13:05. */
async function insertSleepModeVisit(deviceId: string, date: string) {
  await insertFix(deviceId, `${date}T07:00:00Z`, INSIDE_LAT, INSIDE_LNG)
  await insertFix(deviceId, `${date}T09:00:00Z`, OUTSIDE_LAT, OUTSIDE_LNG)
  await insertFix(deviceId, `${date}T09:05:00Z`, OUTSIDE_LAT, OUTSIDE_LNG)
}

const JOB_LAT = 41.7151
const JOB_LNG = 44.8271
const INSIDE_LAT = 41.7152
const INSIDE_LNG = 44.82715
const OUTSIDE_LAT = 41.7185
const OUTSIDE_LNG = 44.8271

function sql() {
  if (!connection) throw new Error('Isolated local database required')
  return connection
}

async function insertFix(
  deviceId: string,
  fixIso: string,
  lat: number,
  lng: number,
  valid = true,
) {
  await sql().query(
    `insert into gps_position(device_id, fingerprint, fix_at, received_at, valid, latitude, longitude, speed_kmh, course)
     values ($1, $2, $3::timestamptz, $3::timestamptz, $4, $5, $6, 0, 0)`,
    [deviceId, randomBytes(16).toString('hex'), fixIso, valid, lat, lng],
  )
}

describe.runIf(process.env.RUN_MONTHLY_DB_TESTS === '1')(
  'GPS geofence presence, sleep mode and the separate GPS counter against PostgreSQL',
  () => {
    let deviceId: string
    let jobId: string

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
      presenceService = await import('./gps-geofence-presence.service.server')
      officeService = await import('./gps-office-presence.service.server')
      departureService =
        await import('#/features/attendance/server/attendance-gps-departure.service.server')
      managementService = await import('./gps-management.service.server')
      retentionService = await import('./gps-retention.service.server')
      payrollReviewService =
        await import('#/features/payroll/server/attendance-payroll.service.server')
      companyAttendanceService =
        await import('#/features/attendance/server/company-attendance.service.server')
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
      vi.setSystemTime(new Date('2026-11-21T14:00:00+04:00'))
      await sql().query(
        'truncate gps_office_crossing, gps_office_presence, company_office, gps_job_visit_crew, gps_job_presence, gps_job_visit, gps_position, job_employee, job_event, job, gps_device, job_geofence_setting, attendance_audit, attendance_session, employee_salary_term, employee_employment_period, employee_schedule_version, company_schedule_day, company_schedule, employee, "user" cascade',
      )
      await sql().query(
        `insert into "user"(id, name, email, email_verified, roles, access_state) values
         ('gps-hr', 'HR მენეჯერი', 'hr@gps.local', true, 'hr_manager', 'active'),
         ('gps-admin', 'ადმინისტრატორი', 'admin@gps.local', true, 'admin', 'active'),
         ('gps-hourly-a', 'დათო მონტაჟნიკი', 'a@gps.local', true, 'employee', 'active'),
         ('gps-hourly-b', 'ლუკა მონტაჟნიკი', 'b@gps.local', true, 'employee', 'active'),
         ('gps-fixed-c', 'ნინო ფიქსირებული', 'c@gps.local', true, 'employee', 'active')`,
      )
      await sql().query(
        `insert into employee(user_id, full_name, status, employment_revision) values
         ('gps-hr', 'HR მენეჯერი', 'active', 1),
         ('gps-admin', 'ადმინისტრატორი', 'active', 1),
         ('gps-hourly-a', 'დათო მონტაჟნიკი', 'active', 1),
         ('gps-hourly-b', 'ლუკა მონტაჟნიკი', 'active', 1),
         ('gps-fixed-c', 'ნინო ფიქსირებული', 'active', 1)`,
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
      const week = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        weekday,
        hours: weekday <= 5 ? { start: '10:00', end: '19:00' } : null,
      }))
      for (const uid of ['gps-hourly-a', 'gps-hourly-b', 'gps-fixed-c']) {
        await sql().query(
          `insert into employee_employment_period(employee_id, start_date, end_date)
           select id, '2026-01-01', null from employee where user_id = $1`,
          [uid],
        )
        await sql().query(
          `insert into employee_schedule_version(employee_id, version, effective_from, days, source, actor_id)
           select id, 1, '2026-01-01', $2::jsonb, 'provisioned', 'gps-hr' from employee where user_id = $1`,
          [uid, JSON.stringify(week)],
        )
      }
      await sql().query(
        `insert into employee_salary_term(employee_id, version, effective_from, kind, amount_minor, amount_basis, currency, actor_id, reason)
         select id, 1, '2026-01-01', 'hourly', 2000, 'net', 'GEL', 'gps-admin', 'საათობრივი ტარიფი' from employee where user_id = 'gps-hourly-a'`,
      )
      await sql().query(
        `insert into employee_salary_term(employee_id, version, effective_from, kind, amount_minor, amount_basis, currency, actor_id, reason)
         select id, 1, '2026-01-01', 'hourly', 1500, 'net', 'GEL', 'gps-admin', 'საათობრივი ტარიფი' from employee where user_id = 'gps-hourly-b'`,
      )
      await sql().query(
        `insert into employee_salary_term(employee_id, version, effective_from, kind, amount_minor, amount_basis, currency, actor_id, reason)
         select id, 1, '2026-01-01', 'monthly', 200000, 'net', 'GEL', 'gps-admin', 'ფიქსირებული ტარიფი' from employee where user_id = 'gps-fixed-c'`,
      )

      deviceId = (
        await sql().query(
          `insert into gps_device(name, reported_id, enabled) values ('ბრიგადა 1', '860123456789012', true) returning id`,
        )
      ).rows[0].id

      jobId = (
        await sql().query(
          `insert into job(request_id, title, kind, status, longitude, latitude, created_by, gps_device_id)
           values ($1, 'ბანერის მონტაჟი', 'installation', 'pending', $2, $3, 'gps-admin', $4) returning id`,
          [randomUUID(), JOB_LNG, JOB_LAT, deviceId],
        )
      ).rows[0].id

      for (const uid of ['gps-hourly-a', 'gps-hourly-b', 'gps-fixed-c']) {
        await sql().query(
          `insert into job_employee(job_id, user_id) values ($1, $2)`,
          [jobId, uid],
        )
      }
    })

    it('counts crew zone time separately on a rest day without touching attendance, idempotently', async () => {
      // An inactive crew member is stored as ineligible and earns nothing.
      await sql().query(
        `update employee set status = 'inactive' where user_id = 'gps-fixed-c'`,
      )
      await insertSleepModeVisit(deviceId, '2026-11-21')

      const res = await presenceService.processGpsGeofencePresence({
        now: new Date('2026-11-21T10:00:00Z'),
      })
      expect(res.visitsOpened).toBe(1)
      expect(res.visitsCompleted).toBe(1)
      const replay = await presenceService.processGpsGeofencePresence({
        now: new Date('2026-11-21T10:01:00Z'),
      })
      expect(replay.visitsOpened).toBe(0)
      expect(replay.visitsCompleted).toBe(0)

      expect(
        (
          await sql().query(
            'select count(*)::int as total from attendance_session',
          )
        ).rows[0].total,
      ).toBe(0)
      expect(
        (
          await sql().query(
            `select u.id as user_id, c.outcome, c.on_site_seconds
             from gps_job_visit_crew c join "user" u on u.id = c.user_id order by u.id`,
          )
        ).rows,
      ).toEqual([
        {
          user_id: 'gps-fixed-c',
          outcome: 'ineligible',
          on_site_seconds: 7200,
        },
        { user_id: 'gps-hourly-a', outcome: 'recorded', on_site_seconds: 7200 },
        { user_id: 'gps-hourly-b', outcome: 'recorded', on_site_seconds: 7200 },
      ])

      // Saturday is a rest day: (2h + 20m) at the GPS rest-day 130%, waiting for approval.
      const detailA =
        await payrollReviewService.readEmployeeAttendancePayrollDetail(
          hrActor,
          { month: '2026-11', userId: 'gps-hourly-a' },
        )
      expect(detailA.hourlyCalculatedMinor).toBe(0)
      expect(detailA.hourlyPayableSeconds).toBe(0)
      expect(detailA.salaryNeedsReviewCount).toBe(0)
      expect(detailA.breakdown.gpsSeconds).toBe(0)
      expect(detailA.breakdown.pendingGpsSeconds).toBe(8400)
      expect(detailA.breakdown.pendingGpsAmountMinor).toBe(6067)
      expect(detailA.items).toHaveLength(1)
      expect(detailA.items[0]).toMatchObject({
        itemKind: 'gps_job_earning',
        effectiveAmountMinor: 6067,
        reviewStatus: 'needs_review',
      })

      const detailB =
        await payrollReviewService.readEmployeeAttendancePayrollDetail(
          hrActor,
          { month: '2026-11', userId: 'gps-hourly-b' },
        )
      expect(detailB.breakdown.pendingGpsAmountMinor).toBe(4550)
      expect(detailB.hourlyCalculatedMinor).toBe(0)
    })

    it('keeps counting after the job is completed until the crew actually leaves the zone', async () => {
      await insertFix(deviceId, '2026-11-21T07:00:00Z', INSIDE_LAT, INSIDE_LNG)
      await insertFix(deviceId, '2026-11-21T07:10:00Z', INSIDE_LAT, INSIDE_LNG)
      expect(
        (
          await presenceService.processGpsGeofencePresence({
            now: new Date('2026-11-21T07:15:00Z'),
          })
        ).visitsOpened,
      ).toBe(1)

      // The attendance directory shows today's open visit for every counted crew member,
      // although nobody clocked in, and drops it once the visit closes below.
      const zonesByUser = async () =>
        Object.fromEntries(
          (
            await companyAttendanceService.listCompanyAttendanceUsers(hrActor, {
              pageSize: 50,
            })
          ).items.map((item) => [
            item.userId,
            { status: item.attendanceStatus, zone: item.gpsZone },
          ]),
        )
      const openZones = await zonesByUser()
      for (const userId of ['gps-hourly-a', 'gps-hourly-b', 'gps-fixed-c'])
        expect(openZones[userId]).toEqual({
          status: 'not-recorded',
          zone: {
            jobTitle: 'ბანერის მონტაჟი',
            enteredAt: '2026-11-21T07:00:00.000Z',
          },
        })
      expect(openZones['gps-hr'].zone).toBeNull()
      const inZoneUserIds = async () =>
        (
          await companyAttendanceService.listCompanyAttendanceUsers(hrActor, {
            attendance: 'in-gps-zone',
            pageSize: 50,
          })
        ).items
          .map((item) => item.userId)
          .sort()
      expect(await inZoneUserIds()).toEqual([
        'gps-fixed-c',
        'gps-hourly-a',
        'gps-hourly-b',
      ])
      const crewEmployeeId = (
        await sql().query(
          `select id from employee where user_id = 'gps-hourly-a'`,
        )
      ).rows[0].id as string
      // The employee's own dashboard shows the zone they are inside now.
      expect(
        await presenceService.readEmployeesInGpsZone(applicationDatabase!, [
          crewEmployeeId,
        ]),
      ).toEqual(
        new Map([
          [
            crewEmployeeId,
            {
              jobId,
              jobTitle: 'ბანერის მონტაჟი',
              enteredAt: '2026-11-21T07:00:00.000Z',
            },
          ],
        ]),
      )

      // The job is marked done while the crew is still packing up inside the zone.
      await sql().query(
        `update job set status = 'completed', assignee_id = 'gps-hourly-a' where id = $1`,
        [jobId],
      )
      await insertFix(deviceId, '2026-11-21T08:30:00Z', INSIDE_LAT, INSIDE_LNG)
      await insertFix(
        deviceId,
        '2026-11-21T09:00:00Z',
        OUTSIDE_LAT,
        OUTSIDE_LNG,
      )
      await insertFix(
        deviceId,
        '2026-11-21T09:06:00Z',
        OUTSIDE_LAT,
        OUTSIDE_LNG,
      )
      expect(
        (
          await presenceService.processGpsGeofencePresence({
            now: new Date('2026-11-21T09:10:00Z'),
          })
        ).visitsCompleted,
      ).toBe(1)
      expect(
        (
          await sql().query(
            `select status, confirmed_exit_at, on_site_seconds, exit_fix_id is not null as has_exit_fix from gps_job_visit`,
          )
        ).rows,
      ).toEqual([
        {
          status: 'completed',
          confirmed_exit_at: new Date('2026-11-21T09:00:00Z'),
          on_site_seconds: 7200,
          has_exit_fix: true,
        },
      ])
      expect((await zonesByUser())['gps-hourly-a'].zone).toBeNull()
      expect(await inZoneUserIds()).toEqual([])
      expect(
        (
          await presenceService.readEmployeesInGpsZone(applicationDatabase!, [
            crewEmployeeId,
          ])
        ).size,
      ).toBe(0)

      // With its visit closed, the completed job is no longer tracked: a return opens nothing.
      await insertFix(deviceId, '2026-11-21T10:00:00Z', INSIDE_LAT, INSIDE_LNG)
      await insertFix(deviceId, '2026-11-21T10:10:00Z', INSIDE_LAT, INSIDE_LNG)
      const after = await presenceService.processGpsGeofencePresence({
        now: new Date('2026-11-21T10:15:00Z'),
      })
      expect(after.devicesProcessed).toBe(0)
      expect(
        (await sql().query('select count(*)::int as total from gps_job_visit'))
          .rows[0].total,
      ).toBe(1)
    })

    it('closes the visit of a silent tracker at its last contact for review, and reopens when it returns', async () => {
      await insertFix(deviceId, '2026-11-21T07:00:00Z', INSIDE_LAT, INSIDE_LNG)
      await insertFix(deviceId, '2026-11-21T07:10:00Z', INSIDE_LAT, INSIDE_LNG)
      // Heartbeats while asleep in the zone kept the contact time moving until the battery died.
      await sql().query(
        `update gps_device set last_contact_at = '2026-11-21T08:30:00Z' where id = $1`,
        [deviceId],
      )
      await presenceService.processGpsGeofencePresence({
        now: new Date('2026-11-21T08:31:00Z'),
      })
      expect(
        (
          await presenceService.processGpsGeofencePresence({
            now: new Date('2026-11-21T10:29:00Z'),
          })
        ).visitsClosedSilent,
      ).toBe(0)
      expect(
        (
          await presenceService.processGpsGeofencePresence({
            now: new Date('2026-11-21T10:30:00Z'),
          })
        ).visitsClosedSilent,
      ).toBe(1)

      const [visit] = (
        await sql().query(
          `select status, confirmed_exit_at, on_site_seconds, exit_fix_id, note from gps_job_visit`,
        )
      ).rows
      expect(visit).toMatchObject({
        status: 'uncertain',
        confirmed_exit_at: new Date('2026-11-21T08:30:00Z'),
        on_site_seconds: 5400,
        exit_fix_id: null,
      })
      expect(visit.note).toContain('ბატარეა')
      expect(
        (
          await sql().query(
            `select distinct on_site_seconds from gps_job_visit_crew`,
          )
        ).rows,
      ).toEqual([{ on_site_seconds: 5400 }])
      expect(
        (
          await sql().query(
            `select state, active_visit_id from gps_job_presence`,
          )
        ).rows,
      ).toEqual([{ state: 'outside', active_visit_id: null }])

      // Recharged and still at the active job: its next fixes open a new visit.
      await insertFix(deviceId, '2026-11-21T11:00:00Z', INSIDE_LAT, INSIDE_LNG)
      await insertFix(deviceId, '2026-11-21T11:05:00Z', INSIDE_LAT, INSIDE_LNG)
      expect(
        (
          await presenceService.processGpsGeofencePresence({
            now: new Date('2026-11-21T11:06:00Z'),
          })
        ).visitsOpened,
      ).toBe(1)
    })

    it('deletes raw points older than six months but keeps visit evidence, resume points and payroll unchanged', async () => {
      // A completed April visit: entry fix 07:00, exit fix 09:00, presence resumes from 09:05.
      await insertSleepModeVisit(deviceId, '2026-04-18')
      await presenceService.processGpsGeofencePresence({
        now: new Date('2026-04-18T10:00:00Z'),
      })
      // Unreferenced April points: two route points and one invalid fix are deletable.
      await insertFix(deviceId, '2026-04-18T08:00:00Z', INSIDE_LAT, INSIDE_LNG)
      await insertFix(deviceId, '2026-04-18T08:30:00Z', INSIDE_LAT, INSIDE_LNG)
      await insertFix(deviceId, '2026-04-18T08:40:00Z', 0, 0, false)
      // The tracker's latest battery reading is old, so it must survive for the battery widget.
      await sql().query(
        `insert into gps_position(device_id, fingerprint, fix_at, received_at, valid, latitude, longitude, speed_kmh, course, battery_percent)
         values ($1, 'battery-reading', '2026-04-18T08:45:00Z', '2026-04-18T08:45:00Z', false, 0, 0, 0, 0, 64)`,
        [deviceId],
      )
      // A recent point inside the retention window.
      await insertFix(
        deviceId,
        '2026-11-20T10:00:00Z',
        OUTSIDE_LAT,
        OUTSIDE_LNG,
      )

      const payrollBefore =
        await payrollReviewService.readEmployeeAttendancePayrollDetail(
          hrActor,
          { month: '2026-04', userId: 'gps-hourly-a' },
        )
      expect(payrollBefore.breakdown.pendingGpsSeconds).toBeGreaterThan(0)

      // A tracker switched off since spring has only old points; its last location must survive.
      const idleDeviceId = (
        await sql().query(
          `insert into gps_device(name, reported_id, enabled) values ('ბრიგადა 2', '860123456789099', true) returning id`,
        )
      ).rows[0].id
      await insertFix(idleDeviceId, '2026-03-01T08:00:00Z', JOB_LAT, JOB_LNG)
      await insertFix(idleDeviceId, '2026-03-02T08:00:00Z', JOB_LAT, JOB_LNG)
      await insertFix(idleDeviceId, '2026-03-03T08:00:00Z', JOB_LAT, JOB_LNG)

      const result = await retentionService.purgeExpiredGpsPositions({
        now: new Date('2026-11-21T10:00:00Z'),
      })
      expect(result.deletedCount).toBe(5)
      expect(
        (
          await sql().query(
            `select to_char(fix_at at time zone 'UTC', 'MM-DD HH24:MI') as at from gps_position where device_id = $1`,
            [idleDeviceId],
          )
        ).rows,
      ).toEqual([{ at: '03-03 08:00' }])
      expect(
        (
          await sql().query(
            `select to_char(fix_at at time zone 'UTC', 'MM-DD HH24:MI') as at from gps_position where device_id = $1 order by fix_at`,
            [deviceId],
          )
        ).rows.map((row: { at: string }) => row.at),
      ).toEqual([
        '04-18 07:00',
        '04-18 08:45',
        '04-18 09:00',
        '04-18 09:05',
        '11-20 10:00',
      ])

      const payrollAfter =
        await payrollReviewService.readEmployeeAttendancePayrollDetail(
          hrActor,
          { month: '2026-04', userId: 'gps-hourly-a' },
        )
      expect(payrollAfter.breakdown).toEqual(payrollBefore.breakdown)
      expect(payrollAfter.items).toEqual(payrollBefore.items)
      expect(
        (
          await retentionService.purgeExpiredGpsPositions({
            now: new Date('2026-11-21T10:00:00Z'),
          })
        ).deletedCount,
      ).toBe(0)
    })

    it('records office exits and entries with the job zone dwell rules, once, and keeps their evidence', async () => {
      const crossings = async () =>
        (
          await sql().query(
            `select kind, to_char(crossed_at at time zone 'UTC', 'HH24:MI') as at, office_version
             from gps_office_crossing order by crossed_at`,
          )
        ).rows
      // Parked at the office at 06:00 UTC (10:00 Tbilisi), already inside: a starting point, not an entry.
      await insertFix(deviceId, '2026-11-21T06:00:00Z', INSIDE_LAT, INSIDE_LNG)
      // Leaves at 06:30; 3 minutes outside is not yet an exit, 6 minutes is, dated 06:30.
      await insertFix(
        deviceId,
        '2026-11-21T06:30:00Z',
        OUTSIDE_LAT,
        OUTSIDE_LNG,
      )
      await insertFix(
        deviceId,
        '2026-11-21T06:33:00Z',
        OUTSIDE_LAT,
        OUTSIDE_LNG,
      )
      await insertFix(
        deviceId,
        '2026-11-21T06:36:00Z',
        OUTSIDE_LAT,
        OUTSIDE_LNG,
      )
      // Back at 08:00; an entry is confirmed once it stays 3 minutes, dated 08:00.
      await insertFix(deviceId, '2026-11-21T08:00:00Z', INSIDE_LAT, INSIDE_LNG)
      await insertFix(deviceId, '2026-11-21T08:04:00Z', INSIDE_LAT, INSIDE_LNG)

      // Without an office nothing is evaluated.
      expect(
        await officeService.processGpsOfficePresence({
          now: new Date('2026-11-21T09:00:00Z'),
        }),
      ).toMatchObject({ devicesProcessed: 0, exitsRecorded: 0 })

      await sql().query(
        `insert into company_office(version, latitude, longitude, diameter, actor_id) values (1, $1, $2, 200, 'gps-admin')`,
        [JOB_LAT, JOB_LNG],
      )
      expect(
        await officeService.processGpsOfficePresence({
          now: new Date('2026-11-21T09:00:00Z'),
        }),
      ).toMatchObject({
        devicesProcessed: 1,
        fixesEvaluated: 6,
        exitsRecorded: 1,
        entriesRecorded: 1,
      })
      expect(await crossings()).toEqual([
        { kind: 'exit', at: '06:30', office_version: 1 },
        { kind: 'entry', at: '08:00', office_version: 1 },
      ])
      // A retry evaluates nothing new and stores nothing twice.
      expect(
        await officeService.processGpsOfficePresence({
          now: new Date('2026-11-21T09:01:00Z'),
        }),
      ).toMatchObject({ fixesEvaluated: 0, exitsRecorded: 0 })

      // Moving the office starts over from the next fix: the tracker standing at the new office
      // records no entry for the move itself.
      await sql().query(
        `insert into company_office(version, latitude, longitude, diameter, actor_id) values (2, $1, $2, 200, 'gps-admin')`,
        [OUTSIDE_LAT, OUTSIDE_LNG],
      )
      await insertFix(
        deviceId,
        '2026-11-21T08:30:00Z',
        OUTSIDE_LAT,
        OUTSIDE_LNG,
      )
      await insertFix(
        deviceId,
        '2026-11-21T08:40:00Z',
        OUTSIDE_LAT,
        OUTSIDE_LNG,
      )
      expect(
        await officeService.processGpsOfficePresence({
          now: new Date('2026-11-21T09:00:00Z'),
        }),
      ).toMatchObject({ exitsRecorded: 0, entriesRecorded: 0 })
      expect(
        (
          await sql().query(
            'select state, office_version from gps_office_presence',
          )
        ).rows,
      ).toEqual([{ state: 'inside', office_version: 2 }])

      // Six months later the crossing fixes and the resume point survive retention.
      const purged = await retentionService.purgeExpiredGpsPositions({
        now: new Date('2027-06-01T10:00:00Z'),
      })
      expect(purged.deletedCount).toBeGreaterThan(0)
      expect(
        (
          await sql().query(
            `select to_char(p.fix_at at time zone 'UTC', 'HH24:MI') as at from gps_position p
             where exists (select 1 from gps_office_crossing c where c.fix_id = p.id) order by p.fix_at`,
          )
        ).rows,
      ).toEqual([{ at: '06:30' }, { at: '08:00' }])
      expect(
        (
          await sql().query(
            `select count(*)::int as kept from gps_position p join gps_office_presence o on o.last_fix_id = p.id`,
          )
        ).rows[0].kept,
      ).toBe(1)
    })

    /** An open after-hours session of a crew member, started at `startedIso`. */
    async function openAfterHours(userId: string, startedIso: string) {
      return (
        await sql().query(
          `insert into attendance_session(employee_id, request_id, work_date, timezone, schedule_effective_from, expected_start_at, expected_end_at, started_at, original_started_at, schedule_cutoff_at, cutoff_kind)
           select id, gen_random_uuid(), '2026-11-21', 'Asia/Tbilisi', '2026-01-01', $2::timestamptz, $2::timestamptz, $2::timestamptz, $2::timestamptz, '2026-11-22T06:00:00Z', 'after_hours'
           from employee where user_id = $1 returning id`,
          [userId, startedIso],
        )
      ).rows[0].id as string
    }
    const sessionEnd = async (id: string) =>
      (
        await sql().query(
          'select ended_at, original_ended_at, review_state from attendance_session where id = $1',
          [id],
        )
      ).rows[0]
    async function runTask(nowIso: string) {
      const now = new Date(nowIso)
      await presenceService.processGpsGeofencePresence({ now })
      await officeService.processGpsOfficePresence({ now })
      return departureService.processGpsJobDepartures({ now })
    }

    it('ends crew after-hours sessions when the job vehicle leaves the office, once, without a block or lock', async () => {
      const office = { latitude: 41.73, longitude: 44.8 }
      await sql().query(
        `insert into company_office(version, latitude, longitude, diameter, actor_id) values (1, $1, $2, 200, 'gps-admin')`,
        [office.latitude, office.longitude],
      )
      // Parked at the office, then gone from 15:40 UTC (19:40 Tbilisi).
      await insertFix(
        deviceId,
        '2026-11-21T15:00:00Z',
        office.latitude,
        office.longitude,
      )
      await insertFix(
        deviceId,
        '2026-11-21T15:30:00Z',
        office.latitude,
        office.longitude,
      )
      await insertFix(deviceId, '2026-11-21T15:40:00Z', 41.74, 44.81)
      await insertFix(deviceId, '2026-11-21T15:46:00Z', 41.75, 44.82)
      const crew = await openAfterHours('gps-hourly-a', '2026-11-21T15:20:00Z')
      // Clocked in after the vehicle had left: not in it.
      const later = await openAfterHours('gps-hourly-b', '2026-11-21T15:45:00Z')
      // Not in the job's crew.
      const outsider = await openAfterHours('gps-hr', '2026-11-21T15:00:00Z')

      expect(await runTask('2026-11-21T16:00:00Z')).toEqual({
        closedAtOfficeExit: 1,
        closedAtTripStart: 0,
        flagged: 0,
      })
      // The GPS end is the original end, so the session does not read as corrected.
      expect(await sessionEnd(crew)).toEqual({
        ended_at: new Date('2026-11-21T15:40:00Z'),
        original_ended_at: new Date('2026-11-21T15:40:00Z'),
        review_state: 'pending',
      })
      expect((await sessionEnd(later)).ended_at).toBeNull()
      expect((await sessionEnd(outsider)).ended_at).toBeNull()
      expect(
        (
          await sql().query(
            'select trigger, outcome, stops from attendance_gps_departure',
          )
        ).rows,
      ).toEqual([{ trigger: 'office_exit', outcome: 'closed', stops: [] }])
      // The system ended it: no clock-in block and no night lock.
      for (const table of ['attendance_clock_block', 'attendance_night_lock'])
        expect(
          (await sql().query(`select count(*)::int as n from ${table}`)).rows[0]
            .n,
        ).toBe(0)
      expect(
        (
          await sql().query(
            `select count(*)::int as n from notification where event_key = $1`,
            [`gps-departure:${crew}`],
          )
        ).rows[0].n,
      ).toBe(1)
      // A retry changes nothing.
      expect(await runTask('2026-11-21T16:01:00Z')).toEqual({
        closedAtOfficeExit: 0,
        closedAtTripStart: 0,
        flagged: 0,
      })
    })

    it('dates the exit of a tracker that died right after leaving the office once it has been silent for 2 hours', async () => {
      const office = { latitude: 41.73, longitude: 44.8 }
      await sql().query(
        `insert into company_office(version, latitude, longitude, diameter, actor_id) values (1, $1, $2, 200, 'gps-admin')`,
        [office.latitude, office.longitude],
      )
      await insertFix(
        deviceId,
        '2026-11-21T15:00:00Z',
        office.latitude,
        office.longitude,
      )
      await insertFix(
        deviceId,
        '2026-11-21T15:30:00Z',
        office.latitude,
        office.longitude,
      )
      // One fix outside the zone at 15:40, then the battery dies: no fix and no heartbeat.
      await insertFix(deviceId, '2026-11-21T15:40:00Z', 41.74, 44.81)
      await sql().query(
        `update gps_device set last_contact_at = '2026-11-21T15:41:00Z' where id = $1`,
        [deviceId],
      )
      const crew = await openAfterHours('gps-hourly-a', '2026-11-21T15:20:00Z')

      // 20 minutes of silence is not enough to tell a dead tracker from a short gap.
      expect((await runTask('2026-11-21T16:00:00Z')).closedAtOfficeExit).toBe(0)
      expect((await sessionEnd(crew)).ended_at).toBeNull()

      expect((await runTask('2026-11-21T17:45:00Z')).closedAtOfficeExit).toBe(1)
      expect((await sessionEnd(crew)).ended_at).toEqual(
        new Date('2026-11-21T15:40:00Z'),
      )
      expect(
        (
          await sql().query(
            `select kind, silent, to_char(crossed_at at time zone 'UTC', 'HH24:MI') as at from gps_office_crossing`,
          )
        ).rows,
      ).toEqual([{ kind: 'exit', silent: true, at: '15:40' }])
      expect(
        (await sql().query('select state from gps_office_presence')).rows,
      ).toEqual([{ state: 'outside' }])
    })

    it('without an office exit, ends the session at the trip start or flags a trip that began before it', async () => {
      // Parked at a yard far from the job, drives from 15:30 to 16:00 UTC, then stays on site.
      const yard = { latitude: 41.69, longitude: 44.79 }
      for (let minute = 0; minute <= 90; minute += 10)
        await insertFix(
          deviceId,
          new Date(
            Date.parse('2026-11-21T14:00:00Z') + minute * 60_000,
          ).toISOString(),
          yard.latitude,
          yard.longitude,
        )
      const start = Date.parse('2026-11-21T15:30:00Z')
      for (let step = 1; step < 60; step++) {
        const ratio = step / 60
        await sql().query(
          `insert into gps_position(device_id, fingerprint, fix_at, received_at, valid, latitude, longitude, speed_kmh, course)
           values ($1, $2, $3::timestamptz, $3::timestamptz, true, $4, $5, 40, 0)`,
          [
            deviceId,
            randomBytes(16).toString('hex'),
            new Date(start + step * 30_000).toISOString(),
            yard.latitude + (JOB_LAT - yard.latitude) * ratio,
            yard.longitude + (JOB_LNG - yard.longitude) * ratio,
          ],
        )
      }
      for (let minute = 0; minute <= 10; minute += 2)
        await insertFix(
          deviceId,
          new Date(
            Date.parse('2026-11-21T16:00:00Z') + minute * 60_000,
          ).toISOString(),
          INSIDE_LAT,
          INSIDE_LNG,
        )
      const before = await openAfterHours(
        'gps-hourly-a',
        '2026-11-21T15:00:00Z',
      )
      // Clocked in while the vehicle was already driving: not in it at departure.
      const during = await openAfterHours(
        'gps-hourly-b',
        '2026-11-21T15:45:00Z',
      )

      expect(await runTask('2026-11-21T16:20:00Z')).toEqual({
        closedAtOfficeExit: 0,
        closedAtTripStart: 1,
        flagged: 1,
      })
      expect((await sessionEnd(before)).ended_at).toEqual(
        new Date('2026-11-21T15:30:00Z'),
      )
      expect((await sessionEnd(during)).ended_at).toBeNull()
      expect(
        (
          await sql().query(
            `select u.id as user_id, d.trigger, d.outcome, d.flag_reason
             from attendance_gps_departure d join employee e on e.id = d.employee_id join "user" u on u.id = e.user_id order by u.id`,
          )
        ).rows,
      ).toEqual([
        {
          user_id: 'gps-hourly-a',
          trigger: 'job_arrival',
          outcome: 'closed',
          flag_reason: null,
        },
        {
          user_id: 'gps-hourly-b',
          trigger: 'job_arrival',
          outcome: 'flagged',
          flag_reason: 'trip_before_session',
        },
      ])
      // Flagged once, not again on the next run.
      expect((await runTask('2026-11-21T16:21:00Z')).flagged).toBe(0)
    })

    it('lets a GPS reviewer replace, add and remove crew on a recorded visit, with audit and payroll', async () => {
      const crewService = await import('./gps-visit-crew.service.server')
      vi.setSystemTime(new Date('2026-11-17T20:00:00+04:00'))
      // A fourth hourly worker who was really in the vehicle.
      await sql().query(
        `insert into "user"(id, name, email, email_verified, roles, access_state) values ('gps-hourly-d', 'გიგა მონტაჟნიკი', 'd@gps.local', true, 'employee', 'active')`,
      )
      await sql().query(
        `insert into employee(user_id, full_name, status, employment_revision) values ('gps-hourly-d', 'გიგა მონტაჟნიკი', 'active', 1)`,
      )
      await sql().query(
        `insert into employee_employment_period(employee_id, start_date, end_date) select id, '2026-01-01', null from employee where user_id = 'gps-hourly-d'`,
      )
      await sql().query(
        `insert into employee_salary_term(employee_id, version, effective_from, kind, amount_minor, amount_basis, currency, actor_id, reason)
         select id, 1, '2026-01-01', 'hourly', 1800, 'net', 'GEL', 'gps-admin', 'საათობრივი ტარიფი' from employee where user_id = 'gps-hourly-d'`,
      )
      await insertSleepModeVisit(deviceId, '2026-11-17')
      await presenceService.processGpsGeofencePresence({
        now: new Date('2026-11-17T16:00:00Z'),
      })
      const ids = Object.fromEntries(
        (
          await sql().query<{ user_id: string; id: string }>(
            `select user_id, id from employee`,
          )
        ).rows.map((row) => [row.user_id, row.id]),
      )
      const visitId = (
        await sql().query<{ id: string }>(`select id from gps_job_visit`)
      ).rows[0].id
      const gpsItem = async (userId: string) =>
        (
          await payrollReviewService.readEmployeeAttendancePayrollDetail(
            hrActor,
            { month: '2026-11', userId },
          )
        ).items.find((item) => item.itemKind === 'gps_job_earning')
      // HR approves Luka's GPS time before anyone notices he stayed behind.
      const approved = (await gpsItem('gps-hourly-b'))!
      await payrollReviewService.saveAttendancePayrollDecision(hrActor, {
        month: '2026-11',
        userId: 'gps-hourly-b',
        itemKey: approved.itemKey,
        itemKind: 'gps_job_earning',
        expectedVersion: 0,
        sourceHash: approved.sourceHash,
        action: 'approved',
        requestId: randomUUID(),
      })
      expect((await gpsItem('gps-hourly-b'))?.reviewStatus).toBe('approved')

      const correct = (
        actor: Actor | null,
        change: {
          removeEmployeeId?: string | null
          addEmployeeId?: string | null
        },
      ) =>
        crewService.correctGpsVisitCrew(actor, {
          visitId,
          removeEmployeeId: change.removeEmployeeId ?? null,
          addEmployeeId: change.addEmployeeId ?? null,
          reason: 'ლუკას ნაცვლად გიგა წავიდა',
        })
      const worker: Actor = {
        ...hrActor,
        id: 'gps-hourly-a',
        roles: ['employee'],
      }
      await expect(
        correct(null, { removeEmployeeId: ids['gps-hourly-b'] }),
      ).rejects.toThrow()
      await expect(
        correct(worker, { removeEmployeeId: ids['gps-hourly-b'] }),
      ).rejects.toThrow()
      // Nobody changes their own GPS pay.
      await expect(
        correct(hrActor, { addEmployeeId: ids['gps-hr'] }),
      ).rejects.toThrow('საკუთარი GPS ანაზღაურების')

      // Replace Luka with Giga: Giga gets the visit's times, Luka's approved time stops counting.
      await correct(hrActor, {
        removeEmployeeId: ids['gps-hourly-b'],
        addEmployeeId: ids['gps-hourly-d'],
      })
      expect(
        (
          await sql().query(
            `select u.id as user_id, c.outcome, c.on_site_seconds, c.revision
             from gps_job_visit_crew c join employee e on e.id = c.employee_id join "user" u on u.id = e.user_id order by u.id`,
          )
        ).rows,
      ).toEqual([
        {
          user_id: 'gps-fixed-c',
          outcome: 'recorded',
          on_site_seconds: 7200,
          revision: 0,
        },
        {
          user_id: 'gps-hourly-a',
          outcome: 'recorded',
          on_site_seconds: 7200,
          revision: 0,
        },
        {
          user_id: 'gps-hourly-b',
          outcome: 'removed',
          on_site_seconds: 7200,
          revision: 1,
        },
        {
          user_id: 'gps-hourly-d',
          outcome: 'recorded',
          on_site_seconds: 7200,
          revision: 0,
        },
      ])
      expect(
        (
          await sql().query(
            `select actor_id, source, removed_employee_id, added_employee_id, reason from gps_job_visit_crew_change`,
          )
        ).rows,
      ).toEqual([
        {
          actor_id: 'gps-hr',
          source: 'hr_correction',
          removed_employee_id: ids['gps-hourly-b'],
          added_employee_id: ids['gps-hourly-d'],
          reason: 'ლუკას ნაცვლად გიგა წავიდა',
        },
      ])
      expect(await gpsItem('gps-hourly-b')).toBeUndefined()
      expect(await gpsItem('gps-hourly-d')).toMatchObject({
        reviewStatus: 'needs_review',
        formula: expect.objectContaining({ onSiteSeconds: 7200 }),
      })
      await expect(
        correct(hrActor, { removeEmployeeId: ids['gps-hourly-b'] }),
      ).rejects.toThrow('ამ ვიზიტზე არ ითვლება')
      await expect(
        correct(hrActor, { addEmployeeId: ids['gps-hourly-d'] }),
      ).rejects.toThrow('უკვე ამ ვიზიტის შემსრულებლებს შორისაა')

      // Adding Luka back never revives the old approval: his time waits for a new decision. The
      // reason is optional; an empty one stores a default note.
      await crewService.correctGpsVisitCrew(hrActor, {
        visitId,
        removeEmployeeId: null,
        addEmployeeId: ids['gps-hourly-b'],
        reason: '',
      })
      expect(
        (
          await sql().query(
            `select reason from gps_job_visit_crew_change where added_employee_id = $1`,
            [ids['gps-hourly-b']],
          )
        ).rows,
      ).toEqual([{ reason: 'GPS ვიზიტის შემსრულებლები შესწორდა' }])
      expect(await gpsItem('gps-hourly-b')).toMatchObject({
        reviewStatus: 'needs_review',
        flags: expect.arrayContaining(['stale_override']),
      })

      // A month already paid to a person refuses moving GPS pay to or from them.
      await sql().query(
        `insert into payroll_payment(employee_id,month,stage,base_minor,bonus_minor,premium_minor,compensation_minor,fine_minor,total_minor,paid_on,actor_id,request_id,command_hash)
         values ($1,'2026-11-01','salary',100,0,0,0,0,100,'2026-12-05','gps-admin',$2,$3)`,
        [ids['gps-fixed-c'], randomUUID(), 'c'.repeat(64)],
      )
      await expect(
        correct(hrActor, { removeEmployeeId: ids['gps-fixed-c'] }),
      ).rejects.toThrow('გაცემულია')

      const view = await crewService.readGpsVisitCrew(hrActor, { visitId })
      expect(view.crew.map((member) => [member.name, member.outcome])).toEqual([
        ['გიგა მონტაჟნიკი', 'recorded'],
        ['დათო მონტაჟნიკი', 'recorded'],
        ['ლუკა მონტაჟნიკი', 'recorded'],
        ['ნინო ფიქსირებული', 'recorded'],
      ])
      expect(view.history).toHaveLength(2)
      expect(view.candidates.map((person) => person.name)).not.toContain(
        'გიგა მონტაჟნიკი',
      )
    })

    it('returns a session GPS closed for a removed person to review', async () => {
      const crewService = await import('./gps-visit-crew.service.server')
      vi.setSystemTime(new Date('2026-11-17T20:00:00+04:00'))
      await insertSleepModeVisit(deviceId, '2026-11-17')
      await presenceService.processGpsGeofencePresence({
        now: new Date('2026-11-17T16:00:00Z'),
      })
      const visit = (
        await sql().query<{ id: string }>(`select id from gps_job_visit`)
      ).rows[0]
      // Dato's after-hours session that the job zone fallback closed at the trip start, already
      // approved by a reviewer.
      const sessionId = (
        await sql().query<{ id: string }>(
          `insert into attendance_session(
            employee_id, request_id, work_date, timezone, schedule_effective_from,
            expected_start_at, expected_end_at, started_at, ended_at, original_started_at, original_ended_at,
            review_state, cutoff_kind, schedule_cutoff_at
          )
          select id, $1, '2026-11-16', 'Asia/Tbilisi', '2026-01-01',
                 '2026-11-16T06:00:00Z', '2026-11-16T15:00:00Z',
                 '2026-11-17T05:00:00Z', '2026-11-17T06:30:00Z', '2026-11-17T05:00:00Z', '2026-11-17T06:30:00Z',
                 'approved', 'after_hours', '2026-11-17T06:00:00Z'
          from employee where user_id = 'gps-hourly-a' returning id`,
          [randomUUID()],
        )
      ).rows[0].id
      await sql().query(
        `insert into attendance_gps_departure(session_id, employee_id, job_id, device_id, trigger, outcome, departed_at, visit_id)
         select $1, id, $2, $3, 'job_arrival', 'closed', '2026-11-17T06:30:00Z', $4 from employee where user_id = 'gps-hourly-a'`,
        [sessionId, jobId, deviceId, visit.id],
      )
      const dato = (
        await sql().query<{ id: string }>(
          `select id from employee where user_id = 'gps-hourly-a'`,
        )
      ).rows[0].id
      await crewService.correctGpsVisitCrew(hrActor, {
        visitId: visit.id,
        removeEmployeeId: dato,
        addEmployeeId: null,
        reason: 'დათო ოფისში დარჩა',
      })
      expect(
        (
          await sql().query(
            `select s.review_state, s.ended_at, d.crew_corrected_at is not null as marked
             from attendance_session s join attendance_gps_departure d on d.session_id = s.id`,
          )
        ).rows,
      ).toEqual([
        {
          review_state: 'pending',
          ended_at: new Date('2026-11-17T06:30:00Z'),
          marked: true,
        },
      ])
      expect(
        (
          await sql().query(
            `select action, reason from attendance_audit where target_id = $1`,
            [sessionId],
          )
        ).rows,
      ).toEqual([
        {
          action: 'attendance.gps_crew_corrected',
          reason: 'დათო ოფისში დარჩა',
        },
      ])
    })

    it('moves an open visit to the job crew right after the job crew changes', async () => {
      const crewService = await import('./gps-visit-crew.service.server')
      // The vehicle is still inside the zone: the visit stays open.
      await insertFix(deviceId, '2026-11-21T07:00:00Z', INSIDE_LAT, INSIDE_LNG)
      await insertFix(deviceId, '2026-11-21T07:05:00Z', INSIDE_LAT, INSIDE_LNG)
      await presenceService.processGpsGeofencePresence({
        now: new Date('2026-11-21T07:10:00Z'),
      })
      const ids = Object.fromEntries(
        (
          await sql().query<{ user_id: string; id: string }>(
            `select user_id, id from employee`,
          )
        ).rows.map((row) => [row.user_id, row.id]),
      )
      const inZone = async () =>
        [
          ...(
            await presenceService.readEmployeesInGpsZone(applicationDatabase!, [
              ids['gps-hourly-a'],
              ids['gps-hourly-b'],
              ids['gps-hr'],
            ])
          ).keys(),
        ].sort()
      expect(await inZone()).toEqual(
        [ids['gps-hourly-a'], ids['gps-hourly-b']].sort(),
      )
      // The job's crew is now Dato and the HR manager: Luka leaves the open visit at once.
      await applicationDatabase!.transaction((tx) =>
        crewService.syncOpenVisitCrew(tx, {
          jobId,
          userIds: ['gps-hourly-a', 'gps-hr'],
          actorId: 'gps-admin',
        }),
      )
      expect(await inZone()).toEqual(
        [ids['gps-hourly-a'], ids['gps-hr']].sort(),
      )
      expect(
        (
          await sql().query(
            `select source, removed_employee_id, added_employee_id from gps_job_visit_crew_change order by removed_employee_id nulls last`,
          )
        ).rows,
      ).toEqual(
        expect.arrayContaining([
          {
            source: 'job_assignment',
            removed_employee_id: ids['gps-hourly-b'],
            added_employee_id: null,
          },
          {
            source: 'job_assignment',
            removed_employee_id: ids['gps-fixed-c'],
            added_employee_id: null,
          },
          {
            source: 'job_assignment',
            removed_employee_id: null,
            added_employee_id: ids['gps-hr'],
          },
        ]),
      )
      // Saving the same crew again changes nothing.
      await applicationDatabase!.transaction((tx) =>
        crewService.syncOpenVisitCrew(tx, {
          jobId,
          userIds: ['gps-hourly-a', 'gps-hr'],
          actorId: 'gps-admin',
        }),
      )
      expect(
        (
          await sql().query(
            `select count(*)::int as total from gps_job_visit_crew_change`,
          )
        ).rows[0].total,
      ).toBe(3)
    })

    it('records travel legs once from office crossings and job visits, and pays each leg to its recorded crew', async () => {
      const travelService = await import('./gps-travel.service.server')
      const distanceService =
        await import('./gps-travel-distance.service.server')
      const crewService = await import('./gps-visit-crew.service.server')
      const { DEFAULT_PAYROLL_RATE_RULES } =
        await import('#/features/payroll/rates/payroll-rates.rules')
      vi.setSystemTime(new Date('2026-11-18T12:00:00+04:00'))
      // No routing provider here: legs are planned from the straight line and the speeds.
      vi.stubEnv('GEOAPIFY_API_KEY', '')
      const OFFICE_LAT = 41.69
      const OFFICE_LNG = 44.8
      await sql().query(
        `insert into company_office(version, latitude, longitude, diameter, actor_id) values (1, $1, $2, 200, 'gps-admin')`,
        [OFFICE_LAT, OFFICE_LNG],
      )
      // A saved November version keeps travel on (decision 9): 65 km/h in Tbilisi, 100 km/h outside.
      await sql().query(
        `insert into payroll_rate_policy(version, effective_month, rules, actor_id, reason)
         values (1, '2026-11-01', $1::jsonb, 'gps-admin', 'GPS გზის ანაზღაურება')`,
        [
          JSON.stringify({
            ...DEFAULT_PAYROLL_RATE_RULES,
            gpsTravel: {
              ...DEFAULT_PAYROLL_RATE_RULES.gpsTravel,
              enabled: true,
            },
          }),
        ],
      )
      const jobB = (
        await sql().query<{ id: string }>(
          `insert into job(request_id, title, kind, status, longitude, latitude, created_by, gps_device_id)
           values ($1, 'სარეკლამო დაფა', 'installation', 'pending', 44.85, 41.75, 'gps-admin', $2) returning id`,
          [randomUUID(), deviceId],
        )
      ).rows[0].id
      const ids = Object.fromEntries(
        (
          await sql().query<{ user_id: string; id: string }>(
            `select user_id, id from employee`,
          )
        ).rows.map((row) => [row.user_id, row.id]),
      )
      const fix = async (iso: string, lat: number, lng: number) =>
        (
          await sql().query<{ id: string }>(
            `insert into gps_position(device_id, fingerprint, fix_at, received_at, valid, latitude, longitude, speed_kmh, course)
             values ($1, $2, $3::timestamptz, $3::timestamptz, true, $4, $5, 0, 0) returning id`,
            [deviceId, randomBytes(16).toString('hex'), iso, lat, lng],
          )
        ).rows[0].id
      const crossing = async (kind: 'exit' | 'entry', iso: string) => {
        const fixId = await fix(iso, OFFICE_LAT, OFFICE_LNG)
        await sql().query(
          `insert into gps_office_crossing(device_id, kind, crossed_at, fix_id, office_version) values ($1, $2, $3::timestamptz, $4, 1)`,
          [deviceId, kind, iso, fixId],
        )
      }
      const visit = async (
        visitJobId: string,
        entryIso: string,
        exitIso: string,
        crew: string[],
      ) => {
        const entryFix = await fix(entryIso, JOB_LAT, JOB_LNG)
        const exitFix = await fix(exitIso, JOB_LAT, JOB_LNG)
        const seconds =
          (new Date(exitIso).getTime() - new Date(entryIso).getTime()) / 1000
        const id = (
          await sql().query<{ id: string }>(
            `insert into gps_job_visit(job_id, device_id, work_date, timezone, geofence_version, geofence_diameter,
               entry_fix_id, exit_fix_id, confirmed_entry_at, confirmed_exit_at, on_site_seconds, status)
             values ($1, $2, ($4::timestamptz at time zone 'Asia/Tbilisi')::date, 'Asia/Tbilisi', 0, 200,
               $3, $5, $4::timestamptz, $6::timestamptz, $7, 'completed') returning id`,
            [
              visitJobId,
              deviceId,
              entryFix,
              entryIso,
              exitFix,
              exitIso,
              seconds,
            ],
          )
        ).rows[0].id
        for (const uid of crew)
          await sql().query(
            `insert into gps_job_visit_crew(visit_id, employee_id, user_id, outcome, on_site_seconds) values ($1, $2, $3, 'recorded', $4)`,
            [id, ids[uid], uid, seconds],
          )
        return id
      }

      // Tuesday 17 November, shift 10:00-19:00. Office 19:05 -> A 19:40-20:40 (both crew) ->
      // B 21:00-22:00 (Dato only) -> office 22:40.
      await crossing('exit', '2026-11-17T15:05:00Z')
      const visitA = await visit(
        jobId,
        '2026-11-17T15:40:00Z',
        '2026-11-17T16:40:00Z',
        ['gps-hourly-a', 'gps-hourly-b'],
      )
      await visit(jobB, '2026-11-17T17:00:00Z', '2026-11-17T18:00:00Z', [
        'gps-hourly-a',
      ])
      await crossing('entry', '2026-11-17T18:40:00Z')

      const now = new Date('2026-11-17T19:00:00Z')
      expect(await travelService.processGpsTravelLegs({ now })).toEqual({
        devicesProcessed: 1,
        legsRecorded: 3,
        routesFilled: 0,
      })
      expect(
        (await travelService.processGpsTravelLegs({ now })).legsRecorded,
      ).toBe(0)
      expect(
        (
          await sql().query(
            `select l.origin_kind, l.destination_kind, l.work_date::text as work_date,
               to_char(l.departed_at at time zone 'UTC', 'HH24:MI') as departed,
               to_char(l.arrived_at at time zone 'UTC', 'HH24:MI') as arrived,
               l.office_distance_job_id is not null as office_leg,
               (select count(*)::int from gps_travel_leg_crew_visit c where c.leg_id = l.id) as crew_visits
             from gps_travel_leg l order by l.departed_at`,
          )
        ).rows,
      ).toEqual([
        {
          origin_kind: 'office_exit',
          destination_kind: 'visit_entry',
          work_date: '2026-11-17',
          departed: '15:05',
          arrived: '15:40',
          office_leg: true,
          crew_visits: 1,
        },
        {
          origin_kind: 'visit_exit',
          destination_kind: 'visit_entry',
          work_date: '2026-11-17',
          departed: '16:40',
          arrived: '17:00',
          office_leg: false,
          crew_visits: 1,
        },
        {
          origin_kind: 'visit_exit',
          destination_kind: 'office_entry',
          work_date: '2026-11-17',
          departed: '18:00',
          arrived: '18:40',
          office_leg: true,
          crew_visits: 1,
        },
      ])

      const travelItems = async (userId: string) =>
        (
          await payrollReviewService.readEmployeeAttendancePayrollDetail(
            hrActor,
            { month: '2026-11', userId },
          )
        ).items.filter((item) => item.itemKind === 'gps_travel')
      // Dato rode all three legs; Luka only the outbound leg to job A.
      const dato = await travelItems('gps-hourly-a')
      expect(dato).toHaveLength(3)
      for (const item of dato) {
        const travel = item.formula.travel!
        expect(item.reviewStatus).toBe('needs_review')
        expect(item.calculatedSeconds).toBe(
          Math.min(travel.actualSeconds!, travel.plannedSeconds),
        )
      }
      const [lukaOut] = await travelItems('gps-hourly-b')
      expect(lukaOut.formula.travel).toMatchObject({
        originKind: 'office_exit',
        toJobTitle: 'ბანერის მონტაჟი',
        distanceSource: 'computed',
      })

      // Approval moves Luka's travel into salary.
      await payrollReviewService.saveAttendancePayrollDecision(hrActor, {
        month: '2026-11',
        userId: 'gps-hourly-b',
        itemKey: lukaOut.itemKey,
        itemKind: 'gps_travel',
        expectedVersion: 0,
        sourceHash: lukaOut.sourceHash,
        action: 'approved',
        requestId: randomUUID(),
      })
      const approved =
        await payrollReviewService.readEmployeeAttendancePayrollDetail(
          hrActor,
          { month: '2026-11', userId: 'gps-hourly-b' },
        )
      expect(approved.breakdown.gpsTravelSeconds).toBe(
        lukaOut.calculatedSeconds,
      )
      expect(approved.breakdown.gpsAmountMinor).toBe(
        lukaOut.calculatedAmountMinor,
      )

      // HR's road distance replaces the computed one for the office legs of job A.
      const worker: Actor = {
        ...hrActor,
        id: 'gps-hourly-a',
        roles: ['employee'],
      }
      await expect(
        distanceService.saveJobTravelDistance(worker, {
          jobId,
          distanceKm: 80,
        }),
      ).rejects.toThrow()
      expect(
        await distanceService.saveJobTravelDistance(hrActor, {
          jobId,
          distanceKm: 80,
        }),
      ).toEqual({ effectiveMonth: '2000-01', distanceMeters: 80000 })
      const [overridden] = await travelItems('gps-hourly-b')
      expect(overridden.formula.travel).toMatchObject({
        distanceSource: 'hr_override',
        overrideMeters: 80000,
        // Both points are in Tbilisi and no route is known: 80 km at 65 km/h.
        plannedSeconds: Math.round((80 / 65) * 3600),
      })
      // The changed plan reopens the approval.
      expect(overridden.reviewStatus).toBe('needs_review')
      expect(overridden.flags).toContain('stale_override')

      // Once October is paid, a new correction applies from November, the first unpaid month.
      await sql().query(
        `insert into payroll_payment(employee_id,month,stage,base_minor,bonus_minor,premium_minor,compensation_minor,fine_minor,total_minor,paid_on,actor_id,request_id,command_hash)
         values ($1,'2026-10-01','salary',100,0,0,0,0,100,'2026-11-05','gps-admin',$2,$3)`,
        [ids['gps-fixed-c'], randomUUID(), 'd'.repeat(64)],
      )
      expect(
        await distanceService.saveJobTravelDistance(hrActor, {
          jobId,
          distanceKm: 80,
        }),
      ).toEqual({ effectiveMonth: '2026-11', distanceMeters: 80000 })

      // Removing Luka from visit A takes the outbound leg away from him.
      await crewService.correctGpsVisitCrew(hrActor, {
        visitId: visitA,
        removeEmployeeId: ids['gps-hourly-b'],
        addEmployeeId: null,
        reason: 'ლუკა ოფისში დარჩა',
      })
      expect(await travelItems('gps-hourly-b')).toEqual([])
      expect(await travelItems('gps-hourly-a')).toHaveLength(3)

      // Wednesday: the vehicle drops the crew home after job B and never re-enters the office.
      await visit(jobB, '2026-11-18T14:00:00Z', '2026-11-18T15:00:00Z', [
        'gps-hourly-a',
      ])
      const early = new Date('2026-11-18T20:00:00Z')
      expect(
        (await travelService.processGpsTravelLegs({ now: early })).legsRecorded,
      ).toBe(0)
      const late = new Date('2026-11-19T07:30:00Z')
      expect(
        (await travelService.processGpsTravelLegs({ now: late })).legsRecorded,
      ).toBe(1)
      const notReturned = (await travelItems('gps-hourly-a')).find(
        (item) => item.date === '2026-11-18',
      )
      expect(notReturned?.flags).toContain('gps_travel_not_returned')
      expect(notReturned?.formula.travel?.arrivedAt).toBeNull()

      // With our OSRM server and a Geoapify key, legs get the road route from OSRM first. OSRM
      // is down for the first request, so Geoapify answers that leg. The second job B -> office
      // drive reuses an earlier leg's route, with its provider, without another request.
      vi.stubEnv('ROUTING_OSRM_URL', 'http://osrm:5000')
      vi.stubEnv('GEOAPIFY_API_KEY', 'test_key_1234567890')
      let osrmRequests = 0
      const routing = vi.fn().mockImplementation((url: URL) => {
        if (new URL(url).host !== 'osrm:5000')
          return new Response(
            JSON.stringify({
              features: [{ properties: { distance: 9100, time: 1140 } }],
            }),
            { status: 200 },
          )
        osrmRequests++
        return osrmRequests === 1
          ? new Response('{}', { status: 503 })
          : new Response(
              JSON.stringify({
                code: 'Ok',
                routes: [{ distance: 9100, duration: 1140 }],
              }),
              { status: 200 },
            )
      })
      vi.stubGlobal('fetch', routing)
      expect(
        (await travelService.processGpsTravelLegs({ now: late })).routesFilled,
      ).toBe(4)
      // Three OSRM requests, one of which failed and was answered by Geoapify.
      expect(osrmRequests).toBe(3)
      expect(routing).toHaveBeenCalledTimes(4)
      const providers = (
        await sql().query(
          `select route_provider, count(*)::int as legs from gps_travel_leg
           where route_meters is not null group by route_provider order by route_provider`,
        )
      ).rows
      expect(providers).toEqual([
        { route_provider: 'geoapify', legs: 1 },
        { route_provider: 'osrm', legs: 3 },
      ])
      const routed = (await travelItems('gps-hourly-a')).find(
        (item) => item.date === '2026-11-18',
      )
      expect(routed?.formula.travel).toMatchObject({
        distanceSource: 'route',
        plannedMeters: 9100,
        plannedSeconds: 1140,
      })
      expect(['osrm', 'geoapify']).toContain(
        routed?.formula.travel?.routeProvider,
      )
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
    })

    it('keeps GPS apart until a GPS reviewer approves it, then pays each second once', async () => {
      vi.setSystemTime(new Date('2026-11-17T20:00:00+04:00'))

      // Scheduled Tuesday: gps-hourly-b (15 GEL/h) clocks in 10:00-19:00, gps-hourly-a is still clocked in.
      await sql().query(
        `insert into attendance_session(
          employee_id, request_id, work_date, timezone, schedule_effective_from,
          expected_start_at, expected_end_at, started_at, ended_at, original_started_at, original_ended_at, review_state
        )
        select id, $1, '2026-11-17', 'Asia/Tbilisi', '2026-01-01',
               '2026-11-17T06:00:00Z', '2026-11-17T15:00:00Z',
               '2026-11-17T06:00:00Z', '2026-11-17T15:00:00Z',
               '2026-11-17T06:00:00Z', '2026-11-17T15:00:00Z', 'approved'
        from employee where user_id = 'gps-hourly-b'`,
        [randomUUID()],
      )
      await sql().query(
        `insert into attendance_session(
          employee_id, request_id, work_date, timezone, schedule_effective_from,
          expected_start_at, expected_end_at, started_at, original_started_at
        )
        select id, $1, '2026-11-17', 'Asia/Tbilisi', '2026-01-01',
               '2026-11-17T06:00:00Z', '2026-11-17T15:00:00Z', '2026-11-17T06:00:00Z', '2026-11-17T06:00:00Z'
        from employee where user_id = 'gps-hourly-a'`,
        [randomUUID()],
      )
      await insertSleepModeVisit(deviceId, '2026-11-17')
      await presenceService.processGpsGeofencePresence({
        now: new Date('2026-11-17T16:00:00Z'),
      })

      // GPS neither closed the open session nor added one.
      expect(
        (
          await sql().query(
            `select count(*)::int as total, count(*) filter (where ended_at is null)::int as open
             from attendance_session`,
          )
        ).rows[0],
      ).toEqual({ total: 2, open: 1 })

      const attendanceView =
        await companyAttendanceService.readCompanyAttendanceUser(adminActor, {
          userId: 'gps-hourly-b',
          date: '2026-11-17',
          period: 'week',
        })
      expect(attendanceView?.sessions).toHaveLength(1)
      expect(attendanceView?.gpsVisits).toHaveLength(1)
      expect(attendanceView?.gpsVisits[0]).toMatchObject({
        jobTitle: 'ბანერის მონტაჟი',
        workDate: '2026-11-17',
        onSiteSeconds: 7200,
        visitStatus: 'completed',
      })

      // Before approval: salary is the 9h clock-in at 15 GEL; GPS (2h + 20m) at 15 GEL waits apart.
      const readDetail = () =>
        payrollReviewService.readEmployeeAttendancePayrollDetail(hrActor, {
          month: '2026-11',
          userId: 'gps-hourly-b',
        })
      const detail = await readDetail()
      expect(detail.canReviewGps).toBe(true)
      expect(detail.salaryNeedsReviewCount).toBe(0)
      expect(detail.hourlyPayableSeconds).toBe(9 * 3600)
      expect(detail.hourlyCalculatedMinor).toBe(13500)
      expect(detail.breakdown.totalWorkedSeconds).toBe(9 * 3600)
      expect(detail.breakdown.gpsSeconds).toBe(0)
      expect(detail.breakdown.pendingGpsSeconds).toBe(8400)
      expect(detail.breakdown.pendingGpsAmountMinor).toBe(3500)
      expect(detail.breakdown.gpsWaitingCount).toBe(1)
      const gpsItem = detail.items.find(
        (item) => item.itemKind === 'gps_job_earning',
      )!
      expect(gpsItem.reviewStatus).toBe('needs_review')
      expect(gpsItem.formula.overlapSeconds).toBe(7200)

      const decide = (
        expectedVersion: number,
        decision:
          | { action: 'approved' }
          | {
              action: 'overridden'
              overrideAmountMinor: number
              reason: string
            }
          | { action: 'voided'; reason: string },
      ) =>
        payrollReviewService.saveAttendancePayrollDecision(hrActor, {
          month: '2026-11',
          userId: 'gps-hourly-b',
          itemKey: gpsItem.itemKey,
          itemKind: 'gps_job_earning',
          expectedVersion,
          sourceHash: gpsItem.sourceHash,
          requestId: randomUUID(),
          ...decision,
        })

      // Attendance review alone cannot move GPS money into salary.
      await sql().query(
        `update "user" set permission_overrides = $1 where id = 'gps-hr'`,
        [JSON.stringify({ allow: [], deny: ['payroll.gps.review'] })],
      )
      await expect(decide(0, { action: 'approved' })).rejects.toThrow()
      expect((await readDetail()).canReviewGps).toBe(false)
      await sql().query(
        `update "user" set permission_overrides = default where id = 'gps-hr'`,
      )

      // Approval replaces the 2h of clock-in inside the zone: 7h clock-in + 2h20m GPS.
      await decide(0, { action: 'approved' })
      const approved = await readDetail()
      expect(approved.breakdown.gpsWaitingCount).toBe(0)
      expect(approved.breakdown.gpsAmountMinor).toBe(3500)
      expect(approved.hourlyPayableSeconds).toBe(7 * 3600 + 8400)
      expect(approved.hourlyCalculatedMinor).toBe(10500 + 3500)
      expect(
        approved.items.find((item) => item.itemKind === 'hourly_earning')!
          .formula.carvedGpsSeconds,
      ).toBe(7200)

      // An adjusted amount still replaces the same clock-in time.
      await decide(1, {
        action: 'overridden',
        overrideAmountMinor: 3000,
        reason: 'დამატებითი დრო არ ეკუთვნის',
      })
      const adjusted = await readDetail()
      expect(adjusted.breakdown.gpsAmountMinor).toBe(3000)
      expect(adjusted.hourlyCalculatedMinor).toBe(10500 + 3000)

      // Voiding returns the time to the clock-in counter.
      await decide(2, {
        action: 'voided',
        reason: 'თანამშრომელი არ იმყოფებოდა ობიექტზე',
      })
      const voided = await readDetail()
      expect(voided.breakdown.gpsAmountMinor).toBe(0)
      expect(voided.breakdown.gpsSeconds).toBe(0)
      expect(voided.breakdown.gpsWaitingCount).toBe(0)
      expect(voided.hourlyPayableSeconds).toBe(9 * 3600)
      expect(voided.hourlyCalculatedMinor).toBe(13500)
      expect(voided.salaryNeedsReviewCount).toBe(0)
    })

    it('deletes a tracker only when unused, keeps payroll evidence and restores it on re-adding', async () => {
      const mapDevices = async () =>
        (
          await managementService.readGpsMapDevices(hrActor, {
            q: '',
            includeDisabled: true,
          })
        ).devices
      const remove = (version: number, actor = hrActor) =>
        managementService.removeGpsDevice(actor, { id: deviceId, version })
      const evidence = async () =>
        (
          await sql().query(
            `select v.*, (select sum(c.on_site_seconds) from gps_job_visit_crew c where c.visit_id = v.id) as crew_seconds
             from gps_job_visit v order by v.id`,
          )
        ).rows

      await expect(
        managementService.removeGpsDevice(
          { ...hrActor, roles: ['employee'] },
          { id: deviceId, version: 1 },
        ),
      ).rejects.toThrow()

      await insertSleepModeVisit(deviceId, '2026-11-21')
      await presenceService.processGpsGeofencePresence({
        now: new Date('2026-11-21T10:00:00Z'),
      })
      const before = await evidence()
      expect(before).toHaveLength(1)

      expect(await remove(1)).toEqual({
        ok: false,
        reason: 'open_jobs',
        openJobs: 1,
      })
      await sql().query(`update job set status = 'rejected' where id = $1`, [
        jobId,
      ])
      // The finished job's visit is still running until the tracker leaves the zone.
      await sql().query(
        `update gps_job_presence set active_visit_id = $1 where device_id = $2`,
        [before[0].id, deviceId],
      )
      expect(await remove(1)).toEqual({ ok: false, reason: 'in_zone' })
      await sql().query(
        `update gps_job_presence set active_visit_id = null where device_id = $1`,
        [deviceId],
      )
      expect(await remove(7)).toEqual({ ok: false, reason: 'changed' })
      expect(await mapDevices()).toHaveLength(1)

      expect(await remove(1)).toEqual({ ok: true })
      expect(await mapDevices()).toEqual([])
      expect(await remove(2)).toEqual({ ok: false, reason: 'changed' })
      expect(await evidence()).toEqual(before)
      const history = await managementService.readGpsHistory(hrActor, {
        deviceId,
        from: '2026-11-21',
        to: '2026-11-21',
      })
      expect(history?.device).toMatchObject({ enabled: false })
      expect(history?.device.removedAt).toBeInstanceOf(Date)

      // After six months only the fixes the visit and the presence state reference remain.
      await insertFix(deviceId, '2026-11-21T12:00:00Z', 41.6, 44.6)
      await retentionService.purgeExpiredGpsPositions({
        now: new Date('2027-07-01T00:00:00Z'),
      })
      expect(
        (
          await sql().query(
            `select count(*)::int as total from gps_position where fix_at = '2026-11-21T12:00:00Z'`,
          )
        ).rows[0].total,
      ).toBe(0)
      expect(await evidence()).toEqual(before)

      const again = {
        id: null,
        version: null,
        name: 'ახალი სახელი',
        reportedId: '0860123456789012',
        phone: '+995 555 12 34 56',
        enabled: true,
      }
      expect(await managementService.saveGpsDevice(hrActor, again)).toBe(true)
      expect(await mapDevices()).toMatchObject([
        { id: deviceId, name: 'ახალი სახელი', enabled: true, version: 3 },
      ])
      // A registered tracker still cannot be added twice.
      expect(await managementService.saveGpsDevice(hrActor, again)).toBe(false)
      expect(
        (
          await sql().query(
            `select actor_id, after::json->>'removedAt' is not null as removal from gps_device_event order by occurred_at, id`,
          )
        ).rows,
      ).toEqual([
        { actor_id: 'gps-hr', removal: true },
        { actor_id: 'gps-hr', removal: false },
      ])
    })
  },
)
