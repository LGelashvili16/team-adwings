import { gpsTimeZone } from './gps.schemas'

export function formatGpsDistance(km: number) {
  if (km < 1) return `${Math.round(km * 1000).toLocaleString('ka-GE')} მ`
  return `${km.toLocaleString('ka-GE', {
    minimumFractionDigits: km < 100 ? 1 : 0,
    maximumFractionDigits: km < 100 ? 1 : 0,
  })} კმ`
}

export function formatGpsSpeed(kmh: number) {
  return `${Math.round(kmh).toLocaleString('ka-GE')} კმ/სთ`
}

/** Durations as Georgian hours and minutes, for example "2 სთ 05 წთ" or "45 წთ". */
export function formatGpsDuration(ms: number) {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 1) return '1 წთ-ზე ნაკლები'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} წთ`
  return rest === 0
    ? `${hours} სთ`
    : `${hours} სთ ${String(rest).padStart(2, '0')} წთ`
}

const clock = new Intl.DateTimeFormat('en-GB-u-nu-latn', {
  timeZone: gpsTimeZone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const clockWithSeconds = new Intl.DateTimeFormat('en-GB-u-nu-latn', {
  timeZone: gpsTimeZone,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})
const dayMonth = new Intl.DateTimeFormat('ka-GE', {
  timeZone: gpsTimeZone,
  day: 'numeric',
  month: 'short',
})

/** Tbilisi wall-clock time; multi-day periods prefix the day so times stay unambiguous. */
export function formatGpsClock(
  date: Date | number,
  { withDay = false, seconds = false } = {},
) {
  const time = (seconds ? clockWithSeconds : clock).format(date)
  return withDay ? `${dayMonth.format(date)}, ${time}` : time
}
