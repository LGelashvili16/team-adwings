/** Exact half-up integer tetri formula: (monthlySalaryMinor / scheduledWorkingDays) * multiplierPercent / 100. */
export function calculateFixedRestDayBonusMinor(
  monthlySalaryMinor: number,
  scheduledWorkingDays: number,
  multiplierPercent = 130,
): number {
  if (
    monthlySalaryMinor <= 0 ||
    scheduledWorkingDays <= 0 ||
    multiplierPercent <= 0
  )
    return 0
  const numerator = BigInt(monthlySalaryMinor) * BigInt(multiplierPercent)
  const denominator = BigInt(scheduledWorkingDays) * 100n
  return Number((numerator + denominator / 2n) / denominator)
}

/** Exact half-up integer tetri formula for prorated fixed salary: (monthlySalaryMinor * coveredWorkingDays) / scheduledWorkingDays. */
export function calculateProratedFixedMinor(
  monthlySalaryMinor: number,
  coveredWorkingDays: number,
  scheduledWorkingDays: number,
): number {
  if (
    monthlySalaryMinor <= 0 ||
    coveredWorkingDays <= 0 ||
    scheduledWorkingDays <= 0
  ) {
    return 0
  }
  if (coveredWorkingDays >= scheduledWorkingDays) return monthlySalaryMinor
  const numerator = BigInt(monthlySalaryMinor) * BigInt(coveredWorkingDays)
  const denominator = BigInt(scheduledWorkingDays)
  return Number((numerator + denominator / 2n) / denominator)
}

/**
 * Hourly rate of a monthly salary: monthly salary divided by the month's scheduled hours, rounded
 * half-up to whole tetri. The rounded rate is what HR sees, so the bonus is priced from it.
 */
export function calculateMonthlyHourlyRateMinor(
  monthlySalaryMinor: number,
  scheduledMonthSeconds: number,
): number {
  if (monthlySalaryMinor <= 0 || scheduledMonthSeconds <= 0) return 0
  const numerator = BigInt(monthlySalaryMinor) * 3600n
  const denominator = BigInt(scheduledMonthSeconds)
  return Number((numerator + denominator / 2n) / denominator)
}

/** Exact half-up integer tetri formula for hourly earnings: (hourlyRateMinor * seconds * multiplierPercent) / 360000. */
export function calculateHourlySegmentMinor(
  hourlyRateMinor: number,
  seconds: number,
  multiplierPercent: number,
): number {
  if (hourlyRateMinor <= 0 || seconds <= 0 || multiplierPercent <= 0) return 0
  const numerator =
    BigInt(hourlyRateMinor) * BigInt(seconds) * BigInt(multiplierPercent)
  const denominator = 360000n
  return Number((numerator + denominator / 2n) / denominator)
}
