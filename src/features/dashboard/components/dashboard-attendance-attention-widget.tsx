import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { IconClipboardCheck, IconLock } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Skeleton } from '#/components/ui/skeleton'
import { LoadErrorAlert } from '#/components/common/load-error-alert'
import { attendanceAttentionQuery } from '#/features/attendance/company-attendance.queries'
import { useAttendanceRealtime } from '#/features/attendance/hooks/use-attendance-realtime'
import type { AttendanceAttention } from '#/features/attendance/attendance.types'
import {
  formatGeorgianDateTime,
  formatGeorgianShortDate,
} from '#/lib/date-format'
import {
  AttentionCard,
  AttentionHeaderIcon,
  AttentionList,
  AttentionRow,
  attentionHeaderLinkClass,
} from './dashboard-attention-card'

function BlockedCard({ blocked }: { blocked: AttendanceAttention['blocked'] }) {
  const hidden = blocked.total - blocked.employees.length
  return (
    <AttentionCard
      title="დაწყება დაბლოკილია"
      icon={IconLock}
      tone="red"
      count={blocked.total}
      countCaption="თანამშრომელი ვერ იწყებს მუშაობას"
      clearText="დაბლოკილი თანამშრომელი არ არის."
      headerLink={
        <Link
          to="/manage/attendance"
          search={{ attendance: 'blocked' }}
          aria-label="დაბლოკილი თანამშრომლების სიის გახსნა"
          className={attentionHeaderLinkClass}
        >
          <AttentionHeaderIcon />
        </Link>
      }
      footer={
        hidden > 0 ? (
          <Link
            to="/manage/attendance"
            search={{ attendance: 'blocked' }}
            className="self-start text-caption font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            და კიდევ {hidden} თანამშრომელი
          </Link>
        ) : null
      }
    >
      <AttentionList label="დაბლოკილი თანამშრომლები">
        {blocked.employees.map((item) => (
          <AttentionRow
            key={item.userId}
            name={item.name}
            detail={`დაბლოკილია ${formatGeorgianDateTime(item.blockedAt, item.timezone)}`}
            renderLink={(props) => (
              <Link
                to="/manage/attendance/$userId"
                params={{ userId: item.userId }}
                search={{ date: item.workDate }}
                {...props}
              />
            )}
          />
        ))}
      </AttentionList>
    </AttentionCard>
  )
}

function ReviewCard({ review }: { review: AttendanceAttention['review'] }) {
  const hidden = review.employeeTotal - review.employees.length
  return (
    <AttentionCard
      title="გადასამოწმებელი ჩანაწერები"
      icon={IconClipboardCheck}
      tone="yellow"
      count={review.sessions}
      countCaption="ჩანაწერი ელოდება გადაწყვეტილებას"
      countDetail={`${review.employeeTotal} თანამშრომელი, მიმდინარე თვე`}
      clearText="გადასამოწმებელი ჩანაწერი არ არის."
      footer={
        hidden > 0 ? (
          <p className="text-caption text-muted-foreground">
            და კიდევ {hidden} თანამშრომელი
          </p>
        ) : null
      }
    >
      <AttentionList label="თანამშრომლები გადასამოწმებელი ჩანაწერებით">
        {review.employees.map((item) => (
          <AttentionRow
            key={item.userId}
            name={item.name}
            detail={`უძველესი: ${formatGeorgianShortDate(item.oldestDate)}`}
            trailing={
              <Badge
                variant="yellow"
                className="tabular-nums"
                aria-label={`${item.sessions} ჩანაწერი`}
              >
                {item.sessions}
              </Badge>
            }
            renderLink={(props) => (
              <Link
                to="/manage/attendance/$userId"
                params={{ userId: item.userId }}
                search={{ date: item.oldestDate }}
                {...props}
              />
            )}
          />
        ))}
      </AttentionList>
    </AttentionCard>
  )
}

/**
 * HR, administrator and owner dashboard row, on the same four columns as the summary grid above:
 * records awaiting review under the clock card, and the blocked card with `aside` (the GPS battery
 * card, which may render nothing) stacked on the right. From two columns up both columns end on
 * one line: the review card, or the aside below the blocked card, stretches to the taller side,
 * with its footer link pinned to the bottom. Phones stack blocked, review, aside.
 * The route shows it only with attendanceAttentionPermissions; the server rechecks.
 */
export function DashboardAttendanceAttentionWidget({
  actorId,
  aside,
}: {
  actorId: string
  aside?: ReactNode
}) {
  useAttendanceRealtime(actorId)
  const query = useQuery(attendanceAttentionQuery(actorId))
  const data = query.data
  return (
    <div className="grid items-start gap-group-gap lg:grid-cols-2 lg:items-stretch xl:grid-cols-4">
      <div className="order-2 min-w-0 lg:order-none xl:col-span-2">
        {query.isPending ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="საყურადღებო დასწრებები იტვირთება"
          >
            <Skeleton aria-hidden="true" className="h-96 rounded-2xl" />
          </div>
        ) : data ? (
          <ReviewCard review={data.review} />
        ) : (
          <LoadErrorAlert
            onRetry={() => query.refetch()}
            retrying={query.isFetching}
          >
            საყურადღებო დასწრებები ვერ ჩაიტვირთა.
          </LoadErrorAlert>
        )}
      </div>
      {/* On phones this column dissolves into the grid so its cards can be ordered around the review card. */}
      <div className="contents min-w-0 lg:flex lg:flex-col lg:gap-group-gap xl:col-span-2">
        {query.isPending ? (
          <Skeleton
            aria-hidden="true"
            className="order-1 h-52 rounded-2xl lg:order-none"
          />
        ) : data ? (
          <div className="order-1 min-w-0 lg:order-none">
            <BlockedCard blocked={data.blocked} />
          </div>
        ) : null}
        {/* Collapses when the aside renders nothing, such as a crew card without trackers. */}
        <div className="order-3 min-w-0 empty:hidden lg:order-none lg:flex-1">
          {aside}
        </div>
      </div>
    </div>
  )
}
