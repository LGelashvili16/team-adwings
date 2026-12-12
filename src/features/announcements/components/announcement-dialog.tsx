import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  IconCalendar,
  IconCheck,
  IconInfoCircle,
  IconPencil,
  IconSpeakerphone,
} from '@tabler/icons-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { markAnnouncement } from '../announcements.functions'
import { announcementKeys } from '../announcements.queries'
import { formatAnnouncementDate } from '../announcements.format'
import { notificationKeys } from '#/features/notifications/notifications.queries'
import type {
  AnnouncementDetail,
  AnnouncementListItem,
} from '../announcements.types'

const DEFAULT_LOCK_DURATION_MS = 4000
const RING_RADIUS = 11
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

function AnnouncementCountdown({
  remainingMs,
  totalMs,
}: {
  remainingMs: number
  totalMs: number
}) {
  const ratio = Math.max(0, Math.min(1, remainingMs / totalMs))
  const seconds = Math.max(1, Math.ceil(remainingMs / 1000))
  const dashOffset = RING_CIRCUMFERENCE * (1 - ratio)

  return (
    <div
      className="flex items-center gap-2.5 text-xs font-medium text-muted-foreground"
      aria-live="off"
    >
      <div className="relative flex size-7 shrink-0 items-center justify-center">
        <svg
          className="-rotate-90 size-7"
          viewBox="0 0 28 28"
          aria-hidden="true"
        >
          <circle
            cx="14"
            cy="14"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            className="text-muted-foreground/20"
          />
          <circle
            cx="14"
            cy="14"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            className="text-primary transition-[stroke-dashoffset] duration-100 ease-linear motion-reduce:transition-none"
          />
        </svg>
        <span className="absolute text-xs font-semibold tabular-nums text-foreground">
          {seconds}
        </span>
      </div>
      <span className="tabular-nums">მოიცადეთ {seconds} წმ</span>
    </div>
  )
}

/** What a caller already knows, shown in the header while the full announcement loads. */
export type AnnouncementPreview = Pick<
  AnnouncementListItem,
  'title' | 'publishedAt'
> &
  Partial<Pick<AnnouncementListItem, 'editedAt'>>

export function AnnouncementDialog({
  value,
  preview,
  loading = false,
  error = false,
  actorId,
  automatic = false,
  onClose,
  progress,
  lockDurationMs = DEFAULT_LOCK_DURATION_MS,
}: {
  value?: AnnouncementDetail | null
  preview?: AnnouncementPreview
  loading?: boolean
  error?: boolean
  actorId: string
  automatic?: boolean
  onClose: () => void
  progress?: { current: number; total: number }
  lockDurationMs?: number
}) {
  const client = useQueryClient()
  const popupRef = useRef<HTMLDivElement>(null)
  // Closing a delivered modal is saved: it defers an unread one, and ends a manager reminder.
  const deferOnClose = Boolean(
    value &&
    (automatic ||
      (value.showOnLogin &&
        value.isRecipient &&
        (!value.readAt || value.remindedAt))),
  )
  // Only unread modals return at the next sign-in; a reminded, already read one does not.
  const returnsNextSignIn = deferOnClose && !value?.readAt
  const shouldLock = Boolean(
    value && lockDurationMs > 0 && (automatic || !value.readAt),
  )
  const [remainingMs, setRemainingMs] = useState(
    shouldLock ? lockDurationMs : 0,
  )

  useEffect(() => {
    if (!shouldLock) {
      setRemainingMs(0)
      return
    }
    const deadline = Date.now() + lockDurationMs
    setRemainingMs(lockDurationMs)
    const timer = window.setInterval(() => {
      const next = Math.max(0, deadline - Date.now())
      setRemainingMs(next)
      if (next === 0) window.clearInterval(timer)
    }, 50)
    return () => window.clearInterval(timer)
  }, [shouldLock, lockDurationMs, value?.id])

  const locked = shouldLock && remainingMs > 0
  const progressRatio =
    shouldLock && lockDurationMs > 0
      ? Math.max(0, Math.min(1, remainingMs / lockDurationMs))
      : 0

  const mutation = useMutation({
    mutationFn: async (action: 'dismiss' | 'read') => {
      if (!value) return
      const result = await markAnnouncement({ data: { id: value.id, action } })
      if (!result.ok) throw new Error(result.message)
    },
    onSuccess: async (_, action) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: announcementKeys.all(actorId) }),
        client.invalidateQueries({ queryKey: notificationKeys.own(actorId) }),
      ])
      toast.success(
        action === 'read'
          ? 'განცხადება მონიშნულია წაკითხულად.'
          : 'განცხადება დახურულია.',
      )
      onClose()
    },
    onError: () => toast.error('მონიშვნა ვერ მოხერხდა. სცადეთ ხელახლა.'),
    retry: false,
  })
  function close() {
    if (locked || mutation.isPending) return
    if (deferOnClose) mutation.mutate('dismiss')
    else onClose()
  }
  const title = value?.title ?? preview?.title ?? 'განცხადება'
  const publishedAt = value?.publishedAt ?? preview?.publishedAt
  const editedAt = value?.editedAt ?? preview?.editedAt
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent
        ref={popupRef}
        initialFocus={popupRef}
        showCloseButton={false}
        className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 shadow-popover sm:max-w-lg"
      >
        {shouldLock ? (
          <div
            className="h-1 w-full shrink-0 overflow-hidden bg-muted/60"
            aria-hidden="true"
          >
            <div
              className="h-full w-full origin-left bg-primary transition-transform duration-100 ease-linear motion-reduce:transition-none"
              style={{ transform: `scaleX(${progressRatio})` }}
            />
          </div>
        ) : null}

        <DialogHeader className="shrink-0 border-b border-border/60 px-5 pt-5 pb-4 text-left md:px-6">
          <div className="flex items-start justify-between gap-group-gap">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <IconSpeakerphone className="size-icon-lg" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-1">
                <DialogTitle className="text-section-title leading-snug wrap-anywhere">
                  {title}
                </DialogTitle>
                {publishedAt ? (
                  <DialogDescription className="text-caption flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <IconCalendar
                        className="size-icon-sm shrink-0"
                        aria-hidden="true"
                      />
                      {formatAnnouncementDate(publishedAt)}
                    </span>
                    {editedAt ? (
                      // Readers learn the text may differ from what they read before.
                      <span className="inline-flex items-center gap-1.5">
                        <IconPencil
                          className="size-icon-sm shrink-0"
                          aria-hidden="true"
                        />
                        რედაქტირებულია {formatAnnouncementDate(editedAt)}
                      </span>
                    ) : null}
                  </DialogDescription>
                ) : loading ? (
                  <Skeleton className="h-4 w-36" aria-hidden="true" />
                ) : null}
              </div>
            </div>
            {progress ? (
              <Badge
                role="status"
                variant="secondary"
                className="shrink-0 tabular-nums"
              >
                განცხადება {progress.current} / {progress.total}
              </Badge>
            ) : null}
          </div>
        </DialogHeader>

        <div className="app-scrollbar flex min-h-0 flex-1 flex-col gap-group-gap overflow-y-auto px-5 py-5 md:px-6 md:py-6">
          {value ? (
            <p className="text-body min-h-14 leading-7 whitespace-pre-wrap wrap-anywhere text-foreground/90">
              {value.body}
            </p>
          ) : loading ? (
            <div
              role="status"
              aria-label="განცხადება იტვირთება"
              aria-busy="true"
              className="flex min-h-16 flex-col gap-2.5 py-1"
            >
              <Skeleton className="h-4 w-full" aria-hidden="true" />
              <Skeleton className="h-4 w-11/12" aria-hidden="true" />
              <Skeleton className="h-4 w-2/3" aria-hidden="true" />
            </div>
          ) : error ? (
            <Alert variant="destructive">
              <AlertDescription>
                განცხადება ვერ ჩაიტვირთა. გადაამოწმეთ თქვენი წვდომა და სცადეთ
                ხელახლა.
              </AlertDescription>
            </Alert>
          ) : null}

          {returnsNextSignIn ? (
            <p className="text-caption flex items-center gap-2 rounded-xl bg-muted/35 px-3.5 py-2.5 leading-5">
              <IconInfoCircle
                className="size-icon-md shrink-0"
                aria-hidden="true"
              />
              დახურული განცხადება შემდეგი შესვლისას კვლავ გამოჩნდება.
            </p>
          ) : null}
        </div>

        <DialogFooter className="mx-0 mb-0 shrink-0 flex-col gap-group-gap border-t border-border/60 bg-muted/15 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between md:px-6 md:py-4">
          <div className="flex items-center">
            {locked ? (
              <AnnouncementCountdown
                remainingMs={remainingMs}
                totalMs={lockDurationMs}
              />
            ) : null}
          </div>
          <div className="flex flex-col-reverse gap-control-gap sm:flex-row sm:items-center">
            <Button
              depth="raised"
              variant="outline"
              onClick={close}
              disabled={locked || mutation.isPending}
              aria-busy={mutation.isPending && mutation.variables === 'dismiss'}
            >
              {mutation.isPending && mutation.variables === 'dismiss' ? (
                <Spinner data-icon="inline-start" aria-hidden="true" />
              ) : null}
              დახურვა
            </Button>
            {value && !value.readAt ? (
              <Button
                depth="raised"
                className="min-w-28"
                onClick={() => mutation.mutate('read')}
                disabled={locked || mutation.isPending}
                aria-busy={mutation.isPending && mutation.variables === 'read'}
              >
                {mutation.isPending && mutation.variables === 'read' ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <IconCheck data-icon="inline-start" aria-hidden="true" />
                )}
                წავიკითხე
              </Button>
            ) : null}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
