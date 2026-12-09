/**
 * Payable time is entered and shown as hours and minutes (`სს:წწ`), like every other duration in
 * the app, rather than decimal hours, which read ambiguously (12.73 is 12:43, not 12:73).
 */
export const PAYROLL_DURATION_PATTERN = /^(\d{1,3}):([0-5]\d)$/

/** Whole minutes of a duration as `HH:MM`; seconds are dropped, so 12:43:34 shows as 12:43. */
export function formatPayrollDuration(seconds: number) {
  const minutes = Math.max(0, Math.floor(seconds / 60))
  const hours = Math.floor(minutes / 60)
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** Seconds of a valid `HH:MM` duration, or null for any other text. */
export function payrollDurationSeconds(text: string) {
  const match = PAYROLL_DURATION_PATTERN.exec(text.trim())
  if (!match) return null
  const [, hours = '0', minutes = '0'] = match
  return (Number(hours) * 60 + Number(minutes)) * 60
}

/**
 * Tidies typed digits on blur: `1243` becomes `12:43` and `930` becomes `09:30`. Text that
 * already has a colon or is not a plain number is left for validation to explain.
 */
export function normalizePayrollDurationDraft(text: string) {
  const trimmed = text.trim()
  if (!/^\d{3,5}$/.test(trimmed)) return trimmed
  const hours = trimmed.slice(0, -2)
  return `${hours.padStart(2, '0')}:${trimmed.slice(-2)}`
}

/**
 * Seconds to save for the entered duration. While the field still shows the calculated time,
 * the exact calculated seconds are kept, so an untouched field does not lose the hidden seconds.
 */
export function overrideSecondsFor(
  text: string,
  calculatedSeconds: number | null,
) {
  const seconds = payrollDurationSeconds(text)
  if (seconds === null) return null
  if (
    calculatedSeconds !== null &&
    formatPayrollDuration(calculatedSeconds) === formatPayrollDuration(seconds)
  )
    return calculatedSeconds
  return seconds
}
