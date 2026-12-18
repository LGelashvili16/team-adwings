import type { Permission } from '#/lib/authorization/permissions'

/**
 * Grants for the company-wide battery card: GPS readers who also put trackers on jobs, which are
 * administrators, owners and production supervisors. HR can read GPS but does not dispatch
 * trackers, so it gets the crew view of its own open jobs instead.
 */
export const gpsFleetBatteryPermissions = [
  'manage.access',
  'gps.read',
  'jobs.assign',
] as const satisfies ReadonlyArray<Permission>

// A tracker normally reports every few minutes; an older fix is shown as stale.
export const gpsStaleAfterMs = 30 * 60_000

export function isGpsFixStale(fixAt: Date, now: number) {
  return now - fixAt.getTime() > gpsStaleAfterMs
}

export function formatGpsFixAge(fixAt: Date, now: number) {
  const minutes = Math.floor((now - fixAt.getTime()) / 60_000)
  if (minutes < 1) return 'აქტიური'
  if (minutes < 60) return `${minutes} წუთის წინ`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} საათის წინ`
  return `${Math.floor(hours / 24)} დღის წინ`
}

/** Trackers whose latest battery report is at or below this percentage need charging. */
export const gpsLowBatteryPercent = 20
/** Below this level a tracker may switch off before the next shift, so it is shown in red. */
export const gpsCriticalBatteryPercent = 10
/**
 * The dashboard reads at most this many of the most depleted trackers and shows as many as fit in
 * one row. Keep in step with the row breakpoints in the dashboard battery widget.
 */
export const gpsBatteryListLimit = 6

export function isGpsBatteryCritical(percent: number) {
  return percent < gpsCriticalBatteryPercent
}

export type GpsBatteryState = 'critical' | 'low' | 'charged'

/** Dashboard state for a reported charge: critical below 10%, low up to 20%, otherwise charged. */
export function gpsBatteryState(percent: number): GpsBatteryState {
  if (isGpsBatteryCritical(percent)) return 'critical'
  if (percent <= gpsLowBatteryPercent) return 'low'
  return 'charged'
}
