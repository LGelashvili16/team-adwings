import '@tanstack/react-start/server-only'
import { sql } from 'drizzle-orm'
import { attendanceSetting } from '#/db/schema'
import type { Actor } from '#/lib/authorization/actor'
import { attendanceLimitSchema } from '../attendance.schemas'
import { DEFAULT_AUTO_CLOSE_HOURS } from '../attendance.rules'
import { AttendanceWorkflowError } from './attendance.service.server'
import { transactAttendance } from './attendance.repository.server'
import { authorizeAttendance } from './attendance-review.policy.server'
import * as repository from './attendance-review.repository.server'

export async function readAttendanceConfiguration(actor: Actor | null) {
  return transactAttendance(async (tx) => {
    await authorizeAttendance(tx, actor, 'attendance.configure')
    const setting = (await tx.select().from(attendanceSetting).limit(1)).at(
      0,
    ) ?? { id: 1, maxOpenHours: DEFAULT_AUTO_CLOSE_HOURS, revision: 0 }
    return { setting }
  })
}

export async function saveAttendanceLimit(actor: Actor | null, input: unknown) {
  const data = attendanceLimitSchema.parse(input)
  return transactAttendance(async (tx) => {
    const current = await authorizeAttendance(tx, actor, 'attendance.configure')
    await tx.execute(sql`select pg_advisory_xact_lock(812735, 1)`)
    const before = (await tx.select().from(attendanceSetting).limit(1)).at(
      0,
    ) ?? { id: 1, maxOpenHours: DEFAULT_AUTO_CLOSE_HOURS, revision: 0 }
    if (before.revision !== data.revision)
      throw new AttendanceWorkflowError(
        'პარამეტრები შეიცვალა. განაახლეთ გვერდი.',
      )
    const after = {
      id: 1,
      maxOpenHours: data.maxOpenHours,
      revision: before.revision + 1,
    }
    await tx
      .insert(attendanceSetting)
      .values(after)
      .onConflictDoUpdate({ target: attendanceSetting.id, set: after })
    await repository.recordAttendanceAudit(
      tx,
      current.id,
      'attendance-setting',
      'attendance.limit_changed',
      'დასწრების ავტომატური გათიშვის ზღვრის ცვლილება',
      before,
      after,
    )
    return after
  })
}
