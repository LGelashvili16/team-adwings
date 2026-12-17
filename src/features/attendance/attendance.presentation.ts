import { format, parseISO } from 'date-fns'
import { ka } from 'date-fns/locale'
import type { AttendanceOverview } from './attendance.types'
import type { PremiumBandName } from '#/features/payroll/attendance-payroll/hourly-bands.rules'
import {
  DAILY_ATTENDANCE_TARGET_SECONDS,
  DAILY_OVERTIME_NOTICE_SECONDS,
  needsSessionReview,
} from './attendance.rules'
import { absenceStatusBadges } from '#/features/leave/leave.presentation'
import { businessTripDayLabel } from '#/features/business-trips/business-trips.presentation'

export function workDurationStatus(seconds: number) {
  // Employees stay clocked in during the 1-hour break allowance, so the daily target is 9 recorded hours.
  if (seconds < DAILY_ATTENDANCE_TARGET_SECONDS)
    return {
      variant: 'yellow',
      label: '9 საათზე ნაკლები (1 საათი შესვენება)',
    } as const
  if (seconds <= DAILY_OVERTIME_NOTICE_SECONDS)
    return {
      variant: 'green',
      label: '9 საათი შესრულებულია (1 საათი შესვენება)',
    } as const
  return {
    variant: 'orange',
    label: '10 საათზე მეტი (1 საათი შესვენება)',
  } as const
}

export function attendanceStatus(overview: AttendanceOverview): {
  label: string
  variant: 'green' | 'red' | 'yellow' | 'orange' | 'secondary' | 'blue'
} {
  if (overview.openSession) {
    return needsSessionReview(
      overview.openSession.startedAt,
      overview.serverNow,
      overview.openSession.maxOpenHours,
    )
      ? { label: 'ხანგრძლივი ჩანაწერი გადასამოწმებელია', variant: 'red' }
      : overview.openSession.workDate !== overview.workday.date
        ? { label: 'წინა დღეს დაწყებული', variant: 'secondary' }
        : { label: 'მუშაობთ', variant: 'green' }
  }
  if (overview.clockBlock) return { label: 'შესვლა დაბლოკილია', variant: 'red' }
  if (overview.today) {
    return {
      label: 'დასრულებულია',
      variant: overview.today.lateSeconds
        ? 'orange'
        : overview.today.earlySeconds
          ? 'yellow'
          : 'green',
    }
  }
  if (overview.approvedLeave) {
    return absenceStatusBadges[overview.approvedLeave.kind]
  }
  // A trip day is paid as 8 hours without a clock-in, so it is not a day "not started" (decision 16).
  if (overview.businessTrip)
    return { label: businessTripDayLabel, variant: 'blue' }
  if (overview.workday.kind === 'unconfigured') {
    return { label: 'განრიგი არ არის', variant: 'orange' }
  }
  if (overview.workday.kind === 'day_off') {
    return { label: 'დასვენების დღე', variant: 'secondary' }
  }
  return { label: 'არ დაწყებულა', variant: 'yellow' }
}

export function autoClosedSessionBadge(reviewState: string) {
  return reviewState === 'pending'
    ? ({
        label: 'ავტომატური გასვლა, გადასამოწმებელია',
        variant: 'yellow',
      } as const)
    : ({
        label: 'ავტომატური გასვლა',
        variant: 'secondary',
      } as const)
}

/** Neutral badge for a session ended at its evening cutoff; it needs no review. */
export const scheduleClosedSessionLabel = 'საღამოს ავტომატურად დასრულდა'

/** Session worked outside the schedule (after hours or on a day off) awaiting a decision. */
export const needsCheckSessionLabel = 'განრიგის გარეთ, გადასამოწმებელია'

/** Employee whose clock-in is blocked until HR checks the hours and unblocks. */
export const clockBlockedLabel = 'დაბლოკილი'

/** Forgotten after-hours session: its hours count 0 until HR unblocks clock-in and decides. */
export const uncountedSessionLabel = 'არ ითვლება HR-ის გადაწყვეტილებამდე'

/** Employee's own day with a forgotten after-hours session that is not counted yet. */
export const forgottenSessionDayLabel = 'დავიწყებული სესია არ ჩაითვალა'

/** Employee whose crew tracker is inside a job's GPS zone right now, whether clocked in or not. */
export const gpsZonePresenceLabel = 'GPS ზონაში'

/**
 * Open session inside the evening or night pay band (from 21:00 and 00:00 by default). This is a
 * pay premium, not overtime: overtime is time past the shift, whatever the hour.
 */
export const premiumBandLabels = {
  evening: 'საღამოს დანამატი',
  night: 'ღამის დანამატი',
} as const satisfies Record<PremiumBandName, string>

export function formatAttendanceDate(date: string, compact = false) {
  // Format a calendar date without depending on the host's Georgian ICU data.
  return format(parseISO(date), compact ? 'd MMM' : 'd MMMM yyyy', {
    locale: ka,
  })
}
