import type { AbsenceHistoryItem } from '#/features/leave/leave.types'

export type AttendanceHistoryRow<T> =
  { kind: 'day'; row: T } | { kind: 'absence'; absence: AbsenceHistoryItem }

/**
 * Places absence requests between attendance rows that are already sorted by date. A request sits
 * at its first day, after that day's own rows. `none` is for rows sorted by something other than
 * the date: the requests then follow all of them.
 */
export function mergeAbsencesByDate<T>(
  rows: ReadonlyArray<T>,
  absences: ReadonlyArray<AbsenceHistoryItem>,
  dateOf: (row: T) => string,
  order: 'asc' | 'desc' | 'none',
): Array<AttendanceHistoryRow<T>> {
  const direction = order === 'desc' ? -1 : 1
  const waiting = [...absences].sort(
    (a, b) => direction * a.startDate.localeCompare(b.startDate),
  )
  const merged: Array<AttendanceHistoryRow<T>> = []
  let placed = 0
  for (const row of rows) {
    const date = dateOf(row)
    const next =
      order === 'none'
        ? placed
        : waiting.filter(
            (absence) => direction * absence.startDate.localeCompare(date) < 0,
          ).length
    for (const absence of waiting.slice(placed, next))
      merged.push({ kind: 'absence', absence })
    placed = Math.max(placed, next)
    merged.push({ kind: 'day', row })
  }
  for (const absence of waiting.slice(placed))
    merged.push({ kind: 'absence', absence })
  return merged
}

/** Approved absence covering a date, or undefined. */
export function approvedAbsenceOn(
  absences: ReadonlyArray<AbsenceHistoryItem>,
  date: string,
) {
  return absences.find(
    (absence) =>
      absence.status === 'approved' &&
      absence.startDate <= date &&
      (absence.endDate === null || absence.endDate >= date),
  )
}
