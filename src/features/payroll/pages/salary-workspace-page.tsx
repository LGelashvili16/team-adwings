import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { IconEdit } from '@tabler/icons-react'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Button } from '#/components/ui/button'
import { Card } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'
import { DataPagination } from '#/components/common/data-pagination'
import { accountInitials } from '#/features/access/access.presentation'
import { hasPermission } from '#/lib/authorization/permissions'
import { salaryDirectorySchema } from '../salary.schemas'
import { employeeSalaryQuery } from '../salary.queries'
import { SalarySummary } from '../components/salary-summary'
import { SalaryHistory } from '../components/salary-history'
import { SalaryEditor } from '../components/salary-editor'
import { EmployeeRestDayPolicyCard } from '../components/employee-rest-day-policy-card'
import { SalaryStartDateNotice } from '../components/salary-start-date-notice'
import type { Actor } from '#/lib/authorization/actor'
import type { SalaryEmployee } from '../salary.types'
import { ListBackLink } from '#/components/common/list-back-link'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

const employeeRoute = getRouteApi('/_authenticated/manage/payroll/$userId')
export function EmployeeSalaryPage() {
  const { actor } = employeeRoute.useRouteContext()
  const { userId } = employeeRoute.useParams()
  const { page } = employeeRoute.useSearch()
  return (
    <SalaryWorkspace key={userId} actor={actor} userId={userId} page={page} />
  )
}
export function SalaryWorkspace({
  actor,
  userId,
  page,
}: {
  actor: Actor
  userId: string
  page: number
}) {
  const query = useQuery(employeeSalaryQuery(actor.id, userId, page))
  const [draft, setDraft] = useState<{
    key: number
    targets: SalaryEmployee[]
  } | null>(null)
  const [open, setOpen] = useState(false)
  const view = query.data?.ok ? query.data.value : null
  const canEdit =
    hasPermission(actor, 'payroll.terms.manage') &&
    (actor.id !== userId || hasPermission(actor, 'payroll.terms.manage.self'))
  const header = (
    <header className="relative flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        {view ? (
          <Avatar
            className="size-12 shrink-0 ring-1 ring-border sm:size-14"
            aria-hidden="true"
          >
            <AvatarFallback className="bg-accent text-lg font-semibold text-accent-foreground">
              {accountInitials(view.employee.name)}
            </AvatarFallback>
          </Avatar>
        ) : null}
        <div className="min-w-0">
          <h1 className="text-page-title wrap-anywhere">
            {view?.employee.name ?? 'თანამშრომლის ხელფასი'}
          </h1>
          {view?.employee.jobTitle ? (
            <p className="text-caption mt-1 wrap-anywhere">
              {view.employee.jobTitle}
            </p>
          ) : null}
        </div>
      </div>
      {canEdit && view ? (
        <Button
          depth="raised"
          className="max-sm:w-full"
          onClick={() => {
            setDraft({ key: (draft?.key ?? 0) + 1, targets: [view.employee] })
            setOpen(true)
          }}
        >
          <IconEdit data-icon="inline-start" aria-hidden="true" />
          ხელფასის განსაზღვრა
        </Button>
      ) : null}
    </header>
  )
  return (
    <div className="flex w-full min-w-0 flex-col gap-section-gap">
      <ListBackLink
        searchSchema={salaryDirectorySchema}
        renderLink={(search) => (
          <Link to="/manage/payroll" search={search ?? {}} />
        )}
      >
        თანამშრომლების ხელფასები
      </ListBackLink>
      <Card className="rounded-2xl bg-linear-to-br from-muted/60 via-card to-card px-4 py-5 shadow-card sm:px-6">
        {header}
      </Card>
      {query.isPending ? (
        <div role="status" aria-busy="true" aria-label="ხელფასი იტვირთება">
          <div aria-hidden="true" className="flex flex-col gap-6">
            <div className="grid gap-4 lg:grid-cols-3">
              <Skeleton className="h-56 rounded-xl" />
              <Skeleton className="h-56 rounded-xl" />
              <Skeleton className="h-56 rounded-xl" />
            </div>
            <Skeleton className="h-64 rounded-xl" />
          </div>
        </div>
      ) : !view ? (
        <LoadErrorAlert
          onRetry={() => query.refetch()}
          retrying={query.isFetching}
        >
          {query.data && !query.data.ok
            ? query.data.message
            : 'ხელფასი ვერ ჩაიტვირთა. განაახლეთ გვერდი.'}
        </LoadErrorAlert>
      ) : (
        <>
          {view.employment ? (
            <SalaryStartDateNotice
              actor={actor}
              userId={userId}
              name={view.employee.name}
              hasStartDate={view.employment.hasStartDate}
            />
          ) : null}
          <SalarySummary
            employee={view.employee}
            extra={<EmployeeRestDayPolicyCard actor={actor} userId={userId} />}
          />
          {userId === actor.id && !canEdit ? (
            <p className="text-sm text-muted-foreground">
              საკუთარი ხელფასის შესაცვლელად მიმართეთ სხვა უფლებამოსილ პირს.
            </p>
          ) : null}
          <SalaryHistory
            history={view.history}
            timezone={view.timezone}
            pagination={
              view.total > view.pageSize || page > 1 ? (
                <DataPagination
                  page={page}
                  total={view.total}
                  pageSize={view.pageSize}
                  renderLink={(next) => (
                    <Link
                      to="/manage/payroll/$userId"
                      params={{ userId }}
                      search={{ page: next }}
                      state={true}
                      resetScroll={false}
                    />
                  )}
                />
              ) : undefined
            }
          />
          {draft ? (
            <SalaryEditor
              key={draft.key}
              actorId={actor.id}
              targets={draft.targets}
              today={view.today}
              open={open}
              onClose={() => setOpen(false)}
            />
          ) : null}
        </>
      )}
    </div>
  )
}
