import '@tanstack/react-start/server-only'
import { sql } from 'drizzle-orm'
import { attendanceSetting } from '#/db/schema'
import type { Actor } from '#/lib/authorization/actor'
import {
  attendanceLimitSchema,
  attendanceStartGraceSchema,
} from '../attendance.schemas'
import {
  DEFAULT_AUTO_CLOSE_HOURS,
  DEFAULT_EARLY_START_GRACE_MINUTES,
  DEFAULT_FIXED_SALARY_CHECKOUT_GRACE_MINUTES,
  DEFAULT_LATE_START_GRACE_MINUTES,
} from '../attendance.rules'
import { AttendanceWorkflowError } from './attendance.service.server'
import { transactAttendance } from './attendance.repository.server'
import type { AttendanceTransaction } from './attendance.repository.server'
import { authorizeAttendance } from './attendance-review.policy.server'
import * as repository from './attendance-review.repository.server'

type AttendanceSettingValues = typeof attendanceSetting.$inferSelect

/** The singleton row, or the documented defaults while no setting has been saved. */
async function readSetting(
  tx: AttendanceTransaction,
): Promise<AttendanceSettingValues> {
  return (
    (await tx.select().from(attendanceSetting).limit(1)).at(0) ?? {
      id: 1,
      maxOpenHours: DEFAULT_AUTO_CLOSE_HOURS,
      lateStartGraceMinutes: DEFAULT_LATE_START_GRACE_MINUTES,
      earlyStartGraceMinutes: DEFAULT_EARLY_START_GRACE_MINUTES,
      fixedSalaryCheckoutGraceMinutes:
        DEFAULT_FIXED_SALARY_CHECKOUT_GRACE_MINUTES,
      revision: 0,
    }
  )
}

export async function readAttendanceConfiguration(actor: Actor | null) {
  return transactAttendance(async (tx) => {
    await authorizeAttendance(tx, actor, 'attendance.configure')
    return { setting: await readSetting(tx) }
  })
}

/** Serializes setting writes, rejects stale revisions and audits the change atomically. */
async function updateSetting(
  actor: Actor | null,
  revision: number,
  changes: Partial<
    Pick<
      AttendanceSettingValues,
      | 'maxOpenHours'
      | 'lateStartGraceMinutes'
      | 'earlyStartGraceMinutes'
      | 'fixedSalaryCheckoutGraceMinutes'
    >
  >,
  audit: { action: string; reason: string },
) {
  return transactAttendance(async (tx) => {
    const current = await authorizeAttendance(tx, actor, 'attendance.configure')
    await tx.execute(sql`select pg_advisory_xact_lock(812735, 1)`)
    const before = await readSetting(tx)
    if (before.revision !== revision)
      throw new AttendanceWorkflowError(
        'პარამეტრები შეიცვალა. განაახლეთ გვერდი.',
      )
    const after = { ...before, ...changes, revision: before.revision + 1 }
    await tx
      .insert(attendanceSetting)
      .values(after)
      .onConflictDoUpdate({ target: attendanceSetting.id, set: after })
    await repository.recordAttendanceAudit(
      tx,
      current.id,
      'attendance-setting',
      audit.action,
      audit.reason,
      before,
      after,
    )
    return after
  })
}

export async function saveAttendanceLimit(actor: Actor | null, input: unknown) {
  const data = attendanceLimitSchema.parse(input)
  return updateSetting(
    actor,
    data.revision,
    {
      maxOpenHours: data.maxOpenHours,
      fixedSalaryCheckoutGraceMinutes: data.fixedSalaryCheckoutGraceMinutes,
    },
    {
      action: 'attendance.limit_changed',
      reason: 'სამუშაოს ავტომატური დასრულების წესების ცვლილება',
    },
  )
}

/** New grace values apply to sessions started afterwards; existing sessions keep the values they copied. */
export async function saveAttendanceStartGrace(
  actor: Actor | null,
  input: unknown,
) {
  const data = attendanceStartGraceSchema.parse(input)
  return updateSetting(
    actor,
    data.revision,
    {
      lateStartGraceMinutes: data.lateStartGraceMinutes,
      earlyStartGraceMinutes: data.earlyStartGraceMinutes,
    },
    {
      action: 'attendance.start_grace_changed',
      reason: 'დაგვიანებისა და ადრე მოსვლის ზღვრის ცვლილება',
    },
  )
}
