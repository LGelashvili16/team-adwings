import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import { IconMessageReport, IconPlus } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { DataPagination } from '#/components/common/data-pagination'
import { complaintKeys, complaintListOptions } from '../complaints.queries'
import type { ComplaintSearch } from '../complaints.schemas'
import { ComplaintSearch as Search } from './complaint-search'
import { ComplaintTable } from './complaint-table'
import { ComplaintUnreadLegend } from './complaint-unread'
import { ComplaintCreateForm } from './complaint-create-form'
import { ComplaintDetailView, ComplaintsLoading } from './complaint-detail-view'

export function ComplaintListView({
  actorId,
  search,
  review = false,
  onChange,
}: {
  actorId: string
  search: ComplaintSearch
  review?: boolean
  onChange: (search: ComplaintSearch, replace: boolean) => void
}) {
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const detailPopupRef = useRef<HTMLDivElement>(null)
  const client = useQueryClient()
  const query = useQuery(complaintListOptions(actorId, search, review))
  async function retry() {
    const result = await query.refetch()
    if (result.isError) toast.error('საჩივრები ვერ ჩაიტვირთა. სცადეთ ხელახლა.')
    else toast.success('სია განახლებულია.')
  }
  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <div className="flex flex-col gap-control-gap sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <h1 className="text-page-title">
          {review ? 'საჩივრების მართვა' : 'საჩივრები'}
        </h1>
        {!review ? (
          <Button
            depth="raised"
            className="w-full sm:w-auto"
            onClick={() => setCreating(true)}
          >
            <IconPlus data-icon="inline-start" aria-hidden="true" />
            ახალი საჩივარი
          </Button>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-group-gap">
        <Search search={search} onChange={onChange} />
        <div className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card">
          {query.isPending ? (
            <ComplaintsLoading />
          ) : query.isError ? (
            <div className="flex flex-col gap-group-gap p-3.5 md:p-5">
              <Alert variant="destructive">
                <AlertDescription>
                  საჩივრები ვერ ჩაიტვირთა. გადაამოწმეთ წვდომა და სცადეთ ხელახლა.
                </AlertDescription>
              </Alert>
              <Button
                variant="outline"
                depth="raised"
                className="w-full self-start sm:w-auto"
                disabled={query.isFetching}
                aria-busy={query.isFetching}
                onClick={() => void retry()}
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
                <ComplaintTable
                  items={query.data.items}
                  review={review}
                  search={search}
                />
              ) : (
                <div className="p-3.5 md:p-5">
                  <div
                    role="status"
                    className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-muted/20 px-4 py-10 text-center"
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl border border-border/70 bg-card text-muted-foreground shadow-xs">
                      <IconMessageReport
                        className="size-5"
                        aria-hidden="true"
                      />
                    </span>
                    <p className="text-caption max-w-sm">
                      {search.q || (search.status && search.status !== 'all')
                        ? 'შესაბამისი საჩივრები ვერ მოიძებნა.'
                        : 'საჩივრები ჯერ არ არის.'}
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
              <div className="flex flex-col gap-3 border-t px-3.5 py-3 md:px-5 md:py-4">
                <ComplaintUnreadLegend
                  present={
                    new Set(
                      query.data.items.flatMap((item) =>
                        item.unread ? [item.unread] : [],
                      ),
                    )
                  }
                />
                <DataPagination
                  page={search.page ?? 1}
                  total={query.data.total}
                  pageSize={query.data.pageSize}
                  renderLink={(page) => (
                    <Link
                      to={review ? '/manage/complaints' : '/complaints'}
                      search={{ ...search, page }}
                    />
                  )}
                />
              </div>
            </>
          )}
        </div>
      </div>
      <Sheet
        open={creating}
        onOpenChange={(open) => {
          if (!saving) setCreating(open)
        }}
      >
        <SheetContent
          className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
          aria-describedby={undefined}
        >
          <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-12 md:px-6">
            <SheetTitle className="text-section-title flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <IconPlus className="size-icon-md" aria-hidden="true" />
              </span>
              ახალი საჩივარი
            </SheetTitle>
          </SheetHeader>
          <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-5 md:p-6">
            {creating ? (
              <ComplaintCreateForm
                onPendingChange={setSaving}
                onSaved={() => {
                  // Return to the refreshed list; the new complaint is not opened automatically.
                  setCreating(false)
                  void client.invalidateQueries({
                    queryKey: complaintKeys.all(actorId),
                  })
                }}
              />
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
      <Sheet
        open={!!search.complaintId}
        onOpenChange={(open) => {
          if (!open)
            onChange(
              { ...search, complaintId: undefined, activityPage: undefined },
              false,
            )
        }}
      >
        <SheetContent
          ref={detailPopupRef}
          initialFocus={detailPopupRef}
          className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
          aria-describedby={undefined}
        >
          <SheetHeader className="shrink-0 border-b border-border/60 px-5 py-4 pr-12 md:px-6">
            <SheetTitle className="text-section-title flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <IconMessageReport
                  className="size-icon-md"
                  aria-hidden="true"
                />
              </span>
              {review ? 'საჩივრის განხილვა' : 'საჩივრის დეტალები'}
            </SheetTitle>
          </SheetHeader>
          <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-5 md:p-6">
            {search.complaintId ? (
              <ComplaintDetailView
                actorId={actorId}
                id={search.complaintId}
                search={search}
                review={review}
              />
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  )
}
