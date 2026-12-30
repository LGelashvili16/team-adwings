// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import {
  createGpsDecodeErrorRecorder,
  createGpsIngest,
} from './gps-ingest.server'
import { gpsHistoryInput, gpsMapLimit, gpsMapSchema } from '../gps.schemas'
import type { Actor } from '#/lib/authorization/actor'
import type { Position } from './protocols/protocol'

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/db', () => ({ db: drizzle({ client }) }))
const url = process.env.GPS_TEST_DATABASE_URL
const client = new Client({ connectionString: url })
const owner: Actor = {
  id: 'gps-test-owner',
  name: 'მფლობელი',
  email: null,
  emailVerified: true,
  roles: ['owner'],
}
const reportedId = '009590038494'
const settings = {
  name: 'საცდელი მოწყობილობა',
  reportedId,
  phone: '+995 555 12 34 56',
  enabled: true,
}
const all = (input: { q?: string } = {}) =>
  gpsMapSchema.parse({ ...input, includeDisabled: true })

beforeAll(async () => {
  if (!url) return
  await client.connect()
  // Refuse to install the fixture in a database containing any application tables.
  const result = await client.query(
    "select count(*)::int as count from pg_tables where schemaname = 'public'",
  )
  if (result.rows[0].count !== 0)
    throw new Error('GPS test requires an empty disposable database')
  await client.query(readFileSync('drizzle/0041_gps_registry.sql', 'utf8'))
  await client.query(
    readFileSync('drizzle/0042_gps_position_history.sql', 'utf8'),
  )
  await client.query(
    readFileSync('drizzle/0043_gps_device_diagnostics.sql', 'utf8'),
  )
  await client.query(
    readFileSync('drizzle/0044_gps_position_battery.sql', 'utf8'),
  )
  await client.query(
    readFileSync('drizzle/0045_gps_telemetry_diagnostics.sql', 'utf8'),
  )
  await client.query(readFileSync('drizzle/0046_gps_device_phone.sql', 'utf8'))
  await client.query(
    readFileSync('drizzle/0119_gps_device_removal.sql', 'utf8'),
  )
})

afterAll(async () => {
  if (url) await client.end()
})

it.skipIf(!url)(
  'registers, persists, deduplicates and reads GPS fixes through the registry',
  async () => {
    const { readGpsMapDevices, saveGpsDevice } =
      await import('./gps-management.service.server')
    const read = async () => ({
      rows: (await readGpsMapDevices(owner, all())).devices,
    })
    expect(
      await saveGpsDevice(owner, { ...settings, id: null, version: null }),
    ).toBe(true)
    expect(
      await saveGpsDevice(owner, {
        ...settings,
        reportedId: '9590038494',
        id: null,
        version: null,
      }),
    ).toBe(false)
    const driver = createGpsIngest(drizzle({ client }))
    const newest: Position = {
      timestamp: '2026-11-21T09:00:00.000Z',
      valid: true,
      latitude: 41.7,
      longitude: 44.8,
      speedKmh: 10,
      course: 5,
      altitude: 430,
      batteryPercent: 63,
      satellites: 12,
      cellularSignal: 0,
      odometerKm: 123.4,
    }
    const receivedAt = new Date('2026-11-21T09:01:00.000Z')
    const send = (hex: string, position: Position, authenticated = true) =>
      driver(
        {
          protocol: 'jt808',
          type: '0200',
          deviceId: reportedId,
          replies: [],
          supported: true,
          authenticated,
          position,
        },
        hex,
        receivedAt,
      )

    await send('01', newest, false)
    expect((await read()).rows[0].position).toBeNull()
    await send('01', newest)
    await send('01', newest)
    await send('02', {
      ...newest,
      timestamp: '2026-11-21T08:00:00.000Z',
      latitude: 41,
    })
    await send('03', {
      ...newest,
      timestamp: '2026-11-21T09:00:30.000Z',
      valid: false,
      latitude: 42,
      batteryPercent: undefined,
    })
    expect(
      (await client.query('select count(*)::int as count from gps_position'))
        .rows[0].count,
    ).toBe(3)
    const [row] = (await read()).rows
    const mapped = await readGpsMapDevices(owner, gpsMapSchema.parse({}))
    expect(mapped.total).toBe(1)
    expect(mapped.devices[0]).toMatchObject({
      id: row.id,
      batteryPercent: 63,
      position: {
        latitude: newest.latitude,
        fixAt: new Date(newest.timestamp),
      },
    })
    expect(
      (await readGpsMapDevices(owner, gpsMapSchema.parse({ q: 'ზზზ' })))
        .devices,
    ).toEqual([])
    expect(row.lastContactAt).toEqual(receivedAt)
    expect(row.position).toMatchObject({
      latitude: newest.latitude,
      fixAt: new Date(newest.timestamp),
    })
    const { readGpsHistory } = await import('./gps-management.service.server')
    const history = await readGpsHistory(
      owner,
      gpsHistoryInput.parse({
        deviceId: row.id,
        from: '2026-11-20',
        to: '2026-11-20',
      }),
    )
    expect(history?.battery).toEqual({
      percent: 63,
      fixAt: new Date(newest.timestamp),
    })
    expect(history?.latestFix).toMatchObject({
      satellites: 12,
      cellularSignal: 0,
      odometerKm: 123.4,
    })
    expect(
      await saveGpsDevice(owner, {
        ...settings,
        id: row.id,
        version: row.version,
        name: 'ახალი სახელი',
        enabled: false,
      }),
    ).toBe(true)
    expect(
      await saveGpsDevice(owner, {
        ...settings,
        id: row.id,
        version: row.version,
      }),
    ).toBe(false)
    expect(await send('04', newest)).toBe(false)
    expect((await read()).rows[0]).toMatchObject({
      id: row.id,
      name: 'ახალი სახელი',
      enabled: false,
      position: row.position,
    })
    expect(
      (
        await client.query(
          'select count(*)::int as count from gps_device_event',
        )
      ).rows[0].count,
    ).toBe(2)

    const viewer: Actor = {
      ...owner,
      roles: ['supervisor'],
      permissionOverrides: { allow: [], deny: ['gps.manage'] },
    }
    expect((await readGpsMapDevices(viewer, all({ q: 'ახალი' }))).total).toBe(1)
    await expect(
      saveGpsDevice(viewer, { ...settings, id: null, version: null }),
    ).rejects.toThrow()
    await expect(
      readGpsMapDevices(
        {
          ...viewer,
          roles: ['employee'],
          permissionOverrides: {
            allow: ['manage.access', 'gps.read'],
            deny: [],
          },
        },
        all(),
      ),
    ).rejects.toThrow()
  },
)

it.skipIf(!url)(
  'reads only the selected tracker and Tbilisi dates as one thinned track',
  async () => {
    const { readGpsHistory, saveGpsDevice } =
      await import('./gps-management.service.server')
    await saveGpsDevice(owner, {
      ...settings,
      reportedId: '9590038495',
      id: null,
      version: null,
    })
    await saveGpsDevice(owner, {
      ...settings,
      reportedId: '9590038496',
      id: null,
      version: null,
    })
    const {
      rows: [device, other],
    } = await client.query<{ id: string }>(
      "select id from gps_device where reported_id in ('9590038495','9590038496') order by reported_id",
    )
    await client.query(
      `insert into gps_position
       (device_id, fingerprint, fix_at, received_at, valid, latitude, longitude, speed_kmh, course)
     select $1, n::text, '2026-11-20T20:00:00Z'::timestamptz + n * interval '1 second',
       '2026-11-21T17:00:00Z'::timestamptz, n <> 20, 41.7, 44.8,
       case when n between 5 and 7 then 20 else 0 end, 0
     from generate_series(-1, 20) n`,
      [device.id],
    )
    await client.query(
      `insert into gps_position
       (device_id, fingerprint, fix_at, received_at, valid, latitude, longitude, speed_kmh, course)
     values
       ($1, 'end', '2026-11-21T20:00:00Z', '2026-11-21T20:00:01Z', true, 41.7, 44.8, 0, 0),
       ($2, 'other', '2026-11-21T16:00:00Z', '2026-11-21T16:00:01Z', true, 42, 44.8, 0, 0)`,
      [device.id, other.id],
    )
    await client.query(
      "update gps_device set last_contact_at = '2026-11-21T20:00:01Z' where id = $1",
      [device.id],
    )
    const search = gpsHistoryInput.parse({
      deviceId: device.id,
      from: '2026-11-21',
      to: '2026-11-21',
    })
    const first = await readGpsHistory(owner, search)
    expect(first?.total).toBe(21)
    expect(first?.invalid).toBe(1)
    expect(first?.truncated).toBe(false)
    // Parked fixes collapse; movement, its neighbours and the period ends stay.
    expect(
      first?.track.map((fix) => [
        fix.fixAt.toISOString().slice(17, 19),
        fix.valid,
        fix.speedKmh,
      ]),
    ).toEqual([
      ['00', true, 0],
      ['04', true, 0],
      ['05', true, 20],
      ['06', true, 20],
      ['07', true, 20],
      ['08', true, 0],
      ['20', false, 0],
    ])
    expect(first?.device.lastContactAt?.toISOString()).toBe(
      '2026-11-21T20:00:01.000Z',
    )
    expect(first?.latestFix?.fixAt.toISOString()).toBe(
      '2026-11-21T20:00:00.000Z',
    )
    await expect(
      readGpsHistory({ ...owner, roles: ['employee'] }, search),
    ).rejects.toThrow()
  },
)

it.skipIf(!url)(
  'stores only the latest diagnostic by kind and keeps malformed traffic out of last contact',
  async () => {
    const { readGpsDiagnostics, readGpsMapDevices, saveGpsDevice } =
      await import('./gps-management.service.server')
    const id = '9590038497'
    await saveGpsDevice(owner, {
      ...settings,
      reportedId: id,
      id: null,
      version: null,
    })
    const {
      devices: [device],
    } = await readGpsMapDevices(owner, all({ q: id }))
    const db = drizzle({ client })
    const ingest = createGpsIngest(db)
    const saveError = createGpsDecodeErrorRecorder(db)
    const send = (type: string, receivedAt: Date, authenticated?: boolean) =>
      ingest(
        {
          protocol: 'jt808',
          deviceId: `00${id}`,
          type,
          supported: true,
          replies: [],
          authenticated,
        },
        '01',
        receivedAt,
      )
    const early = new Date('2026-11-21T10:00:00Z')
    const latest = new Date('2026-11-21T10:01:00Z')
    const errorTime = new Date('2026-11-21T10:02:00Z')
    await send('0100', early)
    await send('0102', early, true)
    await send('0002', latest, true)
    await send('0002', early, true)
    await send('0002', errorTime, false)
    await saveError(`00${id}`, errorTime, 'invalid_checksum')
    await saveError(`00${id}`, early, 'invalid_heartbeat')
    expect(await readGpsDiagnostics(owner, device.id)).toEqual(
      expect.arrayContaining([
        { kind: 'registration', receivedAt: early, errorCode: null },
        { kind: 'authentication', receivedAt: early, errorCode: null },
        { kind: 'heartbeat', receivedAt: latest, errorCode: null },
        {
          kind: 'decode_error',
          receivedAt: errorTime,
          errorCode: 'invalid_checksum',
        },
      ]),
    )
    expect(await readGpsDiagnostics(owner, device.id)).toHaveLength(4)
    expect(
      (await readGpsMapDevices(owner, all({ q: id }))).devices[0].lastContactAt,
    ).toEqual(latest)
    expect(() =>
      readGpsDiagnostics({ ...owner, roles: ['employee'] }, device.id),
    ).toThrow()
  },
)

it.skipIf(!url)(
  'limits the Jobs overlay after removing disabled and unlocated trackers',
  async () => {
    const { readGpsMapDevices } =
      await import('./gps-management.service.server')
    const q = 'GPS overlay eligibility fixture'
    const { rows: located } = await client.query<{ id: string }>(
      "insert into gps_device (name, reported_id, enabled) values ($1, '98000001', true), ($1, '98000002', false) returning id",
      [q],
    )
    for (const { id } of located) {
      await client.query(
        `insert into gps_position (device_id, fingerprint, fix_at, received_at, valid, latitude, longitude, speed_kmh, course)
       values ($1, 'fixture', '2026-11-21T08:00:00Z', '2026-11-21T08:00:00Z', true, 41, 44, 0, 0)`,
        [id],
      )
    }
    await client.query(
      `insert into gps_device (name, reported_id, last_contact_at)
     select $1, '99' || lpad(n::text, 6, '0'), '2026-11-21T09:00:00Z'::timestamptz
     from generate_series(1, $2::integer) n`,
      [q, gpsMapLimit],
    )
    const result = await readGpsMapDevices(owner, gpsMapSchema.parse({ q }))
    expect(result.total).toBe(1)
    expect(result.devices).toHaveLength(1)
    expect(result.devices[0]).toMatchObject({
      reportedId: '98000001',
      position: { latitude: 41 },
    })
    const directory = await readGpsMapDevices(owner, all({ q }))
    expect(directory.total).toBe(gpsMapLimit + 2)
    expect(directory.devices).toHaveLength(gpsMapLimit)
  },
)

it.skipIf(!url)(
  'lists enabled trackers by their latest battery report, most depleted first',
  async () => {
    const { readGpsBatteryLevels } =
      await import('./gps-management.service.server')
    const { rows } = await client.query<{ id: string; reported_id: string }>(
      `insert into gps_device (name, reported_id, enabled) values
       ('Low battery fixture critical', '97000001', true),
       ('Low battery fixture low', '97000002', true),
       ('Low battery fixture recharged', '97000003', true),
       ('Low battery fixture disabled', '97000004', false),
       ('Low battery fixture boundary', '97000005', true)
       returning id, reported_id`,
    )
    const ids = new Map(rows.map((row) => [row.reported_id, row.id]))
    const report = (reported: string, fixAt: string, battery: number | null) =>
      client.query(
        `insert into gps_position (device_id, fingerprint, fix_at, received_at, valid, latitude, longitude, speed_kmh, course, battery_percent)
         values ($1, $2, $3, $3, true, 41, 44, 0, 0, $4)`,
        [ids.get(reported), `battery-${reported}-${fixAt}`, fixAt, battery],
      )
    await report('97000001', '2026-11-21T08:00:00Z', 60)
    await report('97000001', '2026-11-21T09:00:00Z', 4)
    // A newer frame without a battery reading keeps the last known level.
    await report('97000001', '2026-11-21T09:30:00Z', null)
    await report('97000002', '2026-11-21T09:00:00Z', 18)
    await report('97000003', '2026-11-21T08:00:00Z', 5)
    await report('97000003', '2026-11-21T09:00:00Z', 90)
    await report('97000004', '2026-11-21T09:00:00Z', 2)
    await report('97000005', '2026-11-21T09:00:00Z', 25)

    const result = await readGpsBatteryLevels(owner)
    const fixtures = result.devices.filter((device) =>
      device.name.startsWith('Low battery fixture'),
    )
    // Charged trackers are listed after low ones; the list limit may cut the fullest ones off
    // when other tests left trackers behind, so only the depleted head is asserted exactly.
    expect(fixtures.map((device) => device.reportedId).slice(0, 2)).toEqual([
      '97000001',
      '97000002',
    ])
    expect(fixtures.map((device) => device.reportedId)).not.toContain(
      '97000004',
    )
    const percents = result.devices.map((device) => device.batteryPercent)
    expect(percents).toEqual([...percents].sort((a, b) => a - b))
    expect(fixtures[0]).toMatchObject({
      batteryPercent: 4,
      batteryReportedAt: new Date('2026-11-21T09:00:00Z'),
    })
    expect(result.total).toBeGreaterThanOrEqual(2)
    expect(Object.keys(fixtures[0]).sort()).toEqual([
      'batteryPercent',
      'batteryReportedAt',
      'id',
      'lastContactAt',
      'name',
      'reportedId',
    ])

    await expect(
      readGpsBatteryLevels({ ...owner, roles: ['production_specialist'] }),
    ).rejects.toThrow()
    // HR reads GPS but does not put trackers on jobs, so the company list is not theirs.
    await expect(
      readGpsBatteryLevels({ ...owner, roles: ['hr_manager'] }),
    ).rejects.toThrow()
    await expect(
      readGpsBatteryLevels({
        ...owner,
        roles: ['supervisor'],
        permissionOverrides: { allow: [], deny: ['jobs.assign'] },
      }),
    ).rejects.toThrow()
    expect(
      (
        await readGpsBatteryLevels({
          ...owner,
          roles: ['supervisor'],
          permissionOverrides: { allow: [], deny: ['gps.manage'] },
        })
      ).total,
    ).toBe(result.total)
  },
)
