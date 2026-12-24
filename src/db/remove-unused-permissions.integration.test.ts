// @vitest-environment node
import 'dotenv/config'
import { readFileSync } from 'node:fs'
import pg from 'pg'
import { expect, it } from 'vitest'
import {
  hasPermission,
  parsePermissionOverrides,
} from '#/lib/authorization/permissions'

it.runIf(process.env.RUN_ACCOUNT_DB_TESTS === '1')(
  'removes unused permissions from stored exceptions so the accounts keep working',
  async () => {
    const connectionString = process.env.DATABASE_URL
    if (
      !connectionString ||
      !['localhost', '127.0.0.1', '[::1]'].includes(
        new URL(connectionString).hostname,
      )
    )
      throw new Error('Migration verification requires local PostgreSQL')
    const client = new pg.Client({ connectionString })
    await client.connect()
    try {
      await client.query('BEGIN')
      // The temporary relation shadows the real auth table for this transaction only.
      await client.query(
        'CREATE TEMP TABLE "user" (id integer, permission_overrides jsonb) ON COMMIT DROP',
      )
      const removed = [
        'schedule.manage',
        'employees.read',
        'reports.read',
        'invitations.manage',
        'approvals.configure',
        'locations.manage',
        'integrations.manage',
        'audit.read',
      ]
      const values = [
        { allow: [...removed, 'jobs.manage'], deny: ['leave.review'] },
        { allow: [], deny: ['gps.read', ...removed] },
        { allow: ['jobs.claim'], deny: [] },
        { allow: 'invalid', deny: ['reports.read'] },
        null,
      ]
      for (const [id, value] of values.entries())
        await client.query('INSERT INTO "user" VALUES ($1, $2::jsonb)', [
          id,
          value && JSON.stringify(value),
        ])
      // An account that still names a removed permission is denied everything.
      expect(
        hasPermission(
          {
            roles: ['employee'],
            permissionOverrides: parsePermissionOverrides(values[0]),
          },
          'jobs.manage',
        ),
      ).toBe(false)
      const migration = readFileSync(
        'drizzle/0117_remove_unused_permissions.sql',
        'utf8',
      )
      await client.query(migration)
      await client.query(migration)
      const result = await client.query<{ permission_overrides: unknown }>(
        'SELECT permission_overrides FROM "user" ORDER BY id',
      )
      const stored = result.rows.map((row) => row.permission_overrides)
      expect(stored).toEqual([
        { allow: ['jobs.manage'], deny: ['leave.review'] },
        { allow: [], deny: ['gps.read'] },
        values[2],
        // Malformed exceptions stay as they are and keep denying everything.
        values[3],
        null,
      ])
      expect(
        hasPermission(
          {
            roles: ['employee'],
            permissionOverrides: parsePermissionOverrides(stored[0]),
          },
          'jobs.manage',
        ),
      ).toBe(true)
    } finally {
      await client.query('ROLLBACK')
      await client.end()
    }
  },
)
