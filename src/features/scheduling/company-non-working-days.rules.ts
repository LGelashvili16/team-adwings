/** Upper bound for one add request, so a mistaken range cannot close a whole season at once. */
export const MAX_NON_WORKING_DAYS_PER_ADD = 40

const DAY_MS = 86_400_000

/** Calendar days from `startDate` to `endDate`, both included; 0 when the range is reversed. */
export function countRangeDays(startDate: string, endDate: string) {
  const days =
    (Date.parse(`${endDate}T00:00:00Z`) -
      Date.parse(`${startDate}T00:00:00Z`)) /
      DAY_MS +
    1
  return Number.isFinite(days) && days > 0 ? days : 0
}

/** Every `YYYY-MM-DD` date of an inclusive range, capped like an add request. */
export function datesInRange(startDate: string, endDate: string) {
  const count = Math.min(
    countRangeDays(startDate, endDate),
    MAX_NON_WORKING_DAYS_PER_ADD,
  )
  const start = Date.parse(`${startDate}T00:00:00Z`)
  return Array.from({ length: count }, (_, index) =>
    new Date(start + index * DAY_MS).toISOString().slice(0, 10),
  )
}
