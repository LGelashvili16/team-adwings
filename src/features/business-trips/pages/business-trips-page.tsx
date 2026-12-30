import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { IconLuggage, IconPlus } from '@tabler/icons-react'
import { toast } from 'sonner'
import { DataPagination } from '#/components/common/data-pagination'
import { LoadErrorAlert } from '#/components/common/load-error-alert'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import {
  useListLinkState,
  useListScrollRestoration,
} from '#/hooks/use-list-return'
import { businessTripListQuery } from '../business-trips.queries'
import { BusinessTripSearch } from '../components/business-trip-search'
import { BusinessTripsTable } from '../components/business-trips-table'
import type { BusinessTripSearch as Search } from '../business-trips.schemas'

/** `/manage/business-trips`: the trip list with search, the status filter and pagination. */
export function BusinessTripsPage({
  actorId,
  search,
  onChange,
}: {
  actorId: string
  search: Search
  onChange: (next: Search, replace: boolean) => void
}) {
  const query = useQuery(businessTripListQuery(actorId, search))
  const listState = useListLinkState()
  useListScrollRestoration(!query.isPending)
  const page = search.page ?? 1
  const filtered = Boolean(
    search.q || (search.status && search.status !== 'active'),
  )
  async function retry() {
    const result = await query.refetch()
    if (result.isError)
      toast.error('მივლინებები ვერ ჩაიტვირთა. სცადეთ ხელახლა.')
  }

  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <header className="flex flex-col gap-group-gap sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-page-title">მივლინებები</h1>
        <Button
          className="w-full sm:w-auto"
          nativeButton={false}
          render={<Link to="/manage/business-trips/new" state={listState} />}
        >
          <IconPlus data-icon="inline-start" aria-hidden="true" />
          ახალი მივლინება
        </Button>
      </header>
      <div className="flex min-w-0 flex-col gap-group-gap">
        <BusinessTripSearch search={search} onChange={onChange} />
        <div className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card">
          <div aria-busy={query.isFetching}>
            {query.isPending ? (
              <div role="status" aria-busy="true" className="p-3.5 md:p-5">
                <span className="sr-only">მივლინებები იტვირთება</span>
                <div aria-hidden="true" className="flex flex-col gap-3">
                  {[0, 1, 2, 3].map((row) => (
                    <Skeleton
                      key={row}
                      className="h-14 w-full rounded-lg motion-reduce:animate-none"
                    />
                  ))}
                </div>
              </div>
            ) : query.isError ? (
              <LoadErrorAlert
                className="p-3.5 md:p-5"
                onRetry={() => void retry()}
                retrying={query.isFetching}
              >
                მივლინებები ვერ ჩაიტვირთა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.
              </LoadErrorAlert>
            ) : (
              <>
                {query.data.records.length ? (
                  <BusinessTripsTable items={query.data.records} />
                ) : (
                  <div className="p-3.5 md:p-5">
                    <div
                      role="status"
                      className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/20 px-4 py-10 text-center"
                    >
                      <span className="flex size-10 items-center justify-center rounded-xl bg-muted/80 text-muted-foreground ring-1 ring-inset ring-border/70">
                        <IconLuggage
                          className="size-icon-lg"
                          aria-hidden="true"
                        />
                      </span>
                      <p className="text-body text-muted-foreground">
                        {page > 1
                          ? 'ამ გვერდზე მივლინებები არ არის.'
                          : filtered
                            ? 'შესაბამისი მივლინებები ვერ მოიძებნა.'
                            : 'მივლინებები ჯერ არ არის.'}
                      </p>
                      {page > 1 ? (
                        <Button
                          variant="outline"
                          depth="raised"
                          onClick={() =>
                            onChange({ ...search, page: 1 }, false)
                          }
                        >
                          პირველ გვერდზე დაბრუნება
                        </Button>
                      ) : null}
                    </div>
                  </div>
                )}
                <div className="border-t px-3.5 py-3 md:px-5 md:py-4">
                  <DataPagination
                    page={page}
                    total={query.data.total}
                    pageSize={query.data.pageSize}
                    renderLink={(next) => (
                      <Link
                        to="/manage/business-trips"
                        search={{ ...search, page: next }}
                      />
                    )}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
