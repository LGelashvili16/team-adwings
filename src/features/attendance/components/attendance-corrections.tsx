import { useQuery } from '@tanstack/react-query'
import {
  IconCalendarEvent,
  IconClock,
  IconHistory,
  IconLogin2,
  IconLogout2,
  IconUser,
} from '@tabler/icons-react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from '#/components/ui/pagination'
import { readMyAttendanceCorrections } from '../attendance.functions'
import type { AttendanceCorrection } from '../attendance.types'
import { formatAttendanceTimestamp } from '../attendance.rules'
import { formatGeorgianDate } from '#/lib/date-format'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

function exactTime(value: string | null, timezone: string) {
  if (!value) return 'არ იყო აღრიცხული'
  return formatAttendanceTimestamp(value, timezone)
}

function Correction({ item }: { item: AttendanceCorrection }) {
  return (
    <li className="min-w-0">
      <Card size="sm" className="@container rounded-xl">
        <CardHeader className="flex flex-wrap items-center justify-between gap-control-gap">
          <CardTitle className="text-card-title flex items-center gap-control-gap">
            <IconCalendarEvent
              className="size-icon-md shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <time dateTime={item.workDate}>
              {formatGeorgianDate(item.workDate)}
            </time>
          </CardTitle>
          <span className="text-caption flex items-center gap-1.5 wrap-anywhere md:text-sm">
            <IconUser
              className="size-icon-sm shrink-0 md:size-icon-md"
              aria-hidden="true"
            />
            {item.actorName}
          </span>
        </CardHeader>
        <CardContent className="grid gap-group-gap @3xl:grid-cols-2">
          {(
            [
              { field: 'startedAt', label: 'შესვლა', icon: IconLogin2 },
              { field: 'endedAt', label: 'გასვლა', icon: IconLogout2 },
            ] as const
          ).map(({ field, label, icon: Icon }) => {
            const previous = item.before[field]
            const corrected = item.after[field]
            // Only the start of a running session changed; there is no checkout to compare.
            if (field === 'endedAt' && !corrected) return null
            return (
              <div
                key={field}
                className="min-w-0 rounded-xl border bg-muted/30 p-3"
              >
                <h4 className="text-label mb-2 flex items-center gap-control-gap">
                  <Icon
                    className="size-icon-md text-muted-foreground"
                    aria-hidden="true"
                  />
                  {label}
                </h4>
                <dl className="grid grid-cols-1 gap-control-gap sm:grid-cols-2">
                  <div className="min-w-0 p-2">
                    <dt className="text-caption">ცვლილებამდე</dt>
                    <dd className="mt-1 text-xs wrap-anywhere tabular-nums md:text-sm">
                      {exactTime(previous, item.timezone)}
                    </dd>
                  </div>
                  <div className="min-w-0 rounded-lg bg-background p-2 ring-1 ring-border">
                    <dt className="text-caption">ცვლილების შემდეგ</dt>
                    <dd className="mt-1 text-xs font-semibold wrap-anywhere tabular-nums md:text-sm">
                      {exactTime(corrected, item.timezone)}
                    </dd>
                  </div>
                </dl>
              </div>
            )
          })}
        </CardContent>
        <CardFooter className="flex-wrap justify-between gap-x-4 gap-y-2 text-xs md:text-sm">
          {item.reason.trim() ? (
            <p className="wrap-anywhere">მიზეზი: {item.reason}</p>
          ) : null}
          <p className="text-caption ml-auto flex items-center gap-1.5 tabular-nums">
            <IconClock className="size-icon-sm shrink-0" aria-hidden="true" />
            <time dateTime={item.createdAt}>
              შეცვლილია: {exactTime(item.createdAt, item.timezone)}
            </time>
          </p>
        </CardFooter>
      </Card>
    </li>
  )
}

export function AttendanceCorrections({
  actorId,
  page,
  onPageChange,
}: {
  actorId: string
  page: number
  onPageChange: (page: number) => void
}) {
  const query = useQuery({
    queryKey: ['my-attendance-corrections', actorId, page],
    queryFn: () => readMyAttendanceCorrections({ data: { page } }),
    retry: false,
  })
  const result = query.data
  return (
    <Card className="rounded-2xl py-0">
      <Accordion>
        <AccordionItem value="corrections">
          <AccordionTrigger className="text-card-title items-center px-(--card-spacing) py-3.5 hover:bg-muted/35 hover:no-underline focus-visible:ring-inset md:py-4">
            <span className="flex min-w-0 items-center gap-control-gap pr-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground md:size-9 md:rounded-xl">
                <IconHistory
                  className="size-icon-md md:size-icon-lg"
                  aria-hidden="true"
                />
              </span>
              დროის შესწორებების ისტორია
            </span>
          </AccordionTrigger>
          <AccordionContent className="flex flex-col gap-group-gap border-t px-(--card-spacing) py-3.5 md:py-4 [&_p:not(:last-child)]:mb-0">
            {query.isPending ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="შესწორებები იტვირთება"
              >
                <Skeleton className="h-40 rounded-xl" aria-hidden="true" />
              </div>
            ) : !result?.ok ? (
              <LoadErrorAlert
                onRetry={() => query.refetch()}
                retrying={query.isFetching}
              >
                შესწორებების ისტორია ვერ ჩაიტვირთა.
              </LoadErrorAlert>
            ) : !result.value.items.length ? (
              <p className="text-caption md:text-sm">
                დროის შესწორებები არ არის.
              </p>
            ) : (
              <ul className="flex flex-col gap-group-gap">
                {result.value.items.map((item) => (
                  <Correction key={item.id} item={item} />
                ))}
              </ul>
            )}
            {page > 0 || (result?.ok && result.value.hasMore) ? (
              <Pagination aria-label="შესწორებების გვერდები">
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious
                      render={
                        <Button
                          variant="outline"
                          depth="raised"
                          disabled={page === 0 || query.isFetching}
                          onClick={() => onPageChange(page - 1)}
                        />
                      }
                    />
                  </PaginationItem>
                  <PaginationItem>
                    <span className="text-caption px-3 tabular-nums md:text-sm">
                      გვერდი {page + 1}
                    </span>
                  </PaginationItem>
                  <PaginationItem>
                    <PaginationNext
                      render={
                        <Button
                          variant="outline"
                          depth="raised"
                          disabled={
                            page >= 10000 ||
                            query.isFetching ||
                            !result?.ok ||
                            !result.value.hasMore
                          }
                          onClick={() => onPageChange(page + 1)}
                        />
                      }
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            ) : null}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </Card>
  )
}
