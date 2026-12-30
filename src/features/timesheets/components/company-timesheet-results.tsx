import { useMemo } from 'react'
import type { ReactElement } from 'react'
import { IconClock } from '@tabler/icons-react'
import { DataPagination } from '#/components/common/data-pagination'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { TimesheetDaysTable } from './timesheet-days-table'
import type { UseQueryResult } from '@tanstack/react-query'
import type { TimesheetResult, TimesheetSearch } from '../timesheets.types'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

export function CompanyTimesheetResults({
  query,
  search,
  onRetry,
  renderLink,
  onOpenDay,
}: {
  query: UseQueryResult<TimesheetResult, Error>
  search: TimesheetSearch
  onRetry: () => void
  renderLink: (search: TimesheetSearch) => ReactElement
  onOpenDay?: (date: string) => void
}) {
  const result = query.data
  const month = result?.month ?? search.month
  const filtered = Boolean(
    search.q || (search.status && search.status !== 'all'),
  )
  const reset = {
    ...search,
    month,
    page: 0,
    q: undefined,
    status: undefined,
  }
  const rows = useMemo(
    () =>
      result?.rows.map((row) => ({
        ...row,
        month: result.month,
      })) ?? [],
    [result],
  )
  return (
    <div aria-busy={query.isFetching}>
      {query.isFetching && !query.isPending ? (
        <span role="status" className="sr-only">
          სამუშაო საათები ახლდება
        </span>
      ) : null}
      {query.isPending ? (
        <div
          role="status"
          aria-busy="true"
          className="flex flex-col gap-group-gap p-3.5 md:p-5"
        >
          <span className="sr-only">სამუშაო საათები იტვირთება</span>
          <div
            aria-hidden="true"
            className="flex flex-col gap-control-gap md:gap-3"
          >
            {[0, 1, 2, 3].map((row) => (
              <Skeleton
                key={row}
                className="h-12 w-full rounded-lg motion-reduce:animate-none"
              />
            ))}
          </div>
        </div>
      ) : query.isError ? (
        <LoadErrorAlert
          className="p-3.5 md:p-5"
          title="სამუშაო საათები ვერ ჩაიტვირთა."
          onRetry={onRetry}
          retrying={query.isFetching}
        >
          გადაამოწმეთ წვდომა და სცადეთ ხელახლა.
        </LoadErrorAlert>
      ) : result ? (
        <>
          {rows.length || result.absences.length ? (
            <TimesheetDaysTable
              rows={rows}
              absences={result.absences}
              search={{ ...search, month }}
              renderLink={renderLink}
              hideEmployee
              onOpenDay={onOpenDay}
            />
          ) : (
            <Empty role="status">
              <EmptyHeader>
                <EmptyMedia aria-hidden="true">
                  <IconClock />
                </EmptyMedia>
                <EmptyTitle>
                  {(search.page ?? 0) > 0 && result.total > 0
                    ? 'ამ გვერდზე ჩანაწერები არ არის'
                    : filtered
                      ? 'შესაბამისი ჩანაწერები ვერ მოიძებნა'
                      : 'ამ თვეში ჩანაწერები არ არის'}
                </EmptyTitle>
              </EmptyHeader>
              {filtered || (search.page ?? 0) > 0 ? (
                <EmptyContent>
                  <Button
                    variant="outline"
                    depth="raised"
                    nativeButton={false}
                    role="link"
                    render={renderLink(reset)}
                  >
                    {filtered
                      ? 'ფილტრების გასუფთავება'
                      : 'პირველ გვერდზე დაბრუნება'}
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          )}
          <div className="border-t px-3.5 py-3 md:px-5">
            {/* Existing timesheet URLs use a zero-based page; the shared pagination displays one-based pages. */}
            <DataPagination
              page={(search.page ?? 0) + 1}
              total={result.total}
              pageSize={result.pageSize}
              renderLink={(page) =>
                renderLink({ ...search, month, page: page - 1 })
              }
            />
          </div>
        </>
      ) : null}
    </div>
  )
}
