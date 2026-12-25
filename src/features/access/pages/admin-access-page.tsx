import { useCallback, useState } from 'react'
import type { ComponentProps } from 'react'
import { getRouteApi, Link } from '@tanstack/react-router'
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query'
import { DataPagination } from '#/components/common/data-pagination'
import { Skeleton } from '#/components/ui/skeleton'
import { adminAccountsQueryOptions } from '../admin-access.queries'
import { AccountAuthorizationDialog } from '../components/account-authorization/account-authorization-dialog'
import { AccountHistorySheet } from '../components/account-history-sheet'
import { AdminAccountDialog } from '../components/admin-account-dialog'
import { AdminAccountsFilters } from '../components/admin-accounts-filters'
import { AdminAccountsTable } from '../components/admin-accounts-table'
import type { AdminAccountView } from '../components/admin-account-menu'
import type { AdminAccount } from '../admin-access.types'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

const route = getRouteApi('/_authenticated/admin/access')
export function AdminAccessPage() {
  const { actor } = route.useRouteContext()
  return <AdminAccessCache key={actor.id} />
}
function AdminAccessCache() {
  const [client] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={client}>
      <AdminAccountsWorkspace />
    </QueryClientProvider>
  )
}
function AdminAccountsWorkspace() {
  const { actor } = route.useRouteContext()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  // The last opened window stays here after closing, so its content remains while it animates out.
  const [dialog, setDialog] = useState<{
    account: AdminAccount
    view: AdminAccountView
    trigger: HTMLElement | null
  } | null>(null)
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const account = dialog?.account ?? null
  const action =
    dialog && dialog.view !== 'history' && dialog.view !== 'authorization'
      ? dialog.view
      : null
  // Stable on purpose: the table columns depend on it, and new columns would remount every row,
  // removing the menu button that focus returns to when a dialog closes.
  const openDialog = useCallback<
    ComponentProps<typeof AdminAccountsTable>['onAction']
  >((target, view, trigger) => {
    setDialog({ account: target, view, trigger })
    setOpen(true)
  }, [])
  const query = useQuery(adminAccountsQueryOptions(actor.id, search))
  const data = !query.isError && query.data?.ok ? query.data.value : null
  return (
    <section className="flex min-w-0 flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        მომხმარებლების წვდომა
      </h1>
      <div className="flex min-w-0 flex-col gap-group-gap">
        <AdminAccountsFilters
          search={search}
          onChange={(value, replace) => {
            void navigate({ search: value, replace })
          }}
        />
        <div className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card">
          <div aria-busy={query.isFetching}>
            {!query.isPending && query.isFetching ? (
              <span className="sr-only" role="status">
                ანგარიშების სია ახლდება
              </span>
            ) : null}
            {query.isPending ? (
              <div
                role="status"
                aria-busy="true"
                className="flex flex-col gap-4 p-4"
              >
                <span className="sr-only">ანგარიშები იტვირთება</span>
                <div aria-hidden="true" className="flex flex-col gap-4">
                  <Skeleton className="h-10 w-full motion-reduce:animate-none" />
                  {[1, 2, 3].map((row) => (
                    <div
                      key={row}
                      className="grid grid-cols-[2fr_2fr_1fr_auto] items-center gap-4 border-b pb-4"
                    >
                      <div className="flex flex-col gap-2">
                        <Skeleton className="h-4 w-3/4 motion-reduce:animate-none" />
                        <Skeleton className="h-3 w-1/2 motion-reduce:animate-none" />
                      </div>
                      <Skeleton className="h-4 w-3/4 motion-reduce:animate-none" />
                      <Skeleton className="h-5 w-16 motion-reduce:animate-none" />
                      <Skeleton className="size-7 motion-reduce:animate-none" />
                    </div>
                  ))}
                </div>
              </div>
            ) : !data ? (
              <div className="p-4">
                <LoadErrorAlert
                  onRetry={() => query.refetch()}
                  retrying={query.isFetching}
                >
                  {query.data && !query.data.ok
                    ? query.data.message
                    : 'ანგარიშები ვერ ჩაიტვირთა. განაახლეთ გვერდი.'}
                </LoadErrorAlert>
              </div>
            ) : (
              <>
                {data.items.length ? (
                  <AdminAccountsTable
                    items={data.items}
                    actor={actor}
                    search={search}
                    onAction={openDialog}
                  />
                ) : (
                  <p className="px-6 py-12 text-center text-sm text-muted-foreground">
                    {search.q ||
                    search.role ||
                    (search.state && search.state !== 'all')
                      ? 'შესაბამისი ანგარიშები ვერ მოიძებნა.'
                      : 'ანგარიშები არ არის.'}
                  </p>
                )}
                <div className="border-t px-4 py-3">
                  <DataPagination
                    page={search.page ?? 1}
                    total={data.total}
                    pageSize={20}
                    renderLink={(page) => (
                      <Link to="/admin/access" search={{ ...search, page }} />
                    )}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      <AccountHistorySheet
        open={open && dialog?.view === 'history'}
        account={account}
        actorId={actor.id}
        returnFocus={dialog?.trigger}
        onClose={close}
      />
      <AccountAuthorizationDialog
        open={open && dialog?.view === 'authorization'}
        account={account}
        owner={actor.roles.includes('owner')}
        returnFocus={dialog?.trigger}
        onClose={close}
      />
      <AdminAccountDialog
        open={open && action !== null}
        account={account}
        action={action}
        returnFocus={dialog?.trigger}
        onClose={close}
      />
    </section>
  )
}
