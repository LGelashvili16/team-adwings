import '@tanstack/react-start/server-only'
import { attendanceSetting } from '#/db/schema'
import type { db } from '#/db'
import {
  DEFAULT_AUTO_CLOSE_HOURS,
  DEFAULT_EARLY_START_GRACE_MINUTES,
  DEFAULT_FIXED_SALARY_CHECKOUT_GRACE_MINUTES,
  DEFAULT_LATE_START_GRACE_MINUTES,
} from '../attendance.rules'

type SettingReader = Pick<
  Parameters<Parameters<typeof db.transaction>[0]>[0],
  'select'
>

/**
 * Shared interface for every workflow that creates attendance sessions (clock-in, manual entry,
 * GPS presence). Sessions copy these values so later setting changes never rewrite past sessions.
 */
/** A missing setting row means the documented defaults. */
export async function sessionSettingSnapshot(tx: SettingReader) {
  const setting = (
    await tx
      .select({
        maxOpenHours: attendanceSetting.maxOpenHours,
        lateStartGraceMinutes: attendanceSetting.lateStartGraceMinutes,
        earlyStartGraceMinutes: attendanceSetting.earlyStartGraceMinutes,
      })
      .from(attendanceSetting)
      .limit(1)
  ).at(0)
  return (
    setting ?? {
      maxOpenHours: DEFAULT_AUTO_CLOSE_HOURS,
      lateStartGraceMinutes: DEFAULT_LATE_START_GRACE_MINUTES,
      earlyStartGraceMinutes: DEFAULT_EARLY_START_GRACE_MINUTES,
    }
  )
}

/** Allowance after the scheduled end used to compute a fixed-salary clock-in's schedule cutoff. */
export async function fixedSalaryCheckoutGraceMinutes(tx: SettingReader) {
  return (
    (
      await tx
        .select({
          minutes: attendanceSetting.fixedSalaryCheckoutGraceMinutes,
        })
        .from(attendanceSetting)
        .limit(1)
    ).at(0)?.minutes ?? DEFAULT_FIXED_SALARY_CHECKOUT_GRACE_MINUTES
  )
}
