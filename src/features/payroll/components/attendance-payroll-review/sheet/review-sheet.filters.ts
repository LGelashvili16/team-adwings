import { z } from 'zod'
import { getWeekForDate } from '#/features/payroll/attendance-payroll.calendar'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollItem,
} from '#/features/payroll/attendance-payroll.types'

/** Review-status filter applied to the entries listed inside the employee review sheet. */
export const reviewSheetStatusFilterSchema = z.enum([
  'all',
  'needs_review',
  'ready',
  'decided',
])
export type ReviewSheetStatusFilter = z.infer<
  typeof reviewSheetStatusFilterSchema
>

/** Earning-category filter applied to the entries listed inside the employee review sheet. */
export const reviewSheetCategoryFilterSchema = z.enum([
  'all',
  'evening_night',
  'rest_day',
  'gps',
  'missing',
])
export type ReviewSheetCategoryFilter = z.infer<
  typeof reviewSheetCategoryFilterSchema
>

export const reviewSheetCategoryLabels: Record<
  ReviewSheetCategoryFilter,
  string
> = {
  all: 'ყველა ტიპი',
  evening_night: 'საღამო / ღამე',
  rest_day: 'დასვენების დღე',
  gps: 'GPS ვიზიტები',
  missing: 'გამოუცხადებელი / ხარვეზი',
}

/** An HR decision has been recorded for the item, so it no longer blocks payroll. */
export function isDecidedStatus(
  status: AttendancePayrollItem['reviewStatus'],
): boolean {
  return (
    status === 'approved' ||
    status === 'overridden' ||
    status === 'resolved' ||
    status === 'voided'
  )
}

export function isGpsItem(item: AttendancePayrollItem): boolean {
  return item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_conflict'
}

export function matchesItemCategory(
  item: AttendancePayrollItem,
  category: ReviewSheetCategoryFilter,
): boolean {
  switch (category) {
    case 'all':
      return true
    case 'evening_night':
      return Boolean(
        item.formula.segments?.some(
          (segment) => segment.band === 'evening' || segment.band === 'night',
        ),
      )
    case 'rest_day':
      return (
        item.itemKind === 'fixed_rest_day_bonus' ||
        Boolean(
          item.formula.segments?.some((segment) => segment.band === 'rest_day'),
        )
      )
    case 'gps':
      return isGpsItem(item)
    case 'missing':
      return (
        item.itemKind === 'missing_scheduled_day' ||
        item.flags.includes('missing_scheduled_attendance') ||
        item.flags.includes('incomplete_attendance')
      )
  }
}

export function matchesDayCategory(
  day: AttendancePayrollDailySummary,
  category: ReviewSheetCategoryFilter,
): boolean {
  switch (category) {
    case 'all':
      return true
    case 'evening_night':
      return day.eveningSeconds > 0 || day.nightSeconds > 0
    case 'rest_day':
      return day.scheduleKind === 'day_off' || day.restDaySeconds > 0
    case 'gps':
      return (
        day.hasGps || day.gpsSeconds > 0 || (day.pendingGpsSeconds ?? 0) > 0
      )
    case 'missing':
      return day.hasMissingAttendance
  }
}

function matchesStatus(
  item: AttendancePayrollItem,
  status: ReviewSheetStatusFilter,
): boolean {
  switch (status) {
    case 'all':
      return true
    case 'needs_review':
      return item.reviewStatus === 'needs_review'
    case 'ready':
      return item.reviewStatus === 'ready'
    case 'decided':
      return isDecidedStatus(item.reviewStatus)
  }
}

const matchesDate = (date: string, selectedDate: string | null) =>
  !selectedDate || date === selectedDate

/**
 * Days with recorded work but no reviewable item still appear in the sheet so
 * fixed-salary employees without exceptions show their worked time.
 */
export function findWorkedOnlyDays(
  items: readonly AttendancePayrollItem[],
  days: readonly AttendancePayrollDailySummary[],
): AttendancePayrollDailySummary[] {
  const itemDates = new Set(items.map((item) => item.date))
  return days.filter(
    (day) => day.totalWorkedSeconds > 0 && !itemDates.has(day.date),
  )
}

export type ReviewSheetStatusCounts = Record<ReviewSheetStatusFilter, number>

/** Status pill counts ignore the status and category filters but honor the selected day. */
export function countEntriesByStatus(
  items: readonly AttendancePayrollItem[],
  workedOnlyDays: readonly AttendancePayrollDailySummary[],
  selectedDate: string | null,
): ReviewSheetStatusCounts {
  const scopedItems = items.filter((item) =>
    matchesDate(item.date, selectedDate),
  )
  const scopedWorkedDays = workedOnlyDays.filter((day) =>
    matchesDate(day.date, selectedDate),
  )
  const counts: ReviewSheetStatusCounts = {
    all: scopedItems.length + scopedWorkedDays.length,
    needs_review: 0,
    ready: 0,
    decided: 0,
  }
  for (const item of scopedItems) {
    if (item.reviewStatus === 'needs_review') counts.needs_review += 1
    else if (item.reviewStatus === 'ready') counts.ready += 1
    else if (isDecidedStatus(item.reviewStatus)) counts.decided += 1
  }
  return counts
}

export type ReviewEntryFilters = {
  selectedDate: string | null
  status: ReviewSheetStatusFilter
  category: ReviewSheetCategoryFilter
}

export function filterReviewItems(
  items: readonly AttendancePayrollItem[],
  filters: ReviewEntryFilters,
): AttendancePayrollItem[] {
  return items.filter(
    (item) =>
      matchesDate(item.date, filters.selectedDate) &&
      matchesStatus(item, filters.status) &&
      matchesItemCategory(item, filters.category),
  )
}

/** Worked-only days carry no review status, so any status filter other than "all" hides them. */
export function filterWorkedOnlyDays(
  days: readonly AttendancePayrollDailySummary[],
  filters: ReviewEntryFilters,
): AttendancePayrollDailySummary[] {
  if (filters.status !== 'all') return []
  return days.filter(
    (day) =>
      matchesDate(day.date, filters.selectedDate) &&
      matchesDayCategory(day, filters.category),
  )
}

export type ReviewWeekEntry =
  | { kind: 'item'; date: string; item: AttendancePayrollItem }
  | { kind: 'worked_day'; date: string; day: AttendancePayrollDailySummary }

export type ReviewWeekGroup = {
  week: CalendarWeek
  entries: ReviewWeekEntry[]
  totalSeconds: number
  totalAmountMinor: number
  needsReviewCount: number
}

/** Groups visible entries into calendar weeks with per-week totals; voided items do not add to totals. */
export function groupEntriesByWeek(
  weeks: readonly CalendarWeek[],
  items: readonly AttendancePayrollItem[],
  workedOnlyDays: readonly AttendancePayrollDailySummary[],
): ReviewWeekGroup[] {
  const groups = new Map<number, ReviewWeekGroup>()

  const groupFor = (date: string) => {
    const week = getWeekForDate(weeks, date)
    if (!week) return null
    let group = groups.get(week.weekNumber)
    if (!group) {
      group = {
        week,
        entries: [],
        totalSeconds: 0,
        totalAmountMinor: 0,
        needsReviewCount: 0,
      }
      groups.set(week.weekNumber, group)
    }
    return group
  }

  for (const item of items) {
    const group = groupFor(item.date)
    if (!group) continue
    group.entries.push({ kind: 'item', date: item.date, item })
    if (item.reviewStatus === 'needs_review') group.needsReviewCount += 1
    if (item.reviewStatus !== 'voided') {
      group.totalSeconds += item.effectiveSeconds ?? 0
      group.totalAmountMinor += item.effectiveAmountMinor ?? 0
    }
  }

  for (const day of workedOnlyDays) {
    const group = groupFor(day.date)
    if (!group) continue
    group.entries.push({ kind: 'worked_day', date: day.date, day })
    group.totalSeconds += day.totalWorkedSeconds
    group.totalAmountMinor += day.earnedMinor
  }

  return [...groups.values()]
    .sort((a, b) => a.week.weekNumber - b.week.weekNumber)
    .map((group) => ({
      ...group,
      entries: [...group.entries].sort((a, b) => a.date.localeCompare(b.date)),
    }))
}
