import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { IconSpeakerphone } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { ConfirmModalContent } from '#/components/common/confirm-modal-content'
import { DataPagination } from '#/components/common/data-pagination'
import { useModal } from '#/hooks/use-modal'
import { Skeleton } from '#/components/ui/skeleton'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import {
  announcementsQuery,
  announcementDetailQuery,
} from '../announcements.queries'
import { AnnouncementReader } from '../components/announcement-reader'
import { AnnouncementFilters } from '../components/announcement-filters'
import { AnnouncementsTable } from '../components/announcements-table'
import { PublishAnnouncementSheet } from '../components/publish-announcement-sheet'
import { EditAnnouncementSheet } from '../components/edit-announcement-sheet'
import { useDeleteAnnouncement } from '../hooks/use-delete-announcement'
import { useRemindAnnouncement } from '../hooks/use-remind-announcement'
import type { AnnouncementSearch } from '../announcements.schemas'
import type { AnnouncementListItem } from '../announcements.types'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

export function AnnouncementsPage({
  actorId,
  search,
  manage = false,
  onSearch,
}: {
  actorId: string
  search: AnnouncementSearch
  manage?: boolean
  onSearch: (next: AnnouncementSearch, replace?: boolean) => void
}) {
  const client = useQueryClient()
  const query = useQuery(announcementsQuery(actorId, search))
  const prefetch = (id: string) => {
    void client.prefetchQuery({
      ...announcementDetailQuery(actorId, id),
      staleTime: 30_000,
    })
  }
  const deleteAnnouncement = useDeleteAnnouncement(actorId)
  const { openModal } = useModal()
  const submittingDelete = useRef(false)
  const requestDelete = (item: AnnouncementListItem) => {
    openModal(
      <ConfirmModalContent
        confirmLabel="წაშლა"
        confirmVariant="destructive"
        submitting={submittingDelete}
        body={
          <div className="rounded-xl border border-border/70 bg-muted/25 px-4 py-3">
            <p className="text-sm font-medium wrap-anywhere text-foreground">
              {item.title}
            </p>
            <p className="text-caption mt-1 line-clamp-3 wrap-anywhere">
              {item.body}
            </p>
          </div>
        }
        onConfirm={async () => {
          const remainingOnPage = (query.data?.items.length ?? 0) - 1
          await deleteAnnouncement.mutateAsync(item.id)
          // Step back when the last row of a later page disappears, and close a reader for the deleted item.
          if (
            (search.page > 1 && remainingOnPage < 1) ||
            search.announcementId === item.id
          )
            onSearch({
              ...search,
              page:
                search.page > 1 && remainingOnPage < 1
                  ? search.page - 1
                  : search.page,
              announcementId: undefined,
            })
          return true
        }}
      />,
      {
        title: 'განცხადების წაშლა',
        description:
          'განცხადება წაიშლება ყველა მომხმარებლისთვის, მათ შორის შეტყობინებებიდან, და აღარ აღდგება.',
        canClose: () => !submittingDelete.current,
      },
    )
  }
  // The edited item stays set while the sheet closes, so its exit transition keeps the content.
  const [editing, setEditing] = useState<AnnouncementListItem | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const requestEdit = (item: AnnouncementListItem) => {
    setEditing(item)
    setEditOpen(true)
  }
  const remindAnnouncement = useRemindAnnouncement(actorId)
  const submittingRemind = useRef(false)
  const requestRemind = (item: AnnouncementListItem) => {
    openModal(
      <ConfirmModalContent
        confirmLabel="ხელახლა ჩვენება"
        submitting={submittingRemind}
        body={
          <div className="rounded-xl border border-border/70 bg-muted/25 px-4 py-3">
            <p className="text-sm font-medium wrap-anywhere text-foreground">
              {item.title}
            </p>
          </div>
        }
        onConfirm={async () => {
          await remindAnnouncement.mutateAsync(item.id)
          return true
        }}
      />,
      {
        title: 'ხელახლა ჩვენება',
        description: item.banner
          ? 'ბანერი კვლავ გამოჩნდება ყველა მიმღებთან, მათ შორის მათთან, ვინც უკვე წაიკითხა. წაკითხვის პირველი დრო შენარჩუნდება.'
          : 'ფანჯარა კვლავ გაეხსნება ყველა მიმღებს, მათ შორის მათ, ვინც უკვე წაიკითხა, და ეკრანს დახურვამდე დაფარავს. წაკითხვის პირველი დრო შენარჩუნდება.',
        canClose: () => !submittingRemind.current,
      },
    )
  }
  const changeSort = () =>
    onSearch({
      ...search,
      sort: search.sort === 'newest' ? 'oldest' : 'newest',
      page: 1,
    })
  return (
    <div className="flex w-full min-w-0 flex-col gap-section-gap">
      <header className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-page-title">
            {manage ? 'განცხადებების მართვა' : 'განცხადებები'}
          </h1>
          {query.data ? (
            <Badge variant="secondary" className="tabular-nums">
              სულ {query.data.total}
            </Badge>
          ) : null}
        </div>
        {manage ? (
          <PublishAnnouncementSheet
            actorId={actorId}
            onPublished={() =>
              onSearch({ page: 1, q: '', status: 'all', sort: 'newest' })
            }
          />
        ) : null}
      </header>
      <div className="flex min-w-0 flex-col gap-group-gap">
        <AnnouncementFilters search={search} onChange={onSearch} />
        <div className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card">
          <div aria-busy={query.isFetching}>
            {query.isPending ? (
              <div
                role="status"
                aria-label="განცხადებები იტვირთება"
                aria-busy="true"
              >
                <div
                  aria-hidden="true"
                  className="flex flex-col gap-control-gap p-3.5 md:gap-3 md:p-5"
                >
                  {[1, 2, 3, 4].map((key) => (
                    <Skeleton key={key} className="h-12 rounded-lg" />
                  ))}
                </div>
              </div>
            ) : query.isError ? (
              <div className="p-3.5 md:p-5">
                <LoadErrorAlert
                  onRetry={() => query.refetch()}
                  retrying={query.isFetching}
                >
                  განცხადებები ვერ ჩაიტვირთა. განაახლეთ გვერდი და სცადეთ
                  ხელახლა.
                </LoadErrorAlert>
              </div>
            ) : query.data.items.length ? (
              <AnnouncementsTable
                showDelivery={manage}
                showAuthor={manage}
                showStatus={!manage}
                showContent={!manage}
                items={query.data.items}
                sort={search.sort}
                onSort={changeSort}
                onOpen={(id) => onSearch({ ...search, announcementId: id })}
                onPrefetch={prefetch}
                onDelete={manage ? requestDelete : undefined}
                deletingIds={deleteAnnouncement.pendingIds}
                onRemind={manage ? requestRemind : undefined}
                remindingIds={remindAnnouncement.pendingIds}
                onEdit={manage ? requestEdit : undefined}
              />
            ) : (
              <div className="p-3.5 md:p-5">
                <Empty className="rounded-xl border border-dashed bg-muted/20 px-4 py-10 md:py-10">
                  <EmptyHeader>
                    <EmptyMedia
                      aria-hidden="true"
                      className="flex size-11 items-center justify-center rounded-xl bg-muted/80 text-muted-foreground ring-1 ring-inset ring-border/70"
                    >
                      <IconSpeakerphone className="size-icon-lg" />
                    </EmptyMedia>
                    <EmptyTitle className="text-card-title">
                      {search.q || search.status !== 'all'
                        ? 'შედეგი ვერ მოიძებნა.'
                        : search.page > 1
                          ? 'ამ გვერდზე განცხადებები არ არის.'
                          : 'განცხადებები ჯერ არ გამოქვეყნებულა.'}
                    </EmptyTitle>
                  </EmptyHeader>
                  {search.page > 1 ? (
                    <EmptyContent>
                      <Button
                        variant="outline"
                        depth="raised"
                        onClick={() => onSearch({ ...search, page: 1 })}
                      >
                        პირველ გვერდზე დაბრუნება
                      </Button>
                    </EmptyContent>
                  ) : null}
                </Empty>
              </div>
            )}
          </div>
          {query.data ? (
            <div className="border-t px-3.5 py-3 md:px-5 md:py-4">
              <DataPagination
                page={search.page}
                total={query.data.total}
                pageSize={20}
                renderLink={(page) => (
                  <Link
                    to={manage ? '/manage/announcements' : '/announcements'}
                    search={{ ...search, page, announcementId: undefined }}
                  />
                )}
              />
            </div>
          ) : null}
        </div>
      </div>
      {search.announcementId ? (
        <AnnouncementReader
          key={search.announcementId}
          id={search.announcementId}
          preview={query.data?.items.find(
            (item) => item.id === search.announcementId,
          )}
          actorId={actorId}
          onClose={() =>
            onSearch({ ...search, announcementId: undefined }, true)
          }
        />
      ) : null}
      {manage ? (
        <EditAnnouncementSheet
          actorId={actorId}
          item={editing}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      ) : null}
    </div>
  )
}
