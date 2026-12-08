import { Link } from '@tanstack/react-router'
import {
  IconChevronDown,
  IconChevronUp,
  IconFlag,
  IconUserCheck,
} from '@tabler/icons-react'
import { cn } from 'cn'
import { buttonVariants } from '#/components/ui/button'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import type { ComplaintDetail } from '../complaints.queries'
import {
  complaintDate,
  complaintDay,
  complaintInitials,
  complaintTime,
  complaintUnreadDotClasses,
} from '../complaints.presentation'
import type { ComplaintSearch } from '../complaints.schemas'
import { useFreshComplaintActivity } from '../hooks/use-fresh-complaint-activity'

type Entry = ComplaintDetail['activity']['items'][number]

/**
 * Chat-style complaint conversation, oldest first so the newest message sits next to
 * the composer. Own messages align right; others show their avatar and name. Remount it
 * per complaint and history page (via key) so the ახალი badges follow useFreshComplaintActivity.
 */
export function ComplaintThread({
  activity,
  search,
  review,
}: {
  activity: ComplaintDetail['activity']
  search: ComplaintSearch
  review: boolean
}) {
  const fresh = useFreshComplaintActivity(activity.items)
  const page = search.activityPage ?? 1
  const route = review ? '/manage/complaints' : '/complaints'
  // The server pages newest first; a chat reads oldest to newest.
  const entries = [...activity.items].reverse()
  const pageLink = buttonVariants({
    variant: 'ghost',
    size: 'sm',
    className: 'self-center text-muted-foreground',
  })
  return (
    <div className="flex flex-col gap-3">
      {page * activity.pageSize < activity.total ? (
        <Link
          to={route}
          search={{ ...search, activityPage: page + 1 }}
          className={pageLink}
        >
          <IconChevronUp data-icon="inline-start" aria-hidden="true" />
          ძველი კომენტარები
        </Link>
      ) : null}
      <ol aria-label="კომენტარების ისტორია" className="flex flex-col gap-3">
        {entries.map((entry, index) => {
          const previous = entries.at(index - 1)
          const newDay =
            index === 0 ||
            !previous ||
            complaintDay(previous.createdAt) !== complaintDay(entry.createdAt)
          // Consecutive messages by the same person on the same day share one name/avatar.
          const continues =
            !newDay &&
            previous.action !== 'created' &&
            previous.own === entry.own &&
            previous.actorName === entry.actorName
          return (
            <li key={entry.id} className="flex flex-col gap-3">
              {newDay ? (
                <p className="text-caption flex items-center gap-3 before:h-px before:flex-1 before:bg-border/70 after:h-px after:flex-1 after:bg-border/70">
                  {complaintDay(entry.createdAt)}
                </p>
              ) : null}
              {entry.action === 'created' ? (
                <ThreadEvent entry={entry} fresh={fresh.has(entry.id)} />
              ) : (
                <ThreadMessage
                  entry={entry}
                  fresh={fresh.has(entry.id)}
                  continues={continues}
                />
              )}
            </li>
          )
        })}
      </ol>
      {page > 1 ? (
        <Link
          to={route}
          search={{ ...search, activityPage: page - 1 }}
          className={pageLink}
        >
          <IconChevronDown data-icon="inline-start" aria-hidden="true" />
          უფრო ახალი კომენტარები
        </Link>
      ) : null}
    </div>
  )
}

/**
 * Corner dot for a fresh entry, in the same sky blue as the list's ახალი კომენტარი dot.
 * The hidden text gives it a Georgian accessible meaning; there is no visible badge.
 */
function FreshDot() {
  return (
    <>
      <span
        aria-hidden="true"
        data-slot="complaint-entry-fresh-dot"
        className={cn(
          'absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-card animate-in fade-in-0 motion-reduce:animate-none',
          complaintUnreadDotClasses.activity,
        )}
      />
      <span className="sr-only">ახალი</span>
    </>
  )
}

function EntryTime({ value }: { value: string }) {
  return (
    <time
      dateTime={value}
      title={complaintDate(value)}
      className="text-caption tabular-nums"
    >
      {complaintTime(value)}
    </time>
  )
}

/** Registration is a workflow milestone, not a message, so it is centred. */
function ThreadEvent({ entry, fresh }: { entry: Entry; fresh: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <span className="relative inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
        {fresh ? <FreshDot /> : null}
        <IconFlag className="size-3.5 shrink-0" aria-hidden="true" />
        საჩივარი რეგისტრირებულია
        <span aria-hidden="true">·</span>
        <EntryTime value={entry.createdAt} />
      </span>
    </div>
  )
}

function ThreadMessage({
  entry,
  fresh,
  continues,
}: {
  entry: Entry
  fresh: boolean
  continues: boolean
}) {
  return (
    <div
      className={cn(
        'flex items-end gap-2',
        entry.own ? 'justify-end' : 'justify-start',
      )}
    >
      {entry.own ? null : continues ? (
        <span aria-hidden="true" className="size-7 shrink-0" />
      ) : (
        <Avatar aria-hidden="true" className="size-7 shrink-0">
          <AvatarFallback className="text-[11px]">
            {complaintInitials(entry.actorName)}
          </AvatarFallback>
        </Avatar>
      )}
      <div
        className={cn(
          'flex max-w-[85%] min-w-0 flex-col gap-1',
          entry.own ? 'items-end' : 'items-start',
        )}
      >
        {entry.own ? (
          <span className="sr-only">თქვენ:</span>
        ) : continues ? (
          <span className="sr-only">{entry.actorName}:</span>
        ) : (
          <span className="text-caption px-1 font-medium text-foreground/80">
            {entry.actorName}
          </span>
        )}
        <div
          className={cn(
            'relative flex min-w-0 flex-col gap-1.5 rounded-2xl px-3.5 py-2.5',
            entry.own
              ? 'rounded-br-md bg-primary/15 ring-1 ring-primary/20'
              : 'rounded-bl-md bg-muted',
          )}
        >
          {fresh ? <FreshDot /> : null}
          {entry.action === 'assigned' ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <IconUserCheck className="size-3.5 shrink-0" aria-hidden="true" />
              პასუხისმგებლის მინიჭება
            </span>
          ) : null}
          <p className="text-body leading-relaxed whitespace-pre-wrap break-words">
            {entry.body}
          </p>
        </div>
        <div className="flex items-center gap-1.5 px-1">
          <EntryTime value={entry.createdAt} />
        </div>
      </div>
    </div>
  )
}
