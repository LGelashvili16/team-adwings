import { attendancePayrollKindLabels } from '#/features/payroll/attendance-payroll.presentation'
import type { AttendancePayrollDailySummary } from '#/features/payroll/attendance-payroll.types'
import type { ReviewWeekEntry, ReviewWeekGroup } from './review-sheet.filters'

/** Label of a worked day that has no reviewable item, used in the collapsed day row. */
export const WORKED_DAY_LABEL = 'ნამუშევარი დღე'

/**
 * Every visible entry of one calendar day. The sheet lists days as collapsed rows and shows
 * the entries only when the reviewer opens the day, so one row stands for all of its items.
 */
export type ReviewDayGroup = {
  date: string
  entries: ReviewWeekEntry[]
  needsReviewCount: number
  /** Recorded work of the day from the daily summary, not the sum of item durations: an
   * overtime item repeats hours the hourly item already holds. */
  workedSeconds: number
  /** What the visible entries pay, without voided items. */
  amountMinor: number
  /** Distinct item kinds in display order, for the row's caption. */
  kindLabels: string[]
}

export type ReviewWeekDays = {
  group: ReviewWeekGroup
  days: ReviewDayGroup[]
}

function entryAmountMinor(entry: ReviewWeekEntry) {
  if (entry.kind === 'worked_day') return entry.day.earnedMinor
  if (entry.item.reviewStatus === 'voided') return 0
  return entry.item.effectiveAmountMinor ?? 0
}

function entryKindLabel(entry: ReviewWeekEntry) {
  return entry.kind === 'worked_day'
    ? WORKED_DAY_LABEL
    : attendancePayrollKindLabels[entry.item.itemKind]
}

/** Splits a week's date-ordered entries into one group per day. */
export function groupWeekEntriesByDay(
  group: ReviewWeekGroup,
  dailyByDate: ReadonlyMap<
    string,
    Pick<AttendancePayrollDailySummary, 'totalWorkedSeconds'>
  >,
): ReviewDayGroup[] {
  const days: ReviewDayGroup[] = []
  for (const entry of group.entries) {
    let day = days.at(-1)
    if (!day || day.date !== entry.date) {
      day = {
        date: entry.date,
        entries: [],
        needsReviewCount: 0,
        workedSeconds: dailyByDate.get(entry.date)?.totalWorkedSeconds ?? 0,
        amountMinor: 0,
        kindLabels: [],
      }
      days.push(day)
    }
    day.entries.push(entry)
    day.amountMinor += entryAmountMinor(entry)
    if (entry.kind === 'item' && entry.item.reviewStatus === 'needs_review')
      day.needsReviewCount += 1
    const label = entryKindLabel(entry)
    if (!day.kindLabels.includes(label)) day.kindLabels.push(label)
  }
  return days
}

/**
 * The day that opens when the reviewer has not chosen one: the first day still waiting for a
 * decision, or the only visible day (for example after picking it on the calendar).
 */
export function defaultExpandedDate(
  days: readonly ReviewDayGroup[],
): string | null {
  const waiting = days.find((day) => day.needsReviewCount > 0)
  if (waiting) return waiting.date
  return days.length === 1 ? (days[0]?.date ?? null) : null
}

/**
 * The next day to review after `date` in list order, wrapping to the start. `date` itself is
 * skipped, so after its last decision the reviewer moves on even before the list refreshes.
 */
export function nextWaitingDate(
  days: readonly ReviewDayGroup[],
  date: string,
): string | null {
  const index = days.findIndex((day) => day.date === date)
  const ordered =
    index < 0 ? days : [...days.slice(index + 1), ...days.slice(0, index)]
  return ordered.find((day) => day.needsReviewCount > 0)?.date ?? null
}

/** Decided items against everything that needed a decision, for the progress line. */
export function countReviewProgress(
  items: readonly { reviewStatus: string; decision: unknown }[],
) {
  let waiting = 0
  let decided = 0
  for (const item of items) {
    if (item.reviewStatus === 'needs_review') waiting += 1
    else if (item.decision) decided += 1
  }
  return { decided, total: decided + waiting }
}
