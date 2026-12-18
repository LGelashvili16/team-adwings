import { useReducer } from 'react'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import type {
  ReviewSheetCategoryFilter,
  ReviewSheetStatusFilter,
} from '../review-sheet.filters'
import type { ReviewSheetFilterState } from '../review-sheet.view'

type ReviewSheetFilterAction =
  | { type: 'selectPeriod'; period: AttendancePayrollPeriod }
  | { type: 'selectWeek'; week: number | null }
  | { type: 'toggleDate'; date: string }
  | { type: 'clearDate' }
  | { type: 'changeMonth' }
  | { type: 'setStatus'; status: ReviewSheetStatusFilter | null }
  | { type: 'setCategory'; category: ReviewSheetCategoryFilter }
  | { type: 'reset' }

const defaultFilters: ReviewSheetFilterState = {
  period: 'all',
  week: null,
  selectedDate: null,
  // Chosen from the loaded month: waiting items first, everything once nothing waits.
  status: null,
  category: 'all',
}

/**
 * Period, week and selected day are mutually dependent: changing the scope
 * clears the selected day, and choosing a week resets the half-month period.
 */
function reviewSheetFiltersReducer(
  state: ReviewSheetFilterState,
  action: ReviewSheetFilterAction,
): ReviewSheetFilterState {
  switch (action.type) {
    case 'selectPeriod':
      return { ...state, period: action.period, week: null, selectedDate: null }
    case 'selectWeek':
      return action.week === null
        ? { ...state, week: null, selectedDate: null }
        : { ...state, period: 'all', week: action.week, selectedDate: null }
    case 'toggleDate':
      return {
        ...state,
        selectedDate: state.selectedDate === action.date ? null : action.date,
      }
    case 'clearDate':
      return { ...state, selectedDate: null }
    // Week numbers and days belong to one month; the half and the review filters carry over.
    case 'changeMonth':
      return { ...state, week: null, selectedDate: null }
    case 'setStatus':
      return { ...state, status: action.status }
    case 'setCategory':
      return { ...state, category: action.category }
    case 'reset':
      return defaultFilters
  }
}

export type ReviewSheetFilterInitialScope = {
  initialPeriod?: AttendancePayrollPeriod
  initialWeek?: number
  initialDate?: string
}

export function useReviewSheetFilters({
  initialPeriod = 'all',
  initialWeek,
  initialDate,
}: ReviewSheetFilterInitialScope) {
  const [filters, dispatch] = useReducer(
    reviewSheetFiltersReducer,
    null,
    (): ReviewSheetFilterState => ({
      ...defaultFilters,
      period: initialWeek ? 'all' : initialPeriod,
      week: initialWeek ?? null,
      selectedDate: initialDate ?? null,
    }),
  )

  const hasActiveFilters =
    filters.status !== null ||
    filters.category !== 'all' ||
    filters.period !== 'all' ||
    filters.week !== null ||
    filters.selectedDate !== null

  return {
    filters,
    hasActiveFilters,
    selectPeriod: (period: AttendancePayrollPeriod) =>
      dispatch({ type: 'selectPeriod', period }),
    selectWeek: (week: number | null) => dispatch({ type: 'selectWeek', week }),
    toggleDate: (date: string) => dispatch({ type: 'toggleDate', date }),
    clearDate: () => dispatch({ type: 'clearDate' }),
    /** Call before navigating the sheet to another month. */
    changeMonth: () => dispatch({ type: 'changeMonth' }),
    /** `null` returns to the automatic choice. */
    setStatus: (status: ReviewSheetStatusFilter | null) =>
      dispatch({ type: 'setStatus', status }),
    setCategory: (category: ReviewSheetCategoryFilter) =>
      dispatch({ type: 'setCategory', category }),
    resetFilters: () => dispatch({ type: 'reset' }),
  }
}

export type ReviewSheetFilterControls = ReturnType<typeof useReviewSheetFilters>
