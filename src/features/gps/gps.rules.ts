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

/** Trackers whose latest battery report is strictly below this percentage need charging. */
export const gpsLowBatteryPercent = 25
/** Below this level a tracker may switch off before the next shift, so it is shown in red. */
export const gpsCriticalBatteryPercent = 20
/**
 * The dashboard reads at most this many of the most depleted trackers and shows as many as fit in
 * one row. Keep in step with the row breakpoints in the dashboard battery widget.
 */
export const gpsLowBatteryListLimit = 6

export function isGpsBatteryCritical(percent: number) {
  return percent < gpsCriticalBatteryPercent
}
