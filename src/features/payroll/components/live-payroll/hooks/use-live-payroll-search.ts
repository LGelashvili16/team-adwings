import { getRouteApi } from '@tanstack/react-router'
import { useDebouncedSearchDraft } from '#/hooks/use-debounced-search-draft'
import { countActiveLivePayrollFilters } from '../live-payroll-table.rules'
import type { LivePayrollSearch } from '#/features/payroll/live-payroll.schemas'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'

const route = getRouteApi('/_authenticated/manage/payroll/monthly')

type SearchChange = Partial<LivePayrollSearch>

/**
 * Owns the salary table's URL search state: every filter change goes back to the first page,
 * and the free-text query is debounced through a local draft.
 */
export function useLivePayrollSearch() {
  const search = route.useSearch()
  const navigate = route.useNavigate()

  const updateSearch = (change: SearchChange) =>
    void navigate({
      search: { ...search, ...change, page: 1 },
      resetScroll: false,
    })

  const query = useDebouncedSearchDraft({
    value: search.q,
    // The delayed commit merges into the latest URL state through the updater form, so it
    // cannot undo a filter changed while the user was typing. It replaces the history entry so
    // typing does not flood Back navigation.
    onCommit: (q) =>
      void navigate({
        search: (current) => ({ ...current, q, page: 1 }),
        replace: true,
        resetScroll: false,
      }),
  })
  const activeFilterCount = countActiveLivePayrollFilters(search)

  return {
    search,
    queryDraft: query.draft,
    setQueryDraft: query.setDraft,
    commitQuery: query.commitNow,
    hasActiveFilters: activeFilterCount > 0,
    activeFilterCount,
    selectMonth: (month: string) => updateSearch({ month }),
    selectPeriod: (period: AttendancePayrollPeriod) => updateSearch({ period }),
    setOnlyFlagged: (onlyFlagged: boolean) => updateSearch({ onlyFlagged }),
    // Closing a linked sheet replaces the history entry instead of adding one.
    clearLinkedSheet: () =>
      void navigate({
        search: (current) => ({
          ...current,
          employee: undefined,
          date: undefined,
        }),
        replace: true,
        resetScroll: false,
      }),
    // Details only change the columns, so the page stays where it is.
    setDetails: (details: boolean) =>
      void navigate({
        search: { ...search, details },
        resetScroll: false,
      }),
    resetFilters: () => {
      query.setDraft('')
      void navigate({
        search: {
          month: search.month,
          period: 'all',
          q: '',
          onlyFlagged: false,
          details: search.details,
          page: 1,
        },
        resetScroll: false,
      })
    },
  }
}

export type LivePayrollSearchControls = ReturnType<typeof useLivePayrollSearch>
