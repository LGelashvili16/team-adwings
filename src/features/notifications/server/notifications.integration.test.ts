// @vitest-environment node
import 'dotenv/config'
import { randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type * as Service from './notifications.service.server'
import type { db as Database } from '#/db'
import type { Actor } from '#/lib/authorization/actor'

vi.mock('@tanstack/react-start/server-only', () => ({}))
const enabled = process.env.RUN_NOTIFICATIONS_DB_TESTS === '1'
const originalUrl = process.env.DATABASE_URL
const databaseName = `team_adwings_notifications_test_${randomBytes(8).toString('hex')}`
let admin: pg.Client | undefined
let connection: pg.Client | undefined
let database: typeof Database | undefined
let service: typeof Service
let created = false
let ownId: string
let foreignId: string
const actor: Actor = {
  id: 'inbox-a',
  name: 'ანა',
  email: null,
  emailVerified: false,
  roles: ['employee'],
}
function sql() {
  if (!connection) throw new Error('Isolated database is unavailable')
  return connection
}

describe.runIf(enabled)('notification inbox against PostgreSQL', () => {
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
    service = await import('./notifications.service.server')
    database = (await import('#/db')).db
    await sql().query(
      `INSERT INTO "user" (id, name, email) VALUES ('inbox-a', 'ანა', 'a@inbox.invalid'), ('inbox-b', 'ბექა', 'b@inbox.invalid')`,
    )
    const result = await sql().query(
      `INSERT INTO notification (recipient_id, title, body) VALUES ('inbox-a', 'განახლება', 'პირველი შეტყობინება'), ('inbox-b', 'პირადი', 'სხვა ანგარიშის შეტყობინება') RETURNING id, recipient_id`,
    )
    ownId = result.rows.find(
      (row: { recipient_id: string }) => row.recipient_id === actor.id,
    ).id
    foreignId = result.rows.find(
      (row: { recipient_id: string }) => row.recipient_id !== actor.id,
    ).id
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

  it('rejects direct unauthenticated reads and writes', async () => {
    await expect(
      service.listOwnNotifications(null, { limit: 5, offset: 0 }),
    ).rejects.toThrow()
    await expect(
      service.markOwnNotificationsSeen(null, { ids: [ownId] }),
    ).rejects.toThrow()
  })
  it('validates direct service input before persistence', async () => {
    await expect(
      service.listOwnNotifications(actor, { limit: 500, offset: -1 }),
    ).rejects.toThrow()
    await expect(
      service.markOwnNotificationsSeen(actor, { ids: ['invalid'] }),
    ).rejects.toThrow()
  })
  it('returns only the current inbox and a minimal serialized projection', async () => {
    const result = await service.listOwnNotifications(actor, {
      limit: 5,
      offset: 0,
    })
    expect(result).toEqual({
      unseenCount: 1,
      totalCount: 1,
      hasMore: false,
      items: [
        {
          id: ownId,
          title: 'განახლება',
          body: 'პირველი შეტყობინება',
          link: null,
          subjectName: null,
          createdAt: expect.any(String),
          seenAt: null,
        },
      ],
    })
  })
  it('resolves the subject name and link only within the reader current access', async () => {
    await sql().query(
      `INSERT INTO "user" (id, name, email, roles) VALUES ('subject-x', 'subject-x', 'x@inbox.invalid', 'employee'), ('reviewer-r', 'რევიუერი', 'r@inbox.invalid', 'hr_manager'), ('reviewer-t', 'ჯგუფი', 't@inbox.invalid', 'employee')`,
    )
    await sql().query(
      `INSERT INTO employee (user_id, username, full_name) VALUES ('subject-x', 'subject-x', 'ნინო ბერიძე'), ('reviewer-t', 'reviewer-t', 'ჯგუფი')`,
    )
    await sql().query(
      `INSERT INTO attendance_reviewer (reviewer_id, employee_id) SELECT 'reviewer-t', id FROM employee WHERE user_id = 'subject-x'`,
    )
    const destination = {
      kind: 'attendance' as const,
      userId: 'subject-x',
      workDate: '2026-11-05',
    }
    await database!.transaction((tx) =>
      service.deliverNotifications(tx, {
        eventKey: 'subject-test',
        recipientIds: ['reviewer-r', 'reviewer-t', 'subject-x'],
        title: 'დასწრების ჩანაწერები განსახილველია',
        body: 'სამუშაო დღე: 5 ნოემბერი, 2026. განხილვას ელოდება 1 ჩანაწერი.',
        destination,
        subjectUserId: 'subject-x',
        liveToast: false,
      }),
    )
    const stored = await sql().query(
      `SELECT recipient_id, subject_user_id FROM notification WHERE event_key = 'subject-test' ORDER BY recipient_id`,
    )
    // The subject's own copy never stores a subject reference.
    expect(stored.rows).toEqual([
      { recipient_id: 'reviewer-r', subject_user_id: 'subject-x' },
      { recipient_id: 'reviewer-t', subject_user_id: 'subject-x' },
      { recipient_id: 'subject-x', subject_user_id: null },
    ])
    const reader = (id: string, roles: Actor['roles']): Actor => ({
      ...actor,
      id,
      roles,
    })
    const first = async (who: Actor) =>
      (await service.listOwnNotifications(who, { limit: 1, offset: 0 }))
        .items[0]
    expect(await first(reader('reviewer-r', ['hr_manager']))).toMatchObject({
      subjectName: 'ნინო ბერიძე',
      link: {
        to: '/manage/attendance/$userId',
        params: { userId: 'subject-x' },
        search: { date: '2026-11-05' },
      },
    })
    // A reader whose grants no longer cover the subject sees neither the name nor the management link.
    expect(await first(reader('reviewer-t', ['employee']))).toMatchObject({
      subjectName: null,
      link: null,
    })
    expect(await first(reader('subject-x', ['employee']))).toMatchObject({
      subjectName: null,
      link: { to: '/timesheets', search: { month: '2026-11' } },
    })
    const repository = await import('./notifications.repository.server')
    const rows = await repository.listForRecipient('reviewer-t', 1, 0)
    expect(rows.items[0]).toMatchObject({
      subjectName: 'ნინო ბერიძე',
      subjectAssigned: true,
    })
    const unassigned = await repository.listForRecipient('reviewer-r', 1, 0)
    expect(unassigned.items[0].subjectAssigned).toBe(false)
    await sql().query(
      `DELETE FROM notification WHERE event_key = 'subject-test'`,
    )
  })
  it('ignores foreign IDs and preserves the first acknowledgement across concurrent requests', async () => {
    const results = await Promise.all([
      service.markOwnNotificationsSeen(actor, { ids: [ownId, foreignId] }),
      service.markOwnNotificationsSeen(actor, { ids: [ownId, foreignId] }),
    ])
    expect(
      results.reduce((total, result) => total + result.updatedCount, 0),
    ).toBe(1)
    const before = await service.listOwnNotifications(actor, {
      limit: 5,
      offset: 0,
    })
    expect(before.unseenCount).toBe(0)
    expect(before.items[0].seenAt).not.toBeNull()
    await service.markOwnNotificationsSeen(actor, { ids: [ownId] })
    expect(
      (await service.listOwnNotifications(actor, { limit: 5, offset: 0 }))
        .items[0].seenAt,
    ).toBe(before.items[0].seenAt)
    const foreign = await service.listOwnNotifications(
      { ...actor, id: 'inbox-b' },
      { limit: 5, offset: 0 },
    )
    expect(foreign.unseenCount).toBe(1)
    expect(foreign.items[0].seenAt).toBeNull()
  })
  it('restores unseen status only in the recipients own inbox', async () => {
    await expect(
      service.markOwnNotificationsUnseen(null, { ids: [ownId] }),
    ).rejects.toThrow()
    await expect(
      service.markOwnNotificationsUnseen(actor, { ids: ['invalid'] }),
    ).rejects.toThrow()
    await service.markOwnNotificationsSeen(
      { ...actor, id: 'inbox-b' },
      { ids: [foreignId] },
    )
    expect(
      await service.markOwnNotificationsUnseen(actor, {
        ids: [ownId, foreignId],
      }),
    ).toEqual({ updatedCount: 1 })
    expect(
      (await service.listOwnNotifications(actor, { limit: 5, offset: 0 }))
        .unseenCount,
    ).toBe(1)
    expect(
      (
        await service.listOwnNotifications(
          { ...actor, id: 'inbox-b' },
          { limit: 5, offset: 0 },
        )
      ).unseenCount,
    ).toBe(0)
    expect(
      await service.markOwnNotificationsUnseen(actor, { ids: [ownId] }),
    ).toEqual({ updatedCount: 0 })
  })
  it('bounds results and orders tied timestamps deterministically', async () => {
    await sql().query(
      `INSERT INTO notification (recipient_id, title, body, created_at) SELECT 'inbox-a', 'ახალი', 'განახლება', '2027-01-01T00:00:00Z' FROM generate_series(1, 6)`,
    )
    const first = await service.listOwnNotifications(actor, {
      limit: 5,
      offset: 0,
    })
    const next = await service.listOwnNotifications(actor, {
      limit: 5,
      offset: 5,
    })
    expect(first.items).toHaveLength(5)
    expect(first.hasMore).toBe(true)
    expect(next.items).toHaveLength(2)
    expect(next.hasMore).toBe(false)
    expect(
      new Set([...first.items, ...next.items].map((item) => item.id)).size,
    ).toBe(7)
  })
  it('deduplicates identities, excludes actor, filters inactive accounts and rolls back atomically', async () => {
    await sql().query(
      `INSERT INTO "user" (id,name,email,access_state) VALUES ('delivery-suspended','ტესტი','s@delivery.invalid','suspended'), ('delivery-invited','ტესტი','i@delivery.invalid','invited')`,
    )
    await sql().query(
      `INSERT INTO "user" (id,name,email) VALUES ('delivery-inactive','ტესტი','inactive@delivery.invalid'); INSERT INTO employee (user_id,username,full_name,status) VALUES ('delivery-inactive','delivery-inactive','ტესტი','inactive')`,
    )
    const input = {
      eventKey: 'delivery:test',
      recipientIds: [
        'inbox-a',
        'inbox-a',
        'inbox-b',
        'delivery-suspended',
        'delivery-invited',
        'delivery-inactive',
        'missing',
      ],
      actorId: 'inbox-b',
      title: 'განახლება',
      body: 'ინფორმაცია',
      destination: { kind: 'schedule' as const },
    }
    const inserted = await database!.transaction((tx) =>
      service.deliverNotifications(tx, input),
    )
    expect(inserted).toEqual([
      { id: expect.any(String), recipientId: 'inbox-a' },
    ])
    expect(
      await database!.transaction((tx) =>
        service.deliverNotifications(tx, input),
      ),
    ).toEqual([])
    await expect(
      database!.transaction(async (tx) => {
        await service.deliverNotifications(tx, {
          ...input,
          eventKey: 'delivery:rollback',
        })
        throw new Error('rollback')
      }),
    ).rejects.toThrow('rollback')
    expect(
      (
        await sql().query(
          `select id from notification where event_key = 'delivery:rollback'`,
        )
      ).rowCount,
    ).toBe(0)
    await expect(
      database!.transaction((tx) =>
        service.deliverNotifications(tx, { ...input, title: '' }),
      ),
    ).rejects.toThrow()
    const repository = await import('./notifications.repository.server')
    expect(
      await repository.liveNotification('inbox-b', inserted[0].id),
    ).toBeUndefined()
    expect(
      await repository.liveNotification('inbox-a', inserted[0].id),
    ).toMatchObject({ title: input.title, destination: input.destination })
    await sql().query(
      `UPDATE "user" SET access_state='suspended' WHERE id='inbox-a'`,
    )
    expect(
      await repository.liveNotification('inbox-a', inserted[0].id),
    ).toBeUndefined()
    await sql().query(
      `UPDATE "user" SET access_state='active' WHERE id='inbox-a'`,
    )
  })
  it('delivers legacy fanout above the per-call bound exactly once and rolls back all pages', async () => {
    await sql().query(`INSERT INTO "user" (id,name,email,access_state)
      SELECT 'fanout-' || n, 'ტესტი', 'fanout-' || n || '@inbox.invalid',
        CASE WHEN n = 10001 THEN 'invited' ELSE 'active' END
      FROM generate_series(1,10001) n`)
    const publication = (
      await sql().query(`INSERT INTO announcement
      (author_id,request_id,title,body) VALUES ('inbox-b',uuidv7(),'განცხადება','ინფორმაცია') RETURNING id`)
    ).rows[0]
    await sql().query(
      `INSERT INTO announcement_recipient (announcement_id,user_id)
      SELECT $1,id FROM "user" WHERE id LIKE 'fanout-%'`,
      [publication.id],
    )
    const deliver = () =>
      database!.transaction((tx) =>
        service.deliverAnnouncementNotifications(tx, {
          id: publication.id,
          title: 'განცხადება',
        }),
      )
    await expect(
      database!.transaction(async (tx) => {
        await service.deliverAnnouncementNotifications(tx, {
          id: publication.id,
          title: 'განცხადება',
        })
        throw new Error('rollback pages')
      }),
    ).rejects.toThrow('rollback pages')
    expect(
      (
        await sql().query(
          'SELECT id FROM notification WHERE announcement_id=$1',
          [publication.id],
        )
      ).rowCount,
    ).toBe(0)
    expect(await deliver()).toHaveLength(10001)
    expect(await deliver()).toEqual([])
    expect(
      (
        await sql().query(
          'SELECT count(*)::int AS count, bool_and(NOT live_toast) AS quiet FROM notification WHERE announcement_id=$1',
          [publication.id],
        )
      ).rows,
    ).toEqual([{ count: 10001, quiet: true }])
    const complaint = (
      await sql().query(`INSERT INTO complaint
      (submission_id,requester_id,title,description,category,visibility)
      VALUES (uuidv7(),'inbox-b','საჩივარი','ინფორმაცია','other','standard') RETURNING id`)
    ).rows[0]
    const activity = (
      await sql().query(
        `INSERT INTO complaint_activity
      (complaint_id,actor_id,action,body,revision) VALUES ($1,'inbox-b','created','ინფორმაცია',0) RETURNING id`,
        [complaint.id],
      )
    ).rows[0]
    await sql().query(
      `UPDATE "user" SET access_state='active' WHERE id='fanout-10001'`,
    )
    const recipientIds = Array.from(
      { length: 10001 },
      (_, i) => `fanout-${i + 1}`,
    )
    const complaintDelivery = () =>
      database!.transaction((tx) =>
        service.deliverComplaintNotifications(tx, {
          complaintId: complaint.id,
          activityId: activity.id,
          recipientIds: [...recipientIds, recipientIds[0]],
        }),
      )
    expect(await complaintDelivery()).toHaveLength(10001)
    expect(await complaintDelivery()).toEqual([])
    expect(
      (
        await sql().query(
          'SELECT count(*)::int AS count, bool_and(NOT live_toast) AS quiet FROM notification WHERE complaint_id=$1 AND complaint_activity_id=$2',
          [complaint.id, activity.id],
        )
      ).rows,
    ).toEqual([{ count: 10001, quiet: true }])
  }, 30000)
  it('keeps typed leave request filters inside the recipient scope', async () => {
    const result = await sql().query(
      `INSERT INTO leave_request (requester_id,kind,start_date,end_date,note) VALUES ('inbox-b','sick_leave','2026-11-11',null,'') RETURNING id`,
    )
    const leave =
      await import('#/features/leave/server/leave.repository.server')
    const own = await database!.transaction((tx) =>
      leave.list(tx, 'inbox-a', { requestId: result.rows[0].id }, 'inbox-a'),
    )
    expect(own.items).toEqual([])
  })
  it('clears all own unread pages while preserving another recipient', async () => {
    await expect(service.markAllOwnNotificationsSeen(null)).rejects.toThrow()
    await sql().query(
      `INSERT INTO notification(recipient_id,title,body) SELECT 'inbox-a','განახლება','შეტყობინება' FROM generate_series(1,60)`,
    )
    await sql().query(
      `UPDATE notification SET seen_at=null WHERE recipient_id='inbox-b'`,
    )
    const foreign = { ...actor, id: 'inbox-b' }
    const before = (
      await service.listOwnNotifications(foreign, { limit: 5, offset: 0 })
    ).unseenCount
    expect(
      (await service.markAllOwnNotificationsSeen(actor)).updatedCount,
    ).toBeGreaterThanOrEqual(60)
    expect(
      (await service.listOwnNotifications(actor, { limit: 5, offset: 0 }))
        .unseenCount,
    ).toBe(0)
    expect(
      (await service.listOwnNotifications(foreign, { limit: 5, offset: 0 }))
        .unseenCount,
    ).toBe(before)
    expect(
      (await service.markAllOwnNotificationsSeen(actor)).updatedCount,
    ).toBe(0)
  })
  it('deletes only the actors own notification without affecting other recipients or re-delivering', async () => {
    await expect(
      service.deleteOwnNotification(null, { id: ownId }),
    ).rejects.toThrow()
    await expect(
      service.deleteOwnNotification(actor, { id: 'invalid' }),
    ).rejects.toThrow()
    const delivered = await database!.transaction((tx) =>
      service.deliverNotifications(tx, {
        eventKey: 'delete:shared-event',
        recipientIds: ['inbox-a', 'inbox-b'],
        title: 'საერთო შეტყობინება',
        body: 'თითოეულ მომხმარებელს აქვს საკუთარი ასლი.',
      }),
    )
    const ownRow = delivered.find((row) => row.recipientId === 'inbox-a')!
    const otherRow = delivered.find((row) => row.recipientId === 'inbox-b')!
    expect(
      await service.deleteOwnNotification(actor, { id: otherRow.id }),
    ).toEqual({ deletedCount: 0 })
    expect(
      await service.deleteOwnNotification(actor, { id: ownRow.id }),
    ).toEqual({ deletedCount: 1 })
    expect(
      await service.deleteOwnNotification(actor, { id: ownRow.id }),
    ).toEqual({ deletedCount: 0 })
    const ownInbox = await service.listOwnNotifications(actor, {
      limit: 50,
      offset: 0,
    })
    expect(ownInbox.items.some((item) => item.id === ownRow.id)).toBe(false)
    const otherInbox = await service.listOwnNotifications(
      { ...actor, id: 'inbox-b' },
      { limit: 50, offset: 0 },
    )
    expect(otherInbox.items.some((item) => item.id === otherRow.id)).toBe(true)
    // Deduplication prevents re-delivering the deleted event to inbox-a.
    const redelivered = await database!.transaction((tx) =>
      service.deliverNotifications(tx, {
        eventKey: 'delete:shared-event',
        recipientIds: ['inbox-a', 'inbox-b'],
        title: 'საერთო შეტყობინება',
        body: 'თითოეულ მომხმარებელს აქვს საკუთარი ასლი.',
      }),
    )
    expect(redelivered).toEqual([])
  })
  it('deletes all own notifications while preserving other recipients', async () => {
    await expect(service.deleteAllOwnNotifications(null)).rejects.toThrow()
    const foreign = { ...actor, id: 'inbox-b' }
    const otherBefore = (
      await service.listOwnNotifications(foreign, { limit: 50, offset: 0 })
    ).totalCount
    expect(
      (await service.deleteAllOwnNotifications(actor)).deletedCount,
    ).toBeGreaterThan(0)
    expect(
      (await service.listOwnNotifications(actor, { limit: 50, offset: 0 }))
        .totalCount,
    ).toBe(0)
    expect(
      (await service.listOwnNotifications(foreign, { limit: 50, offset: 0 }))
        .totalCount,
    ).toBe(otherBefore)
    expect(await service.deleteAllOwnNotifications(actor)).toEqual({
      deletedCount: 0,
    })
  })
  it('permanently deletes only notifications older than the retention for every recipient and audits it', async () => {
    const cleanup = await import('./notification-cleanup.service.server')
    await sql().query(
      `INSERT INTO "user" (id, name, email, roles) VALUES ('cleanup-admin', 'ადმინი', 'admin@cleanup.invalid', 'admin')`,
    )
    const cleanupAdmin: Actor = {
      ...actor,
      id: 'cleanup-admin',
      roles: ['admin'],
    }
    // Two old rows per inbox, seen and unseen, plus one still inside the retention window.
    await sql().query(
      `INSERT INTO notification (recipient_id, title, body, created_at, seen_at)
       SELECT recipient, 'ძველი', 'ძველი შეტყობინება', now() - make_interval(days => age), CASE WHEN age > 50 THEN now() END
       FROM unnest(array['inbox-a', 'inbox-b']) recipient CROSS JOIN unnest(array[40, 60, 20]) age`,
    )
    const totalBefore = Number(
      (await sql().query('SELECT count(*) AS count FROM notification')).rows[0]
        .count,
    )
    await expect(
      cleanup.runNotificationCleanup(actor, { retentionPeriod: '1m' }),
    ).rejects.toThrow()
    const preview = await cleanup.readNotificationCleanupPreview(
      cleanupAdmin,
      { retentionPeriod: '1m' },
    )
    expect(preview).toEqual({
      cutoffAt: expect.stringMatching(/Z$/),
      totalCount: totalBefore,
      deletableCount: 4,
    })
    const result = await cleanup.runNotificationCleanup(cleanupAdmin, {
      retentionPeriod: '1m',
    })
    expect(result.deletedCount).toBe(4)
    expect(
      (
        await sql().query(
          `SELECT recipient_id, count(*)::int AS count FROM notification WHERE title = 'ძველი' GROUP BY recipient_id ORDER BY recipient_id`,
        )
      ).rows,
    ).toEqual([
      { recipient_id: 'inbox-a', count: 1 },
      { recipient_id: 'inbox-b', count: 1 },
    ])
    expect(
      Number(
        (await sql().query('SELECT count(*) AS count FROM notification'))
          .rows[0].count,
      ),
    ).toBe(totalBefore - 4)
    expect(
      (
        await sql().query(
          'SELECT actor_id, retention_period, deleted_count, cutoff_at FROM notification_cleanup_audit',
        )
      ).rows,
    ).toEqual([
      {
        actor_id: 'cleanup-admin',
        retention_period: '1m',
        deleted_count: 4,
        cutoff_at: new Date(result.cutoffAt),
      },
    ])
    // A repeated cleanup finds nothing new but is still recorded.
    expect(
      (
        await cleanup.runNotificationCleanup(cleanupAdmin, {
          retentionPeriod: '1m',
        })
      ).deletedCount,
    ).toBe(0)
  })
})
