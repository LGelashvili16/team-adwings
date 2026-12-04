import { getRouteApi } from '@tanstack/react-router'
import { useDebouncedSearchDraft } from '#/hooks/use-debounced-search-draft'
import { countActiveReviewFilters } from '../review-directory.rules'
import type { AttendancePayrollReviewSearch } from '#/features/payroll/attendance-payroll.schemas'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'

const route = getRouteApi('/_authenticated/manage/payroll/review')

type SearchChange = Partial<AttendancePayrollReviewSearch>

/**
 * Owns the review directory's URL search state: every filter change goes back
 * to the first page, and the free-text query is debounced through a local draft.
 */
export function useReviewDirectorySearch() {
  const search = route.useSearch()
  const navigate = route.useNavigate()

  const updateSearch = (change: SearchChange) =>
    void navigate({
      search: { ...search, ...change, page: 1 },
      resetScroll: false,
    })

  const query = useDebouncedSearchDraft({
    value: search.q,
    // The delayed commit merges into the latest URL state through the updater
    // form, so it cannot undo a filter changed while the user was typing. It
    // replaces the history entry so typing does not flood Back navigation.
    onCommit: (q) =>
      void navigate({
        search: (current) => ({ ...current, q, page: 1 }),
        replace: true,
        resetScroll: false,
      }),
  })

  return {
    search,
    queryDraft: query.draft,
    setQueryDraft: query.setDraft,
    commitQuery: query.commitNow,
    hasActiveFilters: countActiveReviewFilters(search) > 0,
    activeFilterCount: countActiveReviewFilters(search),
    selectMonth: (month: string) => updateSearch({ month, week: undefined }),
    // A half-month period and a calendar week are alternative scopes.
    selectPeriod: (period: AttendancePayrollPeriod) =>
      updateSearch({ period, week: undefined }),
    selectWeek: (week: number | null) =>
      updateSearch(
        week === null ? { week: undefined } : { period: 'all', week },
      ),
    setOnlyFlagged: (onlyFlagged: boolean) => updateSearch({ onlyFlagged }),
    resetFilters: () => {
      query.setDraft('')
      void navigate({
        search: {
          month: search.month,
          period: 'all',
          week: undefined,
          q: '',
          onlyFlagged: false,
          page: 1,
        },
        resetScroll: false,
      })
    },
  }
}

export type ReviewDirectorySearchControls = ReturnType<
  typeof useReviewDirectorySearch
>
