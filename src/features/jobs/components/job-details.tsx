import { useState } from 'react'
import {
  IconCalendarDue,
  IconCircleDashed,
  IconChevronDown,
  IconDots,
  IconExternalLink,
  IconHistory,
  IconInfoCircle,
  IconMapPin,
  IconNotes,
  IconPencil,
  IconUserPlus,
} from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import {
  allowedJobTransitions,
  canEditJob,
  hasJobCoordinates,
} from '../jobs.rules'
import {
  formatJobDate,
  jobHistoryPresentation,
  jobStatuses,
} from '../jobs.presentation'
import { formatJobDay } from '../jobs.dates'
import { defaultJobGeofenceDiameter } from '../jobs.schemas'
import { JobStatusBadge } from './job-status-badge'
import { JobKindBadge } from './job-kind-badge'
import { JobOverdueBadge } from './job-overdue-badge'
import { JobActionDialog } from './job-actions'
import { JobAssignmentsCard } from './job-assignments-card'
import type { JobAction } from './job-actions'
import type { Actor } from '#/lib/authorization/actor'
import type { JobDetail } from '../jobs.types'

export function JobDetails({
  job,
  actor,
  inSheet = false,
}: {
  job: JobDetail
  actor: Actor
  inSheet?: boolean
}) {
  const [action, setAction] = useState<JobAction | null>(null)
  const [showAllHistory, setShowAllHistory] = useState(false)
  const transitions = allowedJobTransitions(actor, job)
  const primary = transitions.find(
    (status) => status !== 'rejected' && status !== 'pending',
  )
  const secondary = transitions.filter((status) => status !== primary)
  const editable = canEditJob(actor, job)
  const located = hasJobCoordinates(job)
  const PrimaryIcon = primary ? jobStatuses[primary].icon : null
  const address =
    job.address ||
    job.locationLabelKa ||
    job.locationLabelEn ||
    job.streetNameKa ||
    job.streetNameEn
  const history = showAllHistory ? job.history : job.history.slice(0, 3)
  return (
    <div
      className={
        inSheet
          ? 'flex min-w-0 flex-1 flex-col gap-group-gap overflow-y-auto px-4 py-4 md:gap-5 md:px-6 md:py-5'
          : 'flex min-w-0 flex-1 flex-col gap-group-gap overflow-y-auto p-3.5 md:gap-5 md:p-4'
      }
    >
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-2.5 md:gap-3">
          <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
            <JobStatusBadge status={job.status} />
            <JobKindBadge kind={job.kind} />
          </div>
          {!inSheet ? (
            <h2 className="text-section-title break-words">{job.title}</h2>
          ) : null}
        </div>
        {secondary.length || editable || located ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  depth="raised"
                  size="icon-md"
                  aria-label="სამუშაოს მოქმედებები"
                />
              }
            >
              <IconDots aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              <DropdownMenuGroup>
                {editable ? (
                  <DropdownMenuItem
                    onClick={() => setAction({ type: 'edit', job })}
                  >
                    <IconPencil aria-hidden="true" />
                    რედაქტირება
                  </DropdownMenuItem>
                ) : null}
                {located ? (
                  <DropdownMenuItem
                    render={
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${job.latitude},${job.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      />
                    }
                  >
                    <IconExternalLink aria-hidden="true" />
                    მარშრუტის გახსნა
                  </DropdownMenuItem>
                ) : null}
                {secondary.map((status) => {
                  const Icon = jobStatuses[status].icon
                  return (
                    <DropdownMenuItem
                      key={status}
                      variant={
                        status === 'rejected' ? 'destructive' : 'default'
                      }
                      onClick={() =>
                        setAction({ type: 'transition', job, status })
                      }
                    >
                      <Icon aria-hidden="true" />
                      {jobStatuses[status].action}
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </header>
      {primary && PrimaryIcon ? (
        <Button
          depth="raised"
          className="w-full sm:w-auto sm:self-end"
          onClick={() =>
            setAction({ type: 'transition', job, status: primary })
          }
        >
          <PrimaryIcon aria-hidden="true" />
          {jobStatuses[primary].action}
        </Button>
      ) : null}
      <JobAssignmentsCard actor={actor} job={job} />
      <Card size="sm" className="shrink-0">
        <CardHeader>
          <CardTitle className="text-card-title flex items-center gap-control-gap">
            <IconInfoCircle
              className="size-icon-md text-muted-foreground"
              aria-hidden="true"
            />
            სამუშაოს ინფორმაცია
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="flex flex-col gap-3 text-xs md:gap-4 md:text-sm">
            <div>
              <dt className="text-caption mb-1 flex items-center gap-2">
                <IconMapPin
                  className="size-icon-sm shrink-0"
                  aria-hidden="true"
                />
                მდებარეობა
              </dt>
              <dd className="pl-5.5 leading-relaxed break-words">
                {address ||
                  (located
                    ? `${job.latitude.toFixed(6)}, ${job.longitude.toFixed(6)}`
                    : 'არ არის მითითებული')}
              </dd>
            </div>
            <div>
              <dt className="text-caption mb-1 flex items-center gap-2">
                <IconCircleDashed
                  className="size-icon-sm shrink-0"
                  aria-hidden="true"
                />
                გეოზონა
              </dt>
              <dd className="pl-5.5">
                {located
                  ? `დიამეტრი ${job.geofenceDiameter ?? defaultJobGeofenceDiameter} მ`
                  : 'რუკაზე მდებარეობა არ არის მითითებული'}
              </dd>
            </div>
            <div>
              <dt className="text-caption mb-1 flex items-center gap-2">
                <IconUserPlus
                  className="size-icon-sm shrink-0"
                  aria-hidden="true"
                />
                სამუშაო დაამატა
              </dt>
              <dd className="pl-5.5 break-words">{job.creatorName}</dd>
            </div>
            <div>
              <dt className="text-caption mb-1 flex items-center gap-2">
                <IconCalendarDue
                  className="size-icon-sm shrink-0"
                  aria-hidden="true"
                />
                ვადა
              </dt>
              <dd className="flex flex-wrap items-center gap-2 pl-5.5">
                {job.deadline ? (
                  <time dateTime={job.deadline} className="tabular-nums">
                    {formatJobDay(job.deadline)}
                  </time>
                ) : (
                  'არ არის მითითებული'
                )}
                {job.isOverdue ? <JobOverdueBadge /> : null}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      {job.notes ? (
        <Card size="sm" className="shrink-0">
          <CardHeader>
            <CardTitle className="text-card-title flex items-center gap-control-gap">
              <IconNotes
                className="size-icon-md text-muted-foreground"
                aria-hidden="true"
              />
              ინსტრუქციები და შენიშვნები
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs leading-relaxed whitespace-pre-wrap break-words md:text-sm">
              {job.notes}
            </p>
          </CardContent>
        </Card>
      ) : null}
      <Card size="sm" className="shrink-0">
        <CardHeader>
          <CardTitle className="text-card-title flex items-center gap-control-gap">
            <IconHistory
              className="size-icon-md text-muted-foreground"
              aria-hidden="true"
            />
            ცვლილებების ისტორია
          </CardTitle>
        </CardHeader>
        <CardContent>
          {history.length ? (
            <ol className="ml-1 flex flex-col gap-3.5 pl-4 md:gap-4">
              {history.map((event, index) => {
                const appearance = jobHistoryPresentation(event)
                return (
                  <li
                    key={event.id}
                    className="relative flex flex-col gap-1 text-xs md:text-sm"
                  >
                    {index < history.length - 1 ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-2.5 -bottom-6 -left-4.25 w-0.5 md:-bottom-6.5"
                        style={{
                          backgroundColor: `color-mix(in oklab, ${appearance.color} 35%, transparent)`,
                        }}
                      />
                    ) : null}
                    <span
                      aria-hidden="true"
                      className="absolute top-1.25 -left-5.25 size-2.5 rounded-full ring-4 ring-card"
                      style={{ backgroundColor: appearance.color }}
                    />
                    <p className="font-medium">{appearance.label}</p>
                    <p className="break-words text-muted-foreground">
                      {event.actorName}
                    </p>
                    <time dateTime={event.createdAt} className="text-caption">
                      {formatJobDate(event.createdAt)}
                    </time>
                    {event.note ? (
                      <p className="mt-1 whitespace-pre-wrap break-words">
                        {event.note}
                      </p>
                    ) : null}
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="text-caption md:text-sm">ცვლილებები ჯერ არ არის.</p>
          )}
          {job.history.length > 3 ? (
            <Button
              variant="ghost"
              size="sm"
              className="mt-3 w-full justify-between"
              aria-expanded={showAllHistory}
              onClick={() => setShowAllHistory(!showAllHistory)}
            >
              {showAllHistory ? 'ნაკლების ნახვა' : 'ყველა ცვლილების ნახვა'}
              <IconChevronDown
                aria-hidden="true"
                className={showAllHistory ? 'rotate-180' : undefined}
              />
            </Button>
          ) : null}
          {job.hasMoreHistory && (showAllHistory || job.history.length <= 3) ? (
            <p className="text-caption mt-3">ნაჩვენებია ბოლო 25 ცვლილება.</p>
          ) : null}
        </CardContent>
      </Card>
      <JobActionDialog
        actor={actor}
        action={action}
        onClose={() => setAction(null)}
      />
    </div>
  )
}
