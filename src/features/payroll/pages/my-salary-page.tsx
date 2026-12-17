import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { IconAlertTriangle, IconX } from '@tabler/icons-react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import { DataPagination } from '#/components/common/data-pagination'
import { MyLivePayroll } from '../components/my-live-payroll/my-live-payroll'
import { PayrollMonthControl } from '../components/payroll-month-control'
import { SalaryHistory } from '../components/salary-history'
import { SalaryStatements } from '../components/salary-statements'
import { SalarySummary } from '../components/salary-summary'
import { mySalaryQuery } from '../salary.queries'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

const route = getRouteApi('/_authenticated/payroll')

export function MySalaryPage() {
  const { actor } = route.useRouteContext()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  // The salary read takes only its own fields; the live month has its own query.
  const { liveMonth, livePeriod, ...salarySearch } = search
  const query = useQuery(mySalaryQuery(actor.id, salarySearch))
  const view = query.data?.ok ? query.data.value : null
  const [historyOpen, setHistoryOpen] = useState(false)

  return (
    <div className="flex w-full min-w-0 flex-col gap-section-gap">
      <h1 className="text-page-title">ხელფასი</h1>
      {/* Temporary notice while employee payroll is being validated with real data. */}
      <Alert variant="warning">
        <IconAlertTriangle aria-hidden="true" />
        <AlertTitle>ხელფასის გვერდი სატესტო რეჟიმშია</AlertTitle>
        <AlertDescription>
          ზოგიერთი მონაცემი შეიძლება ზუსტი არ იყოს. თუ უზუსტობას შეამჩნევთ,
          მიმართეთ HR-ს.
        </AlertDescription>
      </Alert>
      {query.isPending ? (
        <div role="status" aria-busy="true" aria-label="ხელფასი იტვირთება">
          <div aria-hidden="true" className="flex flex-col gap-section-gap">
            <Skeleton className="h-48 rounded-2xl md:h-40" />
            <Skeleton className="h-60 rounded-2xl" />
            <Skeleton className="h-16 rounded-2xl" />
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
          <SalarySummary employee={view.employee} personal />
          <MyLivePayroll
            actorId={actor.id}
            month={liveMonth}
            period={livePeriod}
            onChange={(next) => {
              void navigate({
                search: { ...search, ...next },
                resetScroll: false,
              })
            }}
          />
          {/* Payouts are no longer recorded, so the archive appears only for people with history. */}
          {view.statements.total > 0 || search.month ? (
            <SalaryStatements
              records={view.statements.records}
              loading={query.isPlaceholderData}
              filtered={Boolean(search.month)}
              filter={
                <div className="flex w-full items-center gap-control-gap sm:w-auto">
                  <div className="min-w-0 flex-1">
                    <PayrollMonthControl
                      id="salary-history-month"
                      month={search.month ?? view.today.slice(0, 7)}
                      placeholder={search.month ? undefined : 'ყველა თვე'}
                      onChange={(month) => {
                        void navigate({
                          search: { ...search, month, statementPage: 1 },
                          resetScroll: false,
                        })
                      }}
                    />
                  </div>
                  {search.month ? (
                    <Button
                      variant="destructive"
                      depth="raised"
                      size="icon"
                      className="size-control-md shrink-0 rounded-full"
                      onClick={() => {
                        void navigate({
                          search: {
                            ...search,
                            month: undefined,
                            statementPage: 1,
                          },
                          resetScroll: false,
                        })
                      }}
                      aria-label="თვის ფილტრის გასუფთავება"
                      title="თვის ფილტრის გასუფთავება"
                    >
                      <IconX
                        className="size-icon-sm md:size-icon-md"
                        aria-hidden="true"
                      />
                    </Button>
                  ) : null}
                </div>
              }
              pagination={
                !query.isPlaceholderData &&
                view.statements.total > view.statements.pageSize ? (
                  <DataPagination
                    label="თვის უწყისების გვერდები"
                    page={view.statements.page}
                    total={view.statements.total}
                    pageSize={view.statements.pageSize}
                    renderLink={(statementPage) => (
                      <Link
                        to="/payroll"
                        search={{ ...search, statementPage }}
                        resetScroll={false}
                      />
                    )}
                  />
                ) : undefined
              }
            />
          ) : null}
          <SalaryHistory
            heading="ხელფასის ცვლილებები"
            history={view.history}
            timezone={view.timezone}
            disclosure={{ open: historyOpen, onOpenChange: setHistoryOpen }}
            pagination={
              view.total > view.pageSize || search.page > 1 ? (
                <DataPagination
                  label="ხელფასის ცვლილებების გვერდები"
                  page={search.page}
                  total={view.total}
                  pageSize={view.pageSize}
                  renderLink={(page) => (
                    <Link
                      to="/payroll"
                      search={{ ...search, page }}
                      resetScroll={false}
                    />
                  )}
                />
              ) : undefined
            }
          />
        </>
      )}
    </div>
  )
}
