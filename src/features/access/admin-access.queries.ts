import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'
import {
  getAccountHistory,
  getAdminAccounts,
  getRoleAccountCounts,
} from './admin-access.functions'
import type { AdminAccountSearch } from './admin-access.schemas'

export const adminAccountKeys = { all: ['admin-accounts'] as const }
export function adminAccountsQueryOptions(
  actorId: string,
  search: AdminAccountSearch,
) {
  return queryOptions({
    queryKey: [...adminAccountKeys.all, actorId, search],
    queryFn: () =>
      getAdminAccounts({
        data: {
          ...search,
          page: search.page ?? 1,
          q: search.q ?? '',
          sort: search.sort ?? 'name-asc',
        },
      }),
    retry: false,
  })
}
export function accountHistoryQueryOptions(actorId: string, userId: string) {
  return infiniteQueryOptions({
    // Under the shared key, so every account change also refreshes the history.
    queryKey: [...adminAccountKeys.all, actorId, 'history', userId],
    queryFn: async ({ pageParam }) => {
      const result = await getAccountHistory({
        data: { userId, before: pageParam },
      })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  })
}
export function roleAccountCountsQueryOptions(actorId: string) {
  return queryOptions({
    queryKey: ['role-account-counts', actorId],
    queryFn: () => getRoleAccountCounts(),
    retry: false,
  })
}
