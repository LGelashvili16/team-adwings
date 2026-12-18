import '@tanstack/react-start/server-only'
import { attendanceSetting } from '#/db/schema'
import type { db } from '#/db'
import {
  DEFAULT_AUTO_CLOSE_HOURS,
  DEFAULT_CHECKOUT_ALLOWANCE_MINUTES,
  DEFAULT_EARLY_START_GRACE_MINUTES,
  DEFAULT_EVENING_CHECKOUT_TIME,
  DEFAULT_LATE_START_GRACE_MINUTES,
  DEFAULT_MORNING_CHECKOUT_TIME,
  DEFAULT_REST_PERIOD_END_TIME,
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

/** PostgreSQL returns time values as HH:MM:SS; rules and forms use HH:MM. */
export function wallClockTime(value: string) {
  return value.slice(0, 5)
}

/**
 * Company-local evening and morning clock-out times, the allowance after a scheduled end (copied
 * when a session starts) and the end of the evening rest period (read live at each clock-in).
 */
export async function automaticCheckoutTimes(tx: SettingReader) {
  const setting = (
    await tx
      .select({
        evening: attendanceSetting.eveningCheckoutTime,
        morning: attendanceSetting.morningCheckoutTime,
        allowance: attendanceSetting.checkoutAllowanceMinutes,
        restEnd: attendanceSetting.restPeriodEndTime,
      })
      .from(attendanceSetting)
      .limit(1)
  ).at(0)
  return {
    eveningTime: wallClockTime(
      setting?.evening ?? DEFAULT_EVENING_CHECKOUT_TIME,
    ),
    morningTime: wallClockTime(
      setting?.morning ?? DEFAULT_MORNING_CHECKOUT_TIME,
    ),
    allowanceMinutes: setting?.allowance ?? DEFAULT_CHECKOUT_ALLOWANCE_MINUTES,
    restEndTime: wallClockTime(
      setting?.restEnd ?? DEFAULT_REST_PERIOD_END_TIME,
    ),
  }
}
