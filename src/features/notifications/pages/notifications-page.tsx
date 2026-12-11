import { useRef } from 'react'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  IconBell,
  IconBellRinging,
  IconChecks,
  IconTrash,
} from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { Spinner } from '#/components/ui/spinner'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { ConfirmModalContent } from '#/components/common/confirm-modal-content'
import { DataPagination } from '#/components/common/data-pagination'
import { InfoPopover } from '#/components/common/info-popover'
import { useModal } from '#/hooks/use-modal'
import { notificationRetentionDays } from '../notification-retention'
import { notificationsQueryOptions } from '../notifications.queries'
import type { NotificationItem } from '../notifications.types'
import {
  useDeleteAllNotifications,
  useDeleteNotification,
  useMarkAllNotificationsSeen,
} from '../hooks/use-mark-notifications-seen'
import { NotificationsFeed } from '../components/notifications-feed'

const authenticatedRoute = getRouteApi('/_authenticated')
const notificationsRoute = getRouteApi('/_authenticated/notifications')
const pageSize = 20

export function NotificationsPage() {
  const { actor } = authenticatedRoute.useRouteContext()
  const { page, filter } = notificationsRoute.useSearch()
  const navigate = useNavigate({ from: '/notifications' })
  const offset = (page - 1) * pageSize
  const unreadOnly = filter === 'unread'
  const query = useQuery(
    notificationsQueryOptions(actor.id, pageSize, offset, {
      scope: 'all',
      unreadOnly,
    }),
  )
  const markAllSeen = useMarkAllNotificationsSeen(actor.id)
  const deleteNotification = useDeleteNotification(actor.id)
  const deleteAllNotifications = useDeleteAllNotifications(actor.id)
  const { openModal } = useModal()
  const submittingDelete = useRef(false)
  const unseenCount = query.isError ? 0 : (query.data?.unseenCount ?? 0)
  const totalCount = query.isError ? 0 : (query.data?.totalCount ?? 0)
  const anyDeletePending =
    deleteAllNotifications.isPending || deleteNotification.pendingIds.length > 0

  const handleDeleteRequest = (item: NotificationItem) => {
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
            <p className="text-caption mt-1 wrap-anywhere">{item.body}</p>
          </div>
        }
        onConfirm={async () => {
          const currentCount = query.data?.items.length ?? 0
          await deleteNotification.mutateAsync(item.id)
          if (page > 1 && currentCount <= 1) {
            void navigate({ search: { page: page - 1, filter } })
          }
          return true
        }}
      />,
      {
        title: 'შეტყობინების წაშლა',
        description:
          'შეტყობინება წაიშლება მხოლოდ თქვენი სიიდან და აღარ აღდგება.',
        canClose: () => !submittingDelete.current,
      },
    )
  }

  const handleDeleteAllRequest = () => {
    openModal(
      <ConfirmModalContent
        confirmLabel="ყველას წაშლა"
        confirmVariant="destructive"
        submitting={submittingDelete}
        onConfirm={async () => {
          await deleteAllNotifications.mutateAsync()
          if (page > 1) {
            void navigate({ search: { page: 1, filter } })
          }
          return true
        }}
      />,
      {
        title: 'ყველა შეტყობინების წაშლა',
        description:
          'ყველა შეტყობინება წაიშლება მხოლოდ თქვენი სიიდან და აღარ აღდგება.',
        canClose: () => !submittingDelete.current,
      },
    )
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-section-gap">
      <header className="flex flex-col gap-group-gap sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-control-gap md:gap-3">
          <h1 className="text-page-title">შეტყობინებები</h1>
          <InfoPopover
            label="შეტყობინებების შენახვის ვადა"
            title="შეტყობინებების შენახვის ვადა"
          >
            <p>
              შეტყობინებები ინახება {notificationRetentionDays} დღე. ამის შემდეგ
              ისინი ავტომატურად იშლება, წაკითხულიც და წაუკითხავიც.
            </p>
            <p>წაშლილი შეტყობინებების აღდგენა შეუძლებელია.</p>
          </InfoPopover>
          {query.data && !query.isError ? (
            <Badge
              variant={unseenCount > 0 ? 'green' : 'secondary'}
              className="tabular-nums"
            >
              {unseenCount > 0 ? `${unseenCount} წაუკითხავი` : 'ყველა ნანახია'}
            </Badge>
          ) : null}
        </div>
        <div className="grid w-full grid-cols-1 gap-control-gap sm:w-auto sm:grid-cols-[auto_auto]">
          <Button
            variant="outline"
            depth="raised"
            className="min-w-0"
            disabled={
              unseenCount === 0 ||
              markAllSeen.isPending ||
              markAllSeen.pendingIds.length > 0 ||
              anyDeletePending ||
              query.isError
            }
            aria-busy={markAllSeen.isPending}
            onClick={() => markAllSeen.mutate([])}
          >
            {markAllSeen.isPending ? (
              <Spinner data-icon="inline-start" aria-hidden="true" />
            ) : (
              <IconChecks data-icon="inline-start" aria-hidden="true" />
            )}
            <span>ყველას ნანახად მონიშვნა</span>
          </Button>
          <Button
            variant="destructive"
            depth="raised"
            className="min-w-0"
            disabled={
              totalCount === 0 ||
              markAllSeen.isPending ||
              markAllSeen.pendingIds.length > 0 ||
              anyDeletePending ||
              query.isError
            }
            aria-busy={deleteAllNotifications.isPending}
            onClick={handleDeleteAllRequest}
          >
            {deleteAllNotifications.isPending ? (
              <Spinner data-icon="inline-start" aria-hidden="true" />
            ) : (
              <IconTrash data-icon="inline-start" aria-hidden="true" />
            )}
            ყველას წაშლა
          </Button>
        </div>
      </header>

      <Tabs
        value={filter}
        onValueChange={(next) => {
          if (next === 'all' || next === 'unread') {
            void navigate({
              search: { page: 1, filter: next },
            })
          }
        }}
      >
        <TabsList size="page" className="w-full sm:w-fit">
          <TabsTrigger value="all" className="flex-1! sm:flex-none!">
            <IconBell aria-hidden="true" />
            ყველა
          </TabsTrigger>
          <TabsTrigger value="unread" className="flex-1! sm:flex-none!">
            <IconBellRinging aria-hidden="true" />
            წაუკითხავი
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <Card className="min-w-0 gap-0 overflow-hidden rounded-2xl py-0">
        <CardContent className="p-0">
          <NotificationsFeed
            actorId={actor.id}
            limit={pageSize}
            offset={offset}
            scope="all"
            unreadOnly={unreadOnly}
            variant="page"
            deletingIds={deleteNotification.pendingIds}
            onDelete={handleDeleteRequest}
          />
        </CardContent>
        {query.data && !query.isError ? (
          <div className="border-t bg-muted/15 px-3.5 py-3 md:px-5">
            <DataPagination
              page={page}
              total={totalCount}
              pageSize={pageSize}
              renderLink={(nextPage) => (
                <Link to="/notifications" search={{ page: nextPage, filter }} />
              )}
            />
          </div>
        ) : null}
      </Card>
    </div>
  )
}
