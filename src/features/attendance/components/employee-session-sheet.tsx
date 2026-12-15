import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import {
  IconClock,
  IconHistory,
  IconLogin2,
  IconLogout2,
  IconUser,
} from '@tabler/icons-react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Card, CardContent, CardHeader } from '#/components/ui/card'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from '#/components/ui/pagination'
import { readMyAttendanceSessions } from '../attendance.functions'
import {
  elapsedSeconds,
  formatAttendanceTimestamp,
  formatWorkedTime,
} from '../attendance.rules'
import {
  autoClosedSessionBadge,
  forgottenSessionDayLabel,
  scheduleClosedSessionLabel,
  formatAttendanceDate,
} from '../attendance.presentation'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import { matchGpsVisitsForSession } from '#/features/gps/gps-visit.types'
import { LoadErrorAlert } from '#/components/common/load-error-alert'
import { GpsDepartureNote } from './gps-departure-note'

export function EmployeeSessionSheet({
  actorId,
  date,
  page,
  onPageChange,
  onClose,
}: {
  actorId: string
  date?: string
  page: number
  onPageChange: (page: number) => void
  onClose: () => void
}) {
  // Retain the visible page until the native closing transition finishes.
  const [selection, setSelection] = useState({ date, page })
  if (date && (selection.date !== date || selection.page !== page)) {
    setSelection({ date, page })
  }
  const visibleDate = date ?? selection.date
  const visiblePage = date ? page : selection.page
  const query = useQuery({
    queryKey: ['my-attendance-sessions', actorId, visibleDate, visiblePage],
    queryFn: () => {
      if (!visibleDate) throw new Error('აირჩიეთ სამუშაო დღე.')
      return readMyAttendanceSessions({
        data: { date: visibleDate, page: visiblePage },
      })
    },
    enabled: Boolean(date),
    retry: false,
  })
  const result = query.data
  return (
    <Sheet
      open={Boolean(date)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent
        side="right"
        aria-describedby={undefined}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl motion-reduce:transition-none"
      >
        <SheetHeader className="shrink-0 border-b px-4 py-3.5 pr-12 md:px-6 md:py-4">
          <div className="flex items-center gap-control-gap">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground md:size-9 md:rounded-xl">
              <IconClock
                className="size-icon-md md:size-icon-lg"
                aria-hidden="true"
              />
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-control-gap">
              <SheetTitle className="text-section-title">
                {visibleDate ? `${formatAttendanceDate(visibleDate)} · ` : ''}
                სესიები
              </SheetTitle>
              {result?.ok && result.value.items.length > 0 ? (
                <Badge variant="secondary" className="tabular-nums">
                  {result.value.items.length}
                </Badge>
              ) : null}
            </div>
          </div>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-group-gap overflow-y-auto p-4 md:p-6">
          {query.isPending ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="სესიები იტვირთება"
              className="flex flex-col gap-group-gap"
            >
              <Skeleton className="h-44 rounded-2xl" aria-hidden="true" />
              <Skeleton className="h-44 rounded-2xl" aria-hidden="true" />
            </div>
          ) : !result?.ok ? (
            <LoadErrorAlert
              onRetry={() => query.refetch()}
              retrying={query.isFetching}
            >
              სესიები ვერ ჩაიტვირთა. განაახლეთ გვერდი და სცადეთ ხელახლა.
            </LoadErrorAlert>
          ) : !result.value.items.length ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed bg-muted/20 px-4 py-10 text-center">
              <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <IconClock className="size-icon-lg" aria-hidden="true" />
              </span>
              <p className="text-body text-muted-foreground">
                ამ დღეს სესიები არ არის.
              </p>
            </div>
          ) : (
            result.value.items.map((session) => {
              const matchedGpsVisits = matchGpsVisitsForSession(
                session,
                Array.isArray(result.value.gpsVisits)
                  ? result.value.gpsVisits
                  : [],
                result.value.serverNow,
              )
              const duration = formatWorkedTime(
                elapsedSeconds(
                  session.startedAt,
                  session.endedAt ?? result.value.serverNow,
                ),
              )
              return (
                <Card
                  key={session.id}
                  className="gap-0 overflow-hidden rounded-2xl py-0"
                >
                  <CardHeader className="border-b bg-muted/25 px-4 py-3.5 md:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-group-gap">
                      <div className="flex items-center gap-2.5">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground ring-1 ring-border/70">
                          <IconClock
                            className="size-icon-md"
                            aria-hidden="true"
                          />
                        </span>
                        <div className="flex flex-col">
                          <span className="text-caption">ხანგრძლივობა</span>
                          <span className="text-lg font-semibold tracking-tight tabular-nums md:text-xl">
                            {duration}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {!session.endedAt ? (
                          <Badge variant="green">მიმდინარე</Badge>
                        ) : null}
                        {session.scheduleClosedAt ? (
                          <Badge variant="secondary">
                            {scheduleClosedSessionLabel}
                          </Badge>
                        ) : null}
                        {session.autoClosedAt
                          ? (() => {
                              const autoClosed = autoClosedSessionBadge(
                                session.reviewState,
                              )
                              return (
                                <Badge variant={autoClosed.variant}>
                                  {autoClosed.label}
                                </Badge>
                              )
                            })()
                          : null}
                        {session.uncounted ? (
                          <Badge variant="red">
                            {forgottenSessionDayLabel}
                          </Badge>
                        ) : null}
                        {session.corrected ? (
                          <Badge variant="secondary">შესწორებულია</Badge>
                        ) : null}
                        {session.reviewState === 'approved' ||
                        session.reviewState === 'rejected' ? (
                          <Badge
                            variant={
                              session.reviewState === 'approved'
                                ? 'green'
                                : 'red'
                            }
                          >
                            {session.reviewState === 'approved'
                              ? 'დადასტურებული'
                              : 'უარყოფილი'}
                          </Badge>
                        ) : null}
                        {matchedGpsVisits.length > 0 ? (
                          <GpsZoneVisitsPopover
                            visits={matchedGpsVisits}
                            serverNow={result.value.serverNow}
                            manualSession={{
                              startedAt: session.startedAt,
                              endedAt: session.endedAt,
                              timezone: session.timezone,
                            }}
                            compact
                          />
                        ) : null}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 md:p-5">
                    <dl className="grid gap-control-gap sm:grid-cols-2">
                      {(
                        [
                          {
                            field: 'startedAt',
                            label: 'შესვლა',
                            icon: IconLogin2,
                            iconTone:
                              'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
                          },
                          {
                            field: 'endedAt',
                            label: 'გასვლა',
                            icon: IconLogout2,
                            iconTone:
                              'bg-amber-500/12 text-amber-600 dark:text-amber-400',
                          },
                        ] as const
                      ).map(({ field, label, icon: Icon, iconTone }) => {
                        const current = session[field]
                        const original =
                          field === 'startedAt'
                            ? session.originalStartedAt
                            : session.originalEndedAt
                        const recorder =
                          field === 'startedAt'
                            ? (session.startedBy ?? 'ისტორიული ჩანაწერი')
                            : (session.endedBy ??
                              (session.gpsDeparture?.outcome === 'closed'
                                ? 'სისტემა (GPS)'
                                : session.autoClosedAt ||
                                    session.scheduleClosedAt
                                  ? 'სისტემა'
                                  : 'ისტორიული ჩანაწერი'))
                        return (
                          <div
                            key={field}
                            className="flex min-w-0 flex-col gap-2 rounded-xl border border-border/70 bg-muted/20 p-3.5"
                          >
                            <dt className="flex items-center gap-control-gap text-xs font-medium text-muted-foreground">
                              <span
                                className={`flex size-6 shrink-0 items-center justify-center rounded-md ${iconTone}`}
                              >
                                <Icon
                                  className="size-icon-sm"
                                  aria-hidden="true"
                                />
                              </span>
                              {label}
                            </dt>
                            <dd className="text-xs font-semibold tabular-nums md:text-sm">
                              {current ? (
                                <time dateTime={current}>
                                  {formatAttendanceTimestamp(
                                    current,
                                    session.timezone,
                                  )}
                                </time>
                              ) : (
                                <span className="text-muted-foreground">
                                  მიმდინარე
                                </span>
                              )}
                            </dd>
                            {field === 'startedAt' || current ? (
                              <dd className="text-caption flex items-center gap-1.5 wrap-anywhere">
                                <IconUser
                                  className="size-icon-xs shrink-0"
                                  aria-hidden="true"
                                />
                                <span>აღრიცხა: {recorder}</span>
                              </dd>
                            ) : null}
                            {session.corrected && original !== current ? (
                              <dd className="text-caption mt-0.5 flex items-start gap-1.5 rounded-lg border border-dashed bg-background/60 px-2.5 py-1.5 tabular-nums">
                                <IconHistory
                                  className="mt-0.5 size-icon-xs shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  თავდაპირველად:{' '}
                                  {original
                                    ? formatAttendanceTimestamp(
                                        original,
                                        session.timezone,
                                      )
                                    : 'არ იყო აღრიცხული'}
                                </span>
                              </dd>
                            ) : null}
                          </div>
                        )
                      })}
                    </dl>
                    {session.gpsDeparture?.outcome === 'closed' ? (
                      <div className="mt-3">
                        <GpsDepartureNote
                          departure={session.gpsDeparture}
                          timezone={session.timezone}
                          showReview={false}
                        />
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              )
            })
          )}
          {visiblePage > 0 || (result?.ok && result.value.hasMore) ? (
            <Pagination aria-label="სესიების გვერდები">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    render={
                      <Button
                        variant="outline"
                        depth="raised"
                        disabled={visiblePage === 0 || query.isFetching}
                        onClick={() => onPageChange(visiblePage - 1)}
                      />
                    }
                  />
                </PaginationItem>
                <PaginationItem>
                  <span className="text-caption px-3 tabular-nums md:text-sm">
                    გვერდი {visiblePage + 1}
                  </span>
                </PaginationItem>
                <PaginationItem>
                  <PaginationNext
                    render={
                      <Button
                        variant="outline"
                        depth="raised"
                        disabled={
                          visiblePage >= 10000 ||
                          query.isFetching ||
                          !result?.ok ||
                          !result.value.hasMore
                        }
                        onClick={() => onPageChange(visiblePage + 1)}
                      />
                    }
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
