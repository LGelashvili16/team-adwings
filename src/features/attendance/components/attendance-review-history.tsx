import { useQuery } from '@tanstack/react-query'
import { Skeleton } from '#/components/ui/skeleton'
import { cn } from '#/lib/utils'
import { readAttendanceReviewHistory } from '../attendance.functions'
import { formatAttendanceDateTime } from '../attendance.rules'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

const actions: Record<string, string> = {
  'attendance.approved': 'დადასტურება',
  'attendance.rejected': 'უარყოფა',
  'attendance.created': 'ხელით აღრიცხვა',
  'attendance.corrected': 'დროის შესწორება',
  'attendance.clock_unblocked': 'შესვლის განბლოკვა',
  'attendance.night_lock_lifted': 'ღამის შეზღუდვის მოხსნა',
  'attendance.gps_crew_corrected': 'GPS შემსრულებლების შესწორება',
}
export function AttendanceReviewHistory({
  sessionId,
  timezone,
  embedded = false,
}: {
  sessionId: string
  timezone: string
  embedded?: boolean
}) {
  const query = useQuery({
    queryKey: ['team-attendance', 'history', sessionId],
    queryFn: () => readAttendanceReviewHistory({ data: { sessionId } }),
    retry: false,
  })
  if (query.isPending)
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="ცვლილებების ისტორია იტვირთება"
      >
        <Skeleton className="h-20" aria-hidden="true" />
      </div>
    )
  const result = query.data
  if (!result?.ok)
    return (
      <LoadErrorAlert
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
      >
        ცვლილებების ისტორია ვერ ჩაიტვირთა.
      </LoadErrorAlert>
    )
  return (
    <section
      className={cn(
        'flex flex-col gap-2.5',
        !embedded && 'border-t border-border/60 pt-4',
      )}
    >
      {!embedded ? (
        <h3 className="text-card-title">ცვლილებების ისტორია</h3>
      ) : null}
      {!result.value.items.length ? (
        <p className="text-caption">ცვლილებები ჯერ არ არის.</p>
      ) : (
        <ul className="divide-y divide-border/50">
          {result.value.items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 text-xs md:text-sm"
            >
              <span className="tabular-nums">
                <strong className="font-medium">
                  {actions[item.action] ?? 'დასწრების ცვლილება'}
                </strong>
                : {item.actorName},{' '}
                {formatAttendanceDateTime(item.createdAt, timezone)}
              </span>
              {item.reason ? (
                <span className="text-caption">{item.reason}</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {result.value.hasMore ? (
        <p className="text-caption">ნაჩვენებია ბოლო 20 ცვლილება.</p>
      ) : null}
    </section>
  )
}
