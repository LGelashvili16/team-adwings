import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link } from '@tanstack/react-router'
import { IconWallet, IconUsers, IconClock } from '@tabler/icons-react'
import { Card, CardContent } from '#/components/ui/card'
import { Empty, EmptyHeader, EmptyTitle } from '#/components/ui/empty'
import { Skeleton } from '#/components/ui/skeleton'
import { DataPagination } from '#/components/common/data-pagination'
import { cn } from '#/lib/utils'
import { salaryDirectoryQuery } from '../salary.queries'
import { PayrollPageHeader } from '../components/payroll-page-header'
import { SalaryDirectoryFilters } from '../components/salary-directory-filters'
import { SalaryDirectoryTable } from '../components/salary-directory-table'
import type { Actor } from '#/lib/authorization/actor'
import type { SalaryDirectory } from '../salary.types'
import type { SalaryDirectorySearch } from '../salary.schemas'
import { useListScrollRestoration } from '#/hooks/use-list-return'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

const route = getRouteApi('/_authenticated/manage/payroll/')
export function SalaryDirectoryPage() {
  const { actor } = route.useRouteContext()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  return (
    <div className="flex min-w-0 flex-col gap-section-gap">
      <PayrollPageHeader actor={actor} active="employees" title="ხელფასები" />
      <SalaryDirectoryResults
        actor={actor}
        search={search}
        onFilterChange={(next) => {
          void navigate({ search: next, replace: true, resetScroll: false })
        }}
      />
    </div>
  )
}
function SalaryDirectoryResults({
  actor,
  search,
  onFilterChange,
}: {
  actor: Actor
  search: SalaryDirectorySearch
  onFilterChange: (search: SalaryDirectorySearch) => void
}) {
  const query = useQuery(salaryDirectoryQuery(actor.id, search))
  const view = query.data?.ok ? query.data.value : null
  useListScrollRestoration(!query.isPending)

  // The filters keep one position in the tree for every query state, so a
  // search commit never remounts the input someone is typing in.
  return (
    <>
      {view ? (
        <SalaryCountTiles counts={view.counts} />
      ) : query.isPending ? (
        <div aria-hidden="true" className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col gap-group-gap">
        <SalaryDirectoryFilters search={search} onChange={onFilterChange} />
        {view ? (
          <SalaryDirectoryList view={view} search={search} />
        ) : query.isPending ? (
          <div role="status" aria-busy="true" aria-label="ხელფასები იტვირთება">
            <Skeleton aria-hidden="true" className="h-80 rounded-xl" />
          </div>
        ) : (
          <LoadErrorAlert
            onRetry={() => query.refetch()}
            retrying={query.isFetching}
          >
            {query.data && !query.data.ok
              ? query.data.message
              : 'ხელფასები ვერ ჩაიტვირთა. განაახლეთ გვერდი.'}
          </LoadErrorAlert>
        )}
      </div>
    </>
  )
}

function SalaryCountTiles({ counts }: { counts: SalaryDirectory['counts'] }) {
  return (
    <div className="grid gap-group-gap sm:grid-cols-3">
      {[
        {
          label: 'ყოველთვიური ხელფასი',
          value: counts.monthly,
          icon: IconWallet,
        },
        {
          label: 'საათობრივი ხელფასი',
          value: counts.hourly,
          icon: IconClock,
        },
        {
          label: 'განსასაზღვრი ხელფასი',
          value: counts.unconfigured,
          icon: IconUsers,
          attention: counts.unconfigured > 0,
        },
      ].map(({ label, value, icon: Icon, attention }) => (
        <Card
          key={label}
          className={cn(
            'rounded-2xl shadow-card',
            attention &&
              'bg-badge-red/45 text-badge-red-foreground ring-badge-red-foreground/20',
          )}
        >
          <CardContent className="flex items-center gap-group-gap">
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-xl border',
                attention
                  ? 'border-badge-red-foreground/20 bg-badge-red text-badge-red-foreground'
                  : 'bg-muted/40 text-muted-foreground',
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-caption">{label}</p>
              <p className="text-metric mt-0.5 tabular-nums">{value}</p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function SalaryDirectoryList({
  view,
  search,
}: {
  view: SalaryDirectory
  search: SalaryDirectorySearch
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card">
      {view.records.length ? (
        <SalaryDirectoryTable records={view.records} />
      ) : (
        <div className="p-3.5 md:p-5">
          <Empty className="rounded-xl border border-dashed bg-muted/20 py-10">
            <EmptyHeader>
              <EmptyTitle>თანამშრომლები ვერ მოიძებნა</EmptyTitle>
              <p className="text-caption">შეცვალეთ ძიება ან ფილტრები.</p>
            </EmptyHeader>
          </Empty>
        </div>
      )}
      <div className="border-t px-3.5 py-3 md:px-5">
        <DataPagination
          page={search.page}
          total={view.total}
          pageSize={view.pageSize}
          renderLink={(page) => (
            <Link
              to="/manage/payroll"
              search={{ ...search, page }}
              resetScroll={false}
            />
          )}
        />
      </div>
    </div>
  )
}
