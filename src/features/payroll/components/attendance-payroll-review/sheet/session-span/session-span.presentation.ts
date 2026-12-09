import { format, parseISO } from 'date-fns'
import { ka } from 'date-fns/locale'
import {
  elapsedSeconds,
  formatAttendanceTime,
  formatWorkedTime,
} from '#/features/attendance/attendance.rules'
import type { SplitAttendanceSession } from '#/features/payroll/attendance-payroll.types'

/** Midnight labels closer than this to a bar end would overlap the start or end time. */
const MIN_LABEL_SHARE = 0.14

export type SessionSpanView = {
  sessionId: string
  /** Session start, for example "1 დეკ 10:00". */
  startLabel: string
  /** Session end, for example "2 დეკ 10:00". */
  endLabel: string
  /** Whole session length, for example "24:00:00". */
  totalLabel: string
  /** This card's part, for screen readers. */
  partLabel: string
  segments: Array<{ date: string; share: number; current: boolean }>
  /** Clock labels under the bar, placed by their share of the session. */
  ticks: Array<{ share: number; label: string }>
  previousDate: string | null
  nextDate: string | null
}

export function formatSpanDate(date: string) {
  return format(parseISO(date), 'd MMM', { locale: ka })
}

/**
 * Builds the strip shown on one day's card for a session that crosses midnight.
 * Returns null when the session has no part on that day.
 */
export function buildSessionSpanView(
  session: SplitAttendanceSession,
  date: string,
  timezone: string,
): SessionSpanView | null {
  const index = session.parts.findIndex((part) => part.date === date)
  const current = session.parts.at(index)
  const first = session.parts.at(0)
  const last = session.parts.at(-1)
  if (index < 0 || !current || !first || !last) return null

  const partsSeconds = session.parts.reduce(
    (sum, part) => sum + part.seconds,
    0,
  )
  const segments = session.parts.map((part) => ({
    date: part.date,
    share: part.seconds / partsSeconds,
    current: part.date === date,
  }))

  const startClock = formatAttendanceTime(session.startedAt, timezone)
  const endClock = formatAttendanceTime(session.endedAt, timezone)
  const ticks = [{ share: 0, label: startClock }]
  let cumulative = 0
  for (const segment of segments.slice(0, -1)) {
    cumulative += segment.share
    // Only a two-part session has room for the midnight label between the two times.
    if (
      segments.length === 2 &&
      cumulative >= MIN_LABEL_SHARE &&
      cumulative <= 1 - MIN_LABEL_SHARE
    ) {
      ticks.push({ share: cumulative, label: '00:00' })
    }
  }
  ticks.push({ share: 1, label: endClock })

  const totalSeconds = elapsedSeconds(session.startedAt, session.endedAt)
  return {
    sessionId: session.id,
    startLabel: `${formatSpanDate(first.date)} ${startClock}`,
    endLabel: `${formatSpanDate(last.date)} ${endClock}`,
    totalLabel: formatWorkedTime(totalSeconds),
    partLabel: `ამ დღის ნაწილი ${formatWorkedTime(current.seconds)}, სესიის ${index + 1}/${session.parts.length} ნაწილი.`,
    segments,
    ticks,
    previousDate:
      index > 0 ? (session.parts.at(index - 1)?.date ?? null) : null,
    nextDate: session.parts.at(index + 1)?.date ?? null,
  }
}
