const partFormatters = new Map<string, Intl.DateTimeFormat>()

function getLocalFormatter(timezone: string) {
  let formatter = partFormatters.get(timezone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    partFormatters.set(timezone, formatter)
  }
  return formatter
}

/** Wall-clock parts of a UTC instant in the given IANA timezone, plus its local `YYYY-MM-DD` date. */
export function getLocalParts(utcMs: number, timezone: string) {
  const parts = getLocalFormatter(timezone).formatToParts(new Date(utcMs))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? '0')
  const year = get('year')
  const month = get('month')
  const day = get('day')
  const hour = get('hour') % 24
  const minute = get('minute')
  const second = get('second')
  const date = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return { year, month, day, hour, minute, second, date }
}

/** Converts a wall-clock local date + HH:MM:SS in the given IANA timezone to UTC epoch milliseconds. */
export function localDateTimeToUtcMs(
  date: string,
  hour: number,
  minute: number,
  second: number,
  timezone: string,
): number {
  const [year, month, day] = date.split('-').map(Number)
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second)
  let guess = targetAsUtc
  // Two-pass offset convergence handles both fixed-offset zones (Asia/Tbilisi) and DST transitions cleanly.
  for (let i = 0; i < 2; i++) {
    const actual = getLocalParts(guess, timezone)
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
    )
    const diff = targetAsUtc - actualAsUtc
    if (diff === 0) break
    guess += diff
  }
  return guess
}

/** Adds whole calendar days to a `YYYY-MM-DD` date; noon UTC avoids DST edge cases. */
export function addDays(date: string, delta: number) {
  const dt = new Date(`${date}T12:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + delta)
  return dt.toISOString().slice(0, 10)
}

/** Minutes after local midnight for an `HH:MM` clock value. */
export function parseClockMinutes(clock: string) {
  const [hours, minutes] = clock.split(':').map(Number)
  return hours * 60 + minutes
}
