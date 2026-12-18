import '@tanstack/react-start/server-only'
import { sql } from 'drizzle-orm'
import { attendanceSetting } from '#/db/schema'
import type { Actor } from '#/lib/authorization/actor'
import {
  attendanceAutoCheckoutSchema,
  attendanceStartGraceSchema,
} from '../attendance.schemas'
import {
  DEFAULT_AUTO_CLOSE_HOURS,
  DEFAULT_CHECKOUT_ALLOWANCE_MINUTES,
  DEFAULT_EARLY_START_GRACE_MINUTES,
  DEFAULT_EVENING_CHECKOUT_TIME,
  DEFAULT_LATE_START_GRACE_MINUTES,
  DEFAULT_MORNING_CHECKOUT_TIME,
  DEFAULT_REST_PERIOD_END_TIME,
} from '../attendance.rules'
import { AttendanceWorkflowError } from './attendance.service.server'
import { transactAttendance } from './attendance.repository.server'
import type { AttendanceTransaction } from './attendance.repository.server'
import { authorizeAttendance } from './attendance-review.policy.server'
import { wallClockTime } from './attendance-session-settings.server'
import * as repository from './attendance-review.repository.server'

type AttendanceSettingValues = typeof attendanceSetting.$inferSelect

/** The singleton row, or the documented defaults while no setting has been saved. Times are HH:MM. */
async function readSetting(
  tx: AttendanceTransaction,
): Promise<AttendanceSettingValues> {
  const setting = (await tx.select().from(attendanceSetting).limit(1)).at(0)
  if (!setting)
    return {
      id: 1,
      maxOpenHours: DEFAULT_AUTO_CLOSE_HOURS,
      eveningCheckoutTime: DEFAULT_EVENING_CHECKOUT_TIME,
      morningCheckoutTime: DEFAULT_MORNING_CHECKOUT_TIME,
      checkoutAllowanceMinutes: DEFAULT_CHECKOUT_ALLOWANCE_MINUTES,
      restPeriodEndTime: DEFAULT_REST_PERIOD_END_TIME,
      lateStartGraceMinutes: DEFAULT_LATE_START_GRACE_MINUTES,
      earlyStartGraceMinutes: DEFAULT_EARLY_START_GRACE_MINUTES,
      revision: 0,
    }
  return {
    ...setting,
    eveningCheckoutTime: wallClockTime(setting.eveningCheckoutTime),
    morningCheckoutTime: wallClockTime(setting.morningCheckoutTime),
    restPeriodEndTime: wallClockTime(setting.restPeriodEndTime),
  }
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
      | 'eveningCheckoutTime'
      | 'morningCheckoutTime'
      | 'checkoutAllowanceMinutes'
      | 'restPeriodEndTime'
      | 'lateStartGraceMinutes'
      | 'earlyStartGraceMinutes'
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

/**
 * New clock-out times apply to sessions started afterwards; open sessions keep the cutoff they
 * captured. The rest period end applies from the next clock-in, because it is never copied.
 */
export async function saveAttendanceAutoCheckout(
  actor: Actor | null,
  input: unknown,
) {
  const data = attendanceAutoCheckoutSchema.parse(input)
  return updateSetting(
    actor,
    data.revision,
    {
      eveningCheckoutTime: data.eveningCheckoutTime,
      morningCheckoutTime: data.morningCheckoutTime,
      checkoutAllowanceMinutes: data.checkoutAllowanceMinutes,
      restPeriodEndTime: data.restPeriodEndTime,
    },
    {
      action: 'attendance.limit_changed',
      reason: 'სამუშაოს ავტომატური დასრულების დროის ცვლილება',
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
