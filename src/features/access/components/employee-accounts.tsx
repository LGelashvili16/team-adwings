import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import { IconUsers, IconUserPlus } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { DataPagination } from '#/components/common/data-pagination'
import { Skeleton } from '#/components/ui/skeleton'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import {
  hasEveryPermission,
  hasPermission,
} from '#/lib/authorization/permissions'
import { employeeAccountsQuery } from '../access.queries'
import { ProvisionAccountForm } from './provision-account-form'
import { AccountCodeDialog } from './account-code-dialog'
import { EmployeeAccountsFilters } from './employee-accounts-filters'
import { EmployeeAccountsTable } from './employee-accounts-table'
import type { IssuedAccountCode } from '../access.types'
import type { Actor } from '#/lib/authorization/actor'
import type { EmployeeAccountSearch } from '../access.schemas'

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
  const [issuedCode, setIssuedCode] = useState<IssuedAccountCode | null>(null)
  const [creating, setCreating] = useState(false)
  const [creatingBusy, setCreatingBusy] = useState(false)
  const data = query.data?.ok ? query.data.value : null
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">თანამშრომლები</h1>
        <Sheet
          open={creating}
          onOpenChange={(open) => {
            if (!creatingBusy) setCreating(open)
          }}
        >
          <SheetTrigger render={<Button />}>
            <IconUserPlus data-icon="inline-start" aria-hidden="true" />
            თანამშრომლის დამატება
          </SheetTrigger>
          <SheetContent
            side="right"
            className="data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
            showCloseButton={!creatingBusy}
          >
            <SheetHeader className="border-b">
              <SheetTitle>ახალი თანამშრომელი</SheetTitle>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <ProvisionAccountForm
                framed={false}
                onCode={(value) => {
                  setCreating(false)
                  setIssuedCode(value)
                }}
                onPendingChange={setCreatingBusy}
                canAssignAdmin={hasEveryPermission(actor, [
                  'admin.access',
                  'users.manage',
                  'roles.manage',
                ])}
                canConfigureSchedule={hasPermission(
                  actor,
                  'attendance.configure',
                )}
                canSetEmploymentDate={hasPermission(
                  actor,
                  'employees.employment.manage',
                )}
              />
            </div>
          </SheetContent>
        </Sheet>
      </header>
      <div className="flex min-w-0 flex-col gap-2">
        <EmployeeAccountsFilters
          search={search}
          onChange={(next, replace) => {
            void navigate({ search: next, replace, resetScroll: false })
          }}
        />
        <div
          aria-label="თანამშრომლების ანგარიშების სია"
          aria-busy={query.isFetching}
          className="min-w-0 overflow-hidden rounded-xl border bg-card"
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
          ) : query.isError || !data ? (
            <Alert className="mx-5 my-5 w-auto">
              <AlertDescription>
                {query.data && !query.data.ok
                  ? query.data.message
                  : 'ანგარიშების ჩატვირთვა ვერ მოხერხდა. გადაამოწმეთ თქვენი წვდომა.'}
              </AlertDescription>
            </Alert>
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
            <div className="border-t px-4 py-3">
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
