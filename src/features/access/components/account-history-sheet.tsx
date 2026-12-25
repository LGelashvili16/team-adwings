import { useRef } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { IconHistory } from '@tabler/icons-react'
import { cn } from 'cn'
import { LoadErrorAlert } from '#/components/common/load-error-alert'
import { Button } from '#/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { formatGeorgianDateTime } from '#/lib/date-format'
import { describeAccountEvent } from '../account-history.presentation'
import { accountHistoryQueryOptions } from '../admin-access.queries'
import type { AccountHistoryEntry, AdminAccount } from '../admin-access.types'

/**
 * Who changed one account, what changed and when, newest first. Read-only.
 * Keep it mounted while closed: a sheet that mounts already open skips its opening transition.
 */
export function AccountHistorySheet({
  open,
  account,
  actorId,
  returnFocus = null,
  onClose,
}: {
  open: boolean
  /** Stays set while closing, so the content remains until the transition ends. */
  account: Pick<AdminAccount, 'userId' | 'name'> | null
  actorId: string
  /** Receives focus after closing; the menu item that opened the sheet is gone by then. */
  returnFocus?: HTMLElement | null
  onClose: () => void
}) {
  const popup = useRef<HTMLDivElement>(null)
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <SheetContent
        ref={popup}
        initialFocus={popup}
        finalFocus={() => (returnFocus?.isConnected ? returnFocus : true)}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        <SheetHeader className="shrink-0 flex-row items-center gap-3 border-b border-border/60 px-5 py-4 pr-12 md:px-6">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
          >
            <IconHistory className="size-icon-lg" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <SheetTitle className="text-section-title">
              ცვლილებების ისტორია
            </SheetTitle>
            <SheetDescription className="wrap-anywhere">
              {account?.name}
            </SheetDescription>
          </div>
        </SheetHeader>
        <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto p-5 md:p-6">
          {account ? (
            <AccountHistory userId={account.userId} actorId={actorId} />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function AccountHistory({
  userId,
  actorId,
}: {
  userId: string
  actorId: string
}) {
  const query = useInfiniteQuery(accountHistoryQueryOptions(actorId, userId))
  if (query.isPending) return <AccountHistorySkeleton />
  if (!query.data)
    return (
      <LoadErrorAlert
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
      >
        ცვლილებების ისტორია ვერ ჩაიტვირთა.
      </LoadErrorAlert>
    )
  const entries = query.data.pages.flatMap((page) => page.items)
  if (!entries.length)
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        ამ ანგარიშზე ცვლილებები ჯერ არ არის.
      </p>
    )
  return (
    <div className="flex flex-col gap-5">
      <ol className="flex flex-col">
        {entries.map((entry, index) => (
          <HistoryItem
            key={entry.id}
            entry={entry}
            userId={userId}
            last={index === entries.length - 1}
          />
        ))}
      </ol>
      {query.isFetchNextPageError ? (
        <LoadErrorAlert
          onRetry={() => query.fetchNextPage()}
          retrying={query.isFetchingNextPage}
        >
          ძველი ცვლილებები ვერ ჩაიტვირთა.
        </LoadErrorAlert>
      ) : query.hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          depth="raised"
          className="self-center"
          disabled={query.isFetchingNextPage}
          aria-busy={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? (
            <Spinner data-icon="inline-start" aria-hidden="true" />
          ) : (
            <IconHistory data-icon="inline-start" aria-hidden="true" />
          )}
          ძველი ცვლილებების ჩვენება
        </Button>
      ) : null}
    </div>
  )
}

function HistoryItem({
  entry,
  userId,
  last,
}: {
  entry: AccountHistoryEntry
  userId: string
  last: boolean
}) {
  const event = describeAccountEvent(entry)
  const actor =
    entry.actorId === userId
      ? 'თავად მომხმარებელი'
      : (entry.actorName ?? 'სისტემა')
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {/* The rail joins each change to the one before it; the oldest shown has none below. */}
      {last ? null : (
        <span
          aria-hidden="true"
          className="absolute top-9 bottom-1 left-4 w-px -translate-x-1/2 bg-border"
        />
      )}
      <span
        aria-hidden="true"
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-full',
          event.removesAccess
            ? 'bg-destructive/10 text-destructive'
            : 'bg-muted text-muted-foreground',
        )}
      >
        <event.icon className="size-icon-sm" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1">
        <span className="font-medium">{event.label}</span>
        <span className="text-caption">
          <time dateTime={entry.createdAt} className="tabular-nums">
            {formatGeorgianDateTime(entry.createdAt, 'Asia/Tbilisi')}
          </time>
          {' · '}
          {actor}
        </span>
        {event.detail ? (
          <p className="mt-1 text-sm wrap-anywhere text-muted-foreground">
            {event.detail}
          </p>
        ) : null}
      </div>
    </li>
  )
}

function AccountHistorySkeleton() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">ცვლილებების ისტორია იტვირთება</span>
      <div aria-hidden="true" className="flex flex-col gap-5">
        {[1, 2, 3, 4].map((row) => (
          <div key={row} className="flex gap-3">
            <Skeleton className="size-8 shrink-0 rounded-full motion-reduce:animate-none" />
            <div className="flex flex-1 flex-col gap-2 pt-1">
              <Skeleton className="h-4 w-1/2 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-2/3 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-full motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
