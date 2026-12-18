import {
  getMonthCalendarWeeks,
  sliceAttendancePayrollSummary,
} from '#/features/payroll/attendance-payroll.calendar'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollEmployeeDetail,
  AttendancePayrollPeriod,
  SplitAttendanceSession,
} from '#/features/payroll/attendance-payroll.types'
import {
  countEntriesByStatus,
  filterReviewItems,
  filterWorkedOnlyDays,
  findWorkedOnlyDays,
  groupEntriesByWeek,
} from './review-sheet.filters'
import type {
  ReviewSheetCategoryFilter,
  ReviewSheetStatusFilter,
} from './review-sheet.filters'
import { buildDayBreakdown } from './review-sheet.summary'
import { isGpsItemKind } from '#/features/payroll/attendance-payroll/gps-counted.rules'
import { countReviewProgress, groupWeekEntriesByDay } from './review-sheet.days'
import { groupWaitingItemsByReason } from './review-sheet.reasons'

/**
 * Without an explicit choice the sheet opens on the items that still wait, so the reviewer
 * starts with the work; once nothing waits it shows everything.
 */
export function resolveStatusFilter(
  chosen: ReviewSheetStatusFilter | null,
  needsReviewCount: number,
): ReviewSheetStatusFilter {
  if (chosen) return chosen
  return needsReviewCount > 0 ? 'needs_review' : 'all'
}

export type ReviewSheetFilterState = {
  period: AttendancePayrollPeriod
  /** Calendar week number within the month; a selected week replaces the half-month period. */
  week: number | null
  /** YYYY-MM-DD day selected from the week strip; narrows the summary and entries to that day. */
  selectedDate: string | null
  /** `null` until the reviewer picks one; see `resolveStatusFilter`. */
  status: ReviewSheetStatusFilter | null
  category: ReviewSheetCategoryFilter
}

/**
 * Derives everything the review sheet renders from the loaded employee detail
 * and the current in-sheet filters. Components call it during render (the
 * React Compiler memoizes the result), so no query data is copied into state.
 */
export function buildReviewSheetView(
  month: string,
  detail: AttendancePayrollEmployeeDetail | null,
  filters: ReviewSheetFilterState,
) {
  const monthWeeks = getMonthCalendarWeeks(month)
  const activeWeek =
    filters.week !== null
      ? (monthWeeks.find((week) => week.weekNumber === filters.week) ?? null)
      : null

  if (!detail) return { monthWeeks, activeWeek, scope: null }

  const sliced = sliceAttendancePayrollSummary(
    {
      month: detail.month,
      salaryKind: detail.salary?.kind ?? null,
      hasMixedSalaryKinds: detail.hasMixedSalaryKinds,
      fixedProrationComplete: detail.fixedProrationComplete,
      proratedFixedMinor: detail.proratedFixedMinor,
      firstHalfProratedFixedMinor: detail.firstHalfProratedFixedMinor,
      fixedBase: detail.fixedBase,
      breakdown: detail.breakdown,
      dailySummaries: detail.dailySummaries,
      gpsVisits: detail.gpsVisits,
      items: detail.items,
    },
    filters.period,
    activeWeek?.weekNumber ?? null,
  )

  const dailyByDate = new Map<string, AttendancePayrollDailySummary>(
    detail.dailySummaries.map((day) => [day.date, day]),
  )
  const selectedDay = filters.selectedDate
    ? (sliced.days.find((day) => day.date === filters.selectedDate) ?? null)
    : null
  const fallbackSalaryKind = detail.salary?.kind ?? null

  const workedOnlyDays = findWorkedOnlyDays(sliced.items, sliced.days)
  const statusCounts = countEntriesByStatus(
    sliced.items,
    workedOnlyDays,
    filters.selectedDate,
  )
  const status = resolveStatusFilter(filters.status, statusCounts.needs_review)
  const entryFilters = {
    selectedDate: filters.selectedDate,
    status,
    category: filters.category,
  }
  const weekGroups = groupEntriesByWeek(
    monthWeeks,
    filterReviewItems(sliced.items, entryFilters),
    filterWorkedOnlyDays(workedOnlyDays, entryFilters),
  )

  const splitSessionsByDate = new Map<string, SplitAttendanceSession[]>()
  for (const session of detail.splitSessions ?? []) {
    for (const part of session.parts) {
      const bucket = splitSessionsByDate.get(part.date) ?? []
      bucket.push(session)
      splitSessionsByDate.set(part.date, bucket)
    }
  }
  const weekDays = weekGroups.map((group) => ({
    group,
    days: groupWeekEntriesByDay(group, dailyByDate),
  }))
  // Dates with a listed day, so a link to another part is offered only when that day exists.
  const visibleDates = new Set(
    weekGroups.flatMap((group) => group.entries.map((entry) => entry.date)),
  )

  return {
    monthWeeks,
    activeWeek,
    scope: {
      sliced,
      dailyByDate,
      splitSessionsByDate,
      visibleDates,
      selectedDay,
      weekGroups,
      weekDays,
      /** The status filter in effect, after the automatic choice. */
      status,
      // Nobody decides their own pay, so the bulk groups are not offered to that reviewer.
      reasonGroups:
        status === 'done' || detail.canEditSelf
          ? []
          : groupWaitingItemsByReason(
              filterReviewItems(sliced.items, {
                ...entryFilters,
                status: 'needs_review',
              }),
              (item) =>
                isGpsItemKind(item.itemKind)
                  ? detail.canReviewGps
                  : detail.canReview,
            ),
      progress: countReviewProgress(
        sliced.items.filter(
          (item) => !filters.selectedDate || item.date === filters.selectedDate,
        ),
      ),
      fallbackSalaryKind,
      breakdown: selectedDay
        ? buildDayBreakdown(selectedDay, fallbackSalaryKind)
        : sliced.breakdown,
      gpsVisits: selectedDay
        ? sliced.gpsVisits.filter(
            (visit) => visit.workDate === selectedDay.date,
          )
        : sliced.gpsVisits,
      statusCounts,
      hasAnyWorkedDay: detail.dailySummaries.some(
        (day) => day.totalWorkedSeconds > 0,
      ),
      // A selected day may carry an explicit null salary kind (no term that day), which must win over the period kind.
      activeSalaryKind:
        selectedDay && selectedDay.salaryKind !== undefined
          ? selectedDay.salaryKind
          : (sliced.salaryKind ?? fallbackSalaryKind),
      activeHasMixedSalaryKinds: selectedDay
        ? false
        : sliced.hasMixedSalaryKinds,
    },
  }
}

export type ReviewSheetView = ReturnType<typeof buildReviewSheetView>
export type ReviewSheetScope = NonNullable<ReviewSheetView['scope']>
