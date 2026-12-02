import { OwnDayOffBalance } from './day-off-allowance-card'
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { IconCalendarEvent, IconPlus } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import { DataPagination } from '#/components/common/data-pagination'
import { leaveListQuery } from '../leave.queries'
import type { LeaveSearch as Search } from '../leave.schemas'
import type { LeaveItem } from '../leave.types'
import { LeaveSearch } from './leave-search'
import { LeaveTable } from './leave-table'
import { LeaveRequestForm } from './leave-request-form'
import { LeaveReviewForm } from './leave-review-form'

export function LeaveListView({
  actorId,
  search,
  review = false,
  onChange,
}: {
  actorId: string
  search: Search
  review?: boolean
  onChange: (search: Search, replace: boolean) => void
}) {
  const query = useQuery(leaveListQuery(actorId, search, review))
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<LeaveItem | null>(null)
  async function refresh() {
    const result = await query.refetch()
    if (result.isError)
      toast.error('სია ვერ განახლდა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.')
    else toast.success('მოთხოვნების სია განახლდა.')
  }
  const filtered = Boolean(
    search.q || (search.status && search.status !== 'all'),
  )
  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <header className="flex flex-col gap-group-gap sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h1 className="text-page-title">
          {review
            ? 'შვებულებისა და ბიულეტენის განხილვა'
            : 'შვებულება & ბიულეტენი'}
        </h1>
        {!review ? (
          <Dialog open={creating} onOpenChange={setCreating}>
            <DialogTrigger
              render={<Button depth="raised" className="w-full sm:w-auto" />}
            >
              <IconPlus data-icon="inline-start" aria-hidden="true" />
              ახალი მოთხოვნა
            </DialogTrigger>
            <DialogContent
              aria-describedby={undefined}
              className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
            >
              <DialogHeader className="shrink-0 border-b px-4 py-3.5 pr-12 md:px-6 md:py-4">
                <DialogTitle className="text-section-title">
                  ახალი მოთხოვნა
                </DialogTitle>
              </DialogHeader>
              <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
                <LeaveRequestForm onSaved={() => setCreating(false)} />
              </div>
            </DialogContent>
          </Dialog>
        ) : null}
      </header>
      {!review ? <OwnDayOffBalance actorId={actorId} /> : null}
      <div className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card">
        <div className="border-b p-3.5 md:p-5">
          <LeaveSearch search={search} onChange={onChange} />
        </div>
        <div aria-busy={query.isFetching}>
          {query.isPending ? (
            <div role="status" aria-busy="true" className="p-3.5 md:p-5">
              <span className="sr-only">მოთხოვნები იტვირთება</span>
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
            <div className="p-3.5 md:p-5">
              <Alert variant="destructive">
                <AlertDescription>
                  მოთხოვნები ვერ ჩაიტვირთა. გადაამოწმეთ წვდომა და სცადეთ
                  ხელახლა.
                </AlertDescription>
              </Alert>
              <Button
                variant="outline"
                depth="raised"
                className="mt-4"
                disabled={query.isFetching}
                aria-busy={query.isFetching}
                onClick={() => void refresh()}
              >
                {query.isFetching ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : null}
                ხელახლა ცდა
              </Button>
            </div>
          ) : (
            <>
              {query.data.items.length ? (
                <LeaveTable
                  items={query.data.items}
                  actorId={actorId}
                  review={review}
                  onReview={setSelected}
                />
              ) : (
                <div className="p-3.5 md:p-5">
                  <div
                    role="status"
                    className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/20 px-4 py-10 text-center"
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl bg-muted/80 text-muted-foreground ring-1 ring-inset ring-border/70">
                      <IconCalendarEvent
                        className="size-icon-lg"
                        aria-hidden="true"
                      />
                    </span>
                    <p className="text-body text-muted-foreground">
                      {(search.page ?? 1) > 1
                        ? 'ამ გვერდზე მოთხოვნები არ არის.'
                        : filtered
                          ? 'შესაბამისი მოთხოვნები ვერ მოიძებნა.'
                          : 'მოთხოვნები ჯერ არ არის.'}
                    </p>
                    {(search.page ?? 1) > 1 ? (
                      <Button
                        variant="outline"
                        depth="raised"
                        onClick={() => onChange({ ...search, page: 1 }, false)}
                      >
                        პირველ გვერდზე დაბრუნება
                      </Button>
                    ) : null}
                  </div>
                </div>
              )}
              <div className="border-t px-3.5 py-3 md:px-5">
                <DataPagination
                  page={search.page ?? 1}
                  total={query.data.total}
                  pageSize={query.data.pageSize}
                  renderLink={(page) =>
                    review ? (
                      <Link to="/manage/leave" search={{ ...search, page }} />
                    ) : (
                      <Link to="/leave" search={{ ...search, page }} />
                    )
                  }
                />
              </div>
            </>
          )}
        </div>
      </div>
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
      >
        <DialogContent
          aria-describedby={undefined}
          className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
        >
          <DialogHeader className="shrink-0 border-b px-4 py-3.5 pr-12 md:px-6 md:py-4">
            <DialogTitle className="text-section-title">
              მოთხოვნის განხილვა
            </DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
            {selected ? (
              <LeaveReviewForm
                key={`${selected.id}:${selected.revision}`}
                item={selected}
                onSaved={() => setSelected(null)}
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
