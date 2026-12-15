import { Link } from '@tanstack/react-router'
import {
  IconCalendarDue,
  IconChevronRight,
  IconGps,
  IconLocationOff,
  IconMapPin,
  IconUser,
  IconUserExclamation,
} from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from '#/components/ui/card'
import { formatJobDay } from '../jobs.dates'
import { hasJobCoordinates, isActiveJobStatusFilter } from '../jobs.rules'
import { jobKindSchema } from '../jobs.schemas'
import { JobStatusBadge } from './job-status-badge'
import { JobKindBadge } from './job-kind-badge'
import { JobOverdueBadge } from './job-overdue-badge'
import { Badge } from '#/components/ui/badge'
import type { JobSearch, JobSummary } from '../jobs.types'

export function JobsEmpty({
  search,
  total,
  canCreate,
  onCreate,
}: {
  search: JobSearch
  total: number
  canCreate: boolean
  onCreate: () => void
}) {
  const filtered = Boolean(
    search.q ||
    search.kind.length !== jobKindSchema.options.length ||
    !isActiveJobStatusFilter(search.status) ||
    search.scope !== 'all' ||
    search.deadlineState !== 'all',
  )
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-3 p-6 text-center">
      <IconMapPin
        className="size-icon-xl text-muted-foreground"
        aria-hidden="true"
      />
      <h2 className="text-card-title">
        {search.page > 1 && total
          ? 'ამ გვერდზე სამუშაოები არ არის'
          : filtered
            ? 'სამუშაოები ვერ მოიძებნა'
            : 'ამ პერიოდში სამუშაოები არ არის'}
      </h2>
      <p className="text-body max-w-sm text-muted-foreground">
        {filtered
          ? 'შეცვალეთ პერიოდი, ძიება ან ფილტრები.'
          : 'შეცვალეთ პერიოდი ან დაამატეთ ახალი სამუშაო.'}
      </p>
      {search.page > 1 ? (
        <Button
          variant="outline"
          depth="raised"
          nativeButton={false}
          render={<Link to="/jobs" search={{ ...search, page: 1 }} />}
        >
          პირველ გვერდზე დაბრუნება
        </Button>
      ) : canCreate && !filtered ? (
        <Button onClick={onCreate}>ახალი სამუშაო</Button>
      ) : null}
    </div>
  )
}
export function JobsCards({
  items,
  search,
}: {
  items: Array<JobSummary>
  search: JobSearch
}) {
  return (
    <ul className="flex flex-col gap-2.5 p-2.5 md:gap-3 md:p-3">
      {items.map((job) => {
        return (
          <li key={job.id}>
            <Link
              to="/jobs"
              search={{ ...search, pin: job.id }}
              resetScroll={false}
              className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Card
                size="sm"
                className="transition-colors group-hover:bg-muted/50 motion-reduce:transition-none"
              >
                <CardHeader className="gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <JobStatusBadge status={job.status} />
                    <JobKindBadge kind={job.kind} />
                    {job.isUnread ? (
                      <Badge variant="red-vivid">ახალი</Badge>
                    ) : null}
                  </div>
                  <CardTitle className="text-card-title">
                    <h3 className="leading-snug break-words">{job.title}</h3>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-1.5 md:gap-2">
                  <p className="flex items-start gap-2 text-xs text-muted-foreground md:text-sm">
                    <IconMapPin
                      className="mt-0.5 size-icon-sm shrink-0 md:size-icon-md"
                      aria-hidden="true"
                    />
                    <span className="break-words">
                      {job.address ||
                        (hasJobCoordinates(job)
                          ? `${job.latitude.toFixed(5)}, ${job.longitude.toFixed(5)}`
                          : 'მდებარეობა არ არის მითითებული')}
                    </span>
                  </p>
                  {job.deadline ? (
                    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:text-sm">
                      <IconCalendarDue
                        className="size-icon-sm shrink-0 md:size-icon-md"
                        aria-hidden="true"
                      />
                      <span>
                        ვადა:{' '}
                        <time dateTime={job.deadline} className="tabular-nums">
                          {formatJobDay(job.deadline)}
                        </time>
                      </span>
                      {job.isOverdue ? <JobOverdueBadge /> : null}
                    </p>
                  ) : null}
                </CardContent>
                <JobCardAssignmentFooter job={job} />
              </Card>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** Missing crew or GPS shows as compact warning pills so unprepared jobs stand out without crowding the card. */
function JobCardAssignmentFooter({ job }: { job: JobSummary }) {
  const missingCrew = !job.assignedEmployeeCount
  const missingGps = job.gpsDeviceName === null
  return (
    <CardFooter className="items-center justify-between gap-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
        {missingCrew ? (
          <Badge variant="orange">
            <IconUserExclamation aria-hidden="true" />
            შემსრულებლები არ არის
          </Badge>
        ) : (
          <p className="text-caption flex min-w-0 items-center gap-1.5">
            <IconUser className="size-icon-sm shrink-0" aria-hidden="true" />
            <span className="break-words">
              {job.assignedEmployeeCount} შემსრულებელი
            </span>
          </p>
        )}
        {missingGps ? (
          <Badge variant="orange">
            <IconLocationOff aria-hidden="true" />
            GPS არ არის
          </Badge>
        ) : job.gpsDeviceName ? (
          <p className="text-caption flex min-w-0 items-center gap-1.5">
            <IconGps className="size-icon-sm shrink-0" aria-hidden="true" />
            <span className="break-words">{job.gpsDeviceName}</span>
          </p>
        ) : null}
      </div>
      <IconChevronRight
        className="size-icon-md shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    </CardFooter>
  )
}
