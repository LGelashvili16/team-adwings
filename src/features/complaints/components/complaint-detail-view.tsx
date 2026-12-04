import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  IconCalendar,
  IconHistory,
  IconMessageDots,
  IconTag,
} from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Card, CardContent, CardHeader } from '#/components/ui/card'
import { Skeleton } from '#/components/ui/skeleton'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { DataPagination } from '#/components/common/data-pagination'
import { complaintDetailOptions } from '../complaints.queries'
import {
  complaintActionLabels,
  complaintCategoryLabels,
  complaintDate,
  complaintStatusLabels,
  complaintStatusVariants,
} from '../complaints.presentation'
import { complaintStatusSchema } from '../complaints.schemas'
import type { ComplaintSearch } from '../complaints.schemas'
import {
  ComplaintReplyForm,
  ComplaintReviewForm,
} from './complaint-action-forms'

export function ComplaintsLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex flex-col gap-control-gap p-3.5 md:gap-3 md:p-5"
    >
      <span className="sr-only">საჩივრები იტვირთება</span>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton
          key={i}
          aria-hidden="true"
          className="h-12 w-full rounded-lg motion-reduce:animate-none"
        />
      ))}
    </div>
  )
}
export function ComplaintDetailView({
  actorId,
  id,
  search,
  review,
}: {
  actorId: string
  id: string
  search: ComplaintSearch
  review: boolean
}) {
  const query = useQuery(
    complaintDetailOptions(actorId, id, search.activityPage ?? 1),
  )
  if (query.isPending) return <ComplaintsLoading />
  if (query.isError)
    return (
      <Alert variant="destructive">
        <AlertDescription>
          საჩივარი ვერ ჩაიტვირთა ან წვდომა შეზღუდულია.
        </AlertDescription>
      </Alert>
    )
  const item = query.data
  const active = item.status === 'new' || item.status === 'in_review'
  const showActivity =
    item.activity.items.length > 0 ||
    item.activity.total > item.activity.pageSize ||
    (search.activityPage ?? 1) > 1
  const initials = (name: string) =>
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.slice(0, 1))
      .join('')
      .toLocaleUpperCase('ka')

  return (
    <div className="flex flex-col gap-group-gap">
      <Card
        role="region"
        aria-label="საჩივრის დეტალები"
        className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card"
      >
        <CardHeader className="gap-3 border-b border-border/60 bg-muted/20 px-4 py-4 md:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={complaintStatusVariants[item.status]}>
                {complaintStatusLabels[item.status]}
              </Badge>
              <span className="inline-flex items-center gap-1 rounded-md bg-muted/80 px-2 py-0.5 text-xs font-medium text-muted-foreground">
                <IconTag className="size-3 shrink-0" aria-hidden="true" />
                {complaintCategoryLabels[item.category]}
              </span>
              {item.visibility === 'hr_only' ? (
                <Badge variant="outline">კონფიდენციალური</Badge>
              ) : null}
            </div>
            <time
              dateTime={item.createdAt}
              className="text-caption inline-flex items-center gap-1.5 tabular-nums"
            >
              <IconCalendar
                className="size-icon-xs shrink-0"
                aria-hidden="true"
              />
              {complaintDate(item.createdAt)}
            </time>
          </div>
          <h2 className="text-lg leading-snug font-semibold tracking-tight break-words md:text-xl">
            {item.title}
          </h2>
          <div className="flex items-center gap-2">
            <Avatar aria-hidden="true" className="size-6 shrink-0">
              <AvatarFallback className="text-[10px]">
                {initials(item.requesterName)}
              </AvatarFallback>
            </Avatar>
            <span className="text-body font-medium text-foreground">
              {item.requesterName}
            </span>
          </div>
        </CardHeader>
        <CardContent className="px-4 py-4 md:px-5">
          <p className="text-body leading-relaxed whitespace-pre-wrap break-words text-foreground/95">
            {item.description}
          </p>
        </CardContent>
      </Card>

      <section
        role="region"
        aria-label="კომენტარები და განხილვა"
        className="flex flex-col gap-group-gap"
      >
        <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
          <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3 md:px-5">
            <div className="flex items-center gap-2">
              <IconMessageDots
                className="size-icon-md shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <h3 className="text-card-title">კომენტარები და განხილვა</h3>
            </div>
          </CardHeader>
          <CardContent className="p-4 md:p-5">
            {item.canManage ? (
              <ComplaintReviewForm
                key={item.id}
                item={item}
                actorId={actorId}
              />
            ) : active ? (
              <ComplaintReplyForm
                key={item.id}
                item={item}
                actorId={actorId}
              />
            ) : (
              <p role="status" className="text-caption">
                საჩივრის განხილვა დასრულებულია.
              </p>
            )}
          </CardContent>
        </Card>

        {showActivity ? (
          <Card className="gap-0 overflow-hidden rounded-2xl py-0 shadow-card">
            <CardHeader className="border-b border-border/60 bg-muted/20 px-4 py-3 md:px-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IconHistory
                    className="size-icon-md shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <h4 className="text-card-title">ისტორია</h4>
                </div>
                {item.activity.total > 0 ? (
                  <Badge variant="secondary" className="tabular-nums">
                    {item.activity.total}
                  </Badge>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <ol className="divide-y divide-border/50">
                {item.activity.items.map((entry) => {
                  const status = complaintStatusSchema.safeParse(
                    entry.nextStatus,
                  )
                  return (
                    <li
                      key={entry.id}
                      className="flex min-w-0 items-start gap-3 px-4 py-3.5 md:px-5"
                    >
                      <Avatar
                        aria-hidden="true"
                        className="mt-0.5 size-7 shrink-0 md:size-8"
                      >
                        <AvatarFallback className="text-xs">
                          {initials(entry.actorName)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-body font-medium">
                              {entry.actorName}
                            </span>
                            {status.success ? (
                              <Badge
                                variant={complaintStatusVariants[status.data]}
                              >
                                {complaintStatusLabels[status.data]}
                              </Badge>
                            ) : (
                              <span className="inline-flex items-center rounded-md bg-muted/70 px-1.5 py-0.5 text-xs text-muted-foreground">
                                {complaintActionLabels[entry.action]}
                              </span>
                            )}
                          </div>
                          <time
                            dateTime={entry.createdAt}
                            className="text-caption shrink-0 tabular-nums"
                          >
                            {complaintDate(entry.createdAt)}
                          </time>
                        </div>
                        {entry.action !== 'created' ? (
                          <p className="text-body leading-relaxed whitespace-pre-wrap break-words text-foreground/90">
                            {entry.body}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ol>
              {item.activity.total > item.activity.pageSize ||
              (search.activityPage ?? 1) > 1 ? (
                <div className="border-t border-border/60 px-4 py-3 md:px-5">
                  <DataPagination
                    page={search.activityPage ?? 1}
                    total={item.activity.total}
                    pageSize={item.activity.pageSize}
                    renderLink={(activityPage) => (
                      <Link
                        to={review ? '/manage/complaints' : '/complaints'}
                        search={{ ...search, activityPage }}
                      />
                    )}
                  />
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </section>
    </div>
  )
}
