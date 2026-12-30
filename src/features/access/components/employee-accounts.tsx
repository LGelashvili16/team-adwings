import { useRef, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import { IconUsers, IconUserPlus } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { DataPagination } from '#/components/common/data-pagination'
import { Skeleton } from '#/components/ui/skeleton'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { hasPermission } from '#/lib/authorization/permissions'
import { assignableRoles } from '../access.actions'
import { employeeAccountsQuery } from '../access.queries'
import { ProvisionAccountForm } from './provision-account-form'
import { AccountCodeDialog } from './account-code-dialog'
import { EmployeeAccountsFilters } from './employee-accounts-filters'
import { EmployeeAccountsTable } from './employee-accounts-table'
import type { IssuedAccountCode } from '../access.types'
import type { Actor } from '#/lib/authorization/actor'
import type { EmployeeAccountSearch } from '../access.schemas'
import { useListScrollRestoration } from '#/hooks/use-list-return'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

const route = getRouteApi('/_authenticated/manage/employees/')

export function EmployeeAccounts({
  search,
  actor,
}: {
  search: EmployeeAccountSearch
  actor: Actor
}) {
  const navigate = route.useNavigate()
  const query = useQuery({
    ...employeeAccountsQuery(actor.id, search),
    placeholderData: keepPreviousData,
  })
  useListScrollRestoration(!query.isPending)
  const [issuedCode, setIssuedCode] = useState<IssuedAccountCode | null>(null)
  const [creating, setCreating] = useState(false)
  const [creatingBusy, setCreatingBusy] = useState(false)
  const createPopupRef = useRef<HTMLDivElement>(null)
  const data = query.data?.ok ? query.data.value : null
  // A new account needs its employment date, which only employment managers may set.
  const canCreate = hasPermission(actor, 'employees.employment.manage')
  return (
    <div className="flex flex-col gap-section-gap">
      <header className="flex flex-col gap-control-gap sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h1 className="text-page-title">თანამშრომლები</h1>
        {canCreate ? (
          <Sheet
            open={creating}
            onOpenChange={(open) => {
              if (!creatingBusy) setCreating(open)
            }}
          >
            <SheetTrigger
              render={<Button depth="raised" className="w-full sm:w-auto" />}
            >
              <IconUserPlus data-icon="inline-start" aria-hidden="true" />
              თანამშრომლის დამატება
            </SheetTrigger>
            <SheetContent
              ref={createPopupRef}
              initialFocus={createPopupRef}
              side="right"
              className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
              showCloseButton={!creatingBusy}
            >
              <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-12 md:px-6">
                <SheetTitle className="text-section-title flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary md:size-9">
                    <IconUserPlus className="size-icon-lg" aria-hidden="true" />
                  </span>
                  ახალი თანამშრომელი
                </SheetTitle>
              </SheetHeader>
              <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
                <ProvisionAccountForm
                  framed={false}
                  onCode={(value) => {
                    setCreating(false)
                    setIssuedCode(value)
                  }}
                  onPendingChange={setCreatingBusy}
                  availableRoles={assignableRoles(actor)}
                  canConfigureSchedule={hasPermission(
                    actor,
                    'attendance.configure',
                  )}
                />
              </div>
            </SheetContent>
          </Sheet>
        ) : null}
      </header>
      <div className="flex min-w-0 flex-col gap-group-gap">
        <EmployeeAccountsFilters
          search={search}
          onChange={(next, replace) => {
            void navigate({ search: next, replace, resetScroll: false })
          }}
        />
        <div
          aria-label="თანამშრომლების ანგარიშების სია"
          aria-busy={query.isFetching}
          className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card"
        >
          {query.isPending ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="ანგარიშები იტვირთება"
            >
              <div aria-hidden="true" className="flex flex-col gap-3 p-5">
                {[1, 2, 3].map((key) => (
                  <Skeleton key={key} className="h-12 w-full rounded-xl" />
                ))}
              </div>
            </div>
          ) : !data ? (
            <LoadErrorAlert
              onRetry={() => query.refetch()}
              retrying={query.isFetching}
              className="p-5"
            >
              {query.data && !query.data.ok
                ? query.data.message
                : 'ანგარიშების ჩატვირთვა ვერ მოხერხდა. გადაამოწმეთ თქვენი წვდომა.'}
            </LoadErrorAlert>
          ) : !data.records.length ? (
            <div className="flex flex-col items-center gap-3 px-5 py-12 text-center text-sm text-muted-foreground">
              <IconUsers className="size-8" aria-hidden="true" />
              <p>
                {search.q
                  ? 'ძიების შესაბამისი თანამშრომელი ვერ მოიძებნა.'
                  : search.employment === 'former' && search.page === 1
                    ? 'ყოფილი თანამშრომლები ჯერ არ არიან.'
                    : 'ამ გვერდზე თანამშრომლის ანგარიშები არ არის.'}
              </p>
            </div>
          ) : (
            <EmployeeAccountsTable records={data.records} actorId={actor.id} />
          )}
          {data ? (
            <div className="border-t px-3.5 py-3 md:px-5">
              <DataPagination
                page={search.page}
                total={data.total}
                pageSize={20}
                renderLink={(nextPage) => (
                  <Link
                    to="/manage/employees"
                    search={{ ...search, page: nextPage }}
                  />
                )}
              />
            </div>
          ) : null}
        </div>
      </div>
      {issuedCode ? (
        <AccountCodeDialog
          value={issuedCode}
          onClose={() => setIssuedCode(null)}
        />
      ) : null}
    </div>
  )
}
