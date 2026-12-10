import { queryOptions } from '@tanstack/react-query'
import { getMonthlyEmployee, getMonthlyPayroll } from './monthly.functions'
import type { MonthlySearch } from './monthly.schemas'

export const monthlyKey = (actorId: string) =>
  ['payroll-monthly', actorId] as const
export const monthlyPayrollQuery = (actorId: string, search: MonthlySearch) =>
  queryOptions({
    queryKey: [...monthlyKey(actorId), 'directory', search] as const,
    queryFn: () => getMonthlyPayroll({ data: search }),
    // Paging and sorting keep the previous rows on screen until the next page arrives.
    placeholderData: (previous, query) => {
      const previousSearch = query?.queryKey[3]
      return previous?.ok &&
        query?.queryKey[1] === actorId &&
        previousSearch &&
        previousSearch.month === search.month &&
        previousSearch.q === search.q
        ? previous
        : undefined
    },
    staleTime: 0,
    retry: false,
  })
export const monthlyEmployeeQuery = (
  actorId: string,
  month: string,
  userId: string,
  page: number,
) =>
  queryOptions({
    queryKey: [...monthlyKey(actorId), 'employee', month, userId, page],
    queryFn: () => getMonthlyEmployee({ data: { month, userId, page } }),
    placeholderData: (previous, query) =>
      query?.queryKey[1] === actorId &&
      query.queryKey[3] === month &&
      query.queryKey[4] === userId
        ? previous
        : undefined,
    staleTime: 0,
    retry: false,
  })
