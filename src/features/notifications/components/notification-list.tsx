import {
  IconBellRinging,
  IconBellCheck,
  IconCheck,
  IconClock,
  IconDots,
  IconMail,
  IconTrash,
  IconUser,
} from '@tabler/icons-react'
import { cn } from 'cn'
import { Link } from '@tanstack/react-router'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import type { NotificationItem } from '../notifications.types'
import { useIsMobile } from '#/hooks/use-mobile'
import { useRowTapGuard } from '#/hooks/use-row-tap-guard'
import { formatGeorgianDateTime } from '#/lib/date-format'

export function NotificationList({
  items,
  pendingIds,
  deletingIds,
  onMarkSeen,
  onMarkUnseen,
  onDelete,
  onOpen,
  variant = 'popover',
}: {
  items: Array<NotificationItem>
  pendingIds: Array<string>
  deletingIds?: Array<string>
  onMarkSeen: (ids: Array<string>) => void
  onMarkUnseen: (ids: Array<string>) => void
  onDelete?: (item: NotificationItem) => void
  /** Called when the reader follows a notification's link, before navigation. */
  onOpen?: (item: NotificationItem) => void
  variant?: 'popover' | 'page'
}) {
  const isMobile = useIsMobile()
  const tapGuard = useRowTapGuard()

  return (
    <ul
      aria-label="შეტყობინებების სია"
      className={cn(
        'flex flex-col',
        variant === 'page' ? 'divide-y divide-border/70' : 'gap-1 p-2',
      )}
    >
      {items.map((item) => {
        const unseen = item.seenAt === null
        const pending = pendingIds.includes(item.id)
        const deleting = deletingIds?.includes(item.id) ?? false
        const rowBusy = pendingIds.length > 0 || (deletingIds?.length ?? 0) > 0
        const readActionLabel = unseen
          ? 'ნანახად მონიშვნა'
          : 'წაუკითხავად მონიშვნა'
        const ReadActionIcon = unseen ? IconCheck : IconMail
        const toggleRead = () => (unseen ? onMarkSeen : onMarkUnseen)([item.id])
        const linkTarget = item.link
        const timestamp = (
          <time
            dateTime={item.createdAt}
            className={cn(
              'text-caption flex items-center gap-1.5 tabular-nums',
              variant === 'popover' && 'mt-0.5',
            )}
          >
            <IconClock className="size-icon-xs shrink-0" aria-hidden="true" />
            {formatGeorgianDateTime(item.createdAt, 'Asia/Tbilisi')}
          </time>
        )
        return (
          <li
            key={item.id}
            className={cn(
              'group relative gap-3 transition-colors motion-reduce:transition-none',
              variant === 'page'
                ? 'grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-start px-4 py-3.5 hover:bg-accent/55 focus-within:bg-accent/55 sm:gap-x-3.5 sm:px-5 sm:py-4'
                : 'flex items-start rounded-xl px-3 py-2.5 hover:bg-accent/70 focus-within:bg-accent/70',
              linkTarget && 'cursor-pointer',
              unseen && (variant === 'page' ? 'bg-muted/20' : 'bg-muted/35'),
            )}
          >
            <div
              aria-hidden="true"
              data-slot="notification-item-icon"
              className={cn(
                'relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-muted/60 text-muted-foreground',
                unseen &&
                  'border-border bg-background text-foreground shadow-xs',
              )}
            >
              {unseen ? (
                <IconBellRinging className="size-icon-md" />
              ) : (
                <IconBellCheck className="size-icon-md" />
              )}
              {unseen ? (
                <span
                  data-slot="notification-item-unread-dot"
                  className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-destructive ring-2 ring-card"
                />
              ) : null}
            </div>
            {variant === 'page' ? (
              <div className="flex min-w-0 items-center self-center sm:hidden">
                {timestamp}
              </div>
            ) : null}
            <div
              className={cn(
                'flex min-w-0 flex-1 flex-col gap-1',
                variant === 'page' &&
                  'col-span-3 row-start-2 gap-1.5 sm:col-span-1 sm:col-start-2 sm:row-start-1',
              )}
            >
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p
                  className={cn(
                    'text-sm leading-5 font-medium wrap-anywhere',
                    variant === 'page' && 'leading-6 font-semibold',
                    unseen || variant === 'page'
                      ? 'text-foreground'
                      : 'text-muted-foreground',
                  )}
                >
                  {linkTarget ? (
                    // The stretched link makes the whole card one target while the action buttons stay above it.
                    // The tap guard sits on the link, not the item, so those buttons are never affected.
                    <Link
                      {...linkTarget}
                      {...tapGuard.linkRowProps}
                      onClick={() => onOpen?.(item)}
                      className="rounded-sm underline-offset-4 after:absolute after:inset-0 after:rounded-[inherit] group-hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {item.title}
                    </Link>
                  ) : (
                    item.title
                  )}
                  {unseen ? <span className="sr-only">, ახალი</span> : null}
                </p>
                {variant === 'page' ? (
                  <span className="hidden shrink-0 sm:inline-flex">
                    {timestamp}
                  </span>
                ) : null}
              </div>
              {item.subjectName ? (
                <p
                  data-slot="notification-item-subject"
                  className="flex min-w-0 items-center gap-1.5 text-xs leading-5 font-medium text-foreground"
                >
                  <IconUser
                    className="size-icon-xs shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="sr-only">თანამშრომელი: </span>
                  <span className="truncate">{item.subjectName}</span>
                </p>
              ) : null}
              <p
                className={cn(
                  'whitespace-pre-line wrap-anywhere text-muted-foreground',
                  variant === 'page'
                    ? 'text-xs leading-5 md:text-sm md:leading-6'
                    : 'text-xs leading-5',
                )}
              >
                {item.body}
              </p>
              {variant === 'popover' ? timestamp : null}
              {!unseen ? <span className="sr-only">ნანახია</span> : null}
            </div>
            {variant === 'page' && isMobile ? (
              <div className="relative z-10 col-start-3 row-start-1">
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-control-md rounded-lg text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                        disabled={rowBusy}
                        aria-busy={pending || deleting}
                        aria-label={`შეტყობინების მოქმედებები: ${item.title}`}
                      >
                        {pending || deleting ? (
                          <Spinner aria-hidden="true" />
                        ) : (
                          <IconDots aria-hidden="true" />
                        )}
                      </Button>
                    }
                  />
                  <DropdownMenuContent
                    align="end"
                    className="w-60 rounded-xl shadow-popover"
                  >
                    <DropdownMenuGroup>
                      <DropdownMenuItem
                        disabled={rowBusy}
                        onClick={toggleRead}
                        className="min-h-control-md"
                      >
                        <ReadActionIcon aria-hidden="true" />
                        {readActionLabel}
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                    {onDelete ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={rowBusy}
                            onClick={() => onDelete(item)}
                            className="min-h-control-md"
                          >
                            <IconTrash aria-hidden="true" />
                            წაშლა
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : (
              <div
                className={cn(
                  'relative z-10 flex shrink-0 items-center justify-center',
                  variant === 'page'
                    ? 'col-start-3 row-start-1 self-start'
                    : 'self-center',
                  onDelete && 'gap-1',
                )}
              >
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={cn(
                    'rounded-lg text-muted-foreground hover:bg-muted/80 hover:text-foreground',
                    variant === 'page' ? 'size-control-md' : 'size-control-sm',
                  )}
                  disabled={rowBusy}
                  aria-busy={pending}
                  aria-label={`${readActionLabel}: ${item.title}`}
                  title={readActionLabel}
                  onClick={toggleRead}
                >
                  {pending ? (
                    <Spinner aria-hidden="true" />
                  ) : (
                    <ReadActionIcon aria-hidden="true" />
                  )}
                </Button>
                {onDelete ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className={cn(
                      'rounded-lg text-muted-foreground hover:bg-destructive/12 hover:text-destructive',
                      variant === 'page'
                        ? 'size-control-md'
                        : 'size-control-sm',
                    )}
                    disabled={rowBusy}
                    aria-busy={deleting}
                    aria-label={`წაშლა: ${item.title}`}
                    title="წაშლა"
                    onClick={() => onDelete(item)}
                  >
                    {deleting ? (
                      <Spinner aria-hidden="true" />
                    ) : (
                      <IconTrash aria-hidden="true" />
                    )}
                  </Button>
                ) : null}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function NotificationsLoading({
  variant = 'popover',
}: {
  variant?: 'popover' | 'page'
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={cn(
        'flex flex-col',
        variant === 'page' ? 'divide-y px-4 sm:px-6' : 'gap-2 px-5 py-4',
      )}
    >
      <span className="sr-only">შეტყობინებები იტვირთება</span>
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          aria-hidden="true"
          className={cn(
            'gap-3',
            variant === 'page'
              ? 'grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center py-4'
              : 'flex rounded-xl py-3',
          )}
        >
          <Skeleton className="size-9 shrink-0 rounded-xl motion-reduce:animate-none" />
          {variant === 'page' ? (
            <>
              <Skeleton className="h-3 w-full max-w-40 motion-reduce:animate-none" />
              <div className="flex gap-1">
                <Skeleton className="size-control-md rounded-lg motion-reduce:animate-none" />
                <Skeleton className="hidden size-control-md rounded-lg motion-reduce:animate-none md:block" />
              </div>
            </>
          ) : null}
          <div
            className={cn(
              'flex min-w-0 flex-1 flex-col gap-2.5',
              variant === 'page' && 'col-span-3',
            )}
          >
            <Skeleton className="h-4 w-2/3 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-full motion-reduce:animate-none" />
            {variant === 'popover' ? (
              <Skeleton className="h-3 w-1/3 motion-reduce:animate-none" />
            ) : null}
          </div>
        </div>
      ))}
    </div>
  )
}

export function NotificationsEmpty() {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-3 px-6 py-12 text-center"
    >
      <div
        className="flex size-12 items-center justify-center rounded-xl bg-muted/80 text-muted-foreground ring-1 ring-inset ring-border/70"
        aria-hidden="true"
      >
        <IconBellCheck className="size-icon-xl" />
      </div>
      <p className="text-card-title">შეტყობინებები ჯერ არ გაქვთ</p>
    </div>
  )
}
