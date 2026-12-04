import { Link } from '@tanstack/react-router'
import {
  IconAlertTriangle,
  IconClock,
  IconExternalLink,
  IconMapPin,
} from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import { Separator } from '#/components/ui/separator'
import { formatGeorgianShortDate } from '#/lib/date-format'
import { cn } from '#/lib/utils'
import {
  gpsVisitDurationSeconds,
  totalGpsZoneSeconds,
} from '../gps-visit.types'
import type { EmployeeGpsZoneVisit } from '../gps-visit.types'

type BadgeVariant = 'green' | 'yellow' | 'orange' | 'secondary' | 'outline'

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = String(Math.floor(safe / 3600)).padStart(2, '0')
  const minutes = String(Math.floor((safe % 3600) / 60)).padStart(2, '0')
  const seconds = String(safe % 60).padStart(2, '0')
  return `${hours}:${minutes}:${seconds}`
}

function localTimeParts(instant: string, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-GB-u-ca-gregory-nu-latn', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '00'
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  }
}

function formatLari(amountMinor: number): string {
  const abs = Math.max(0, Math.round(amountMinor))
  const whole = String(Math.floor(abs / 100)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    '\u00a0',
  )
  return `${whole},${String(abs % 100).padStart(2, '0')} ₾`
}

function outcomePresentation(visit: EmployeeGpsZoneVisit): {
  label: string
  variant: BadgeVariant
} {
  if (visit.visitStatus === 'uncertain') {
    return { label: 'საჭიროებს გადამოწმებას', variant: 'orange' }
  }
  if (
    visit.crewOutcome === 'conflict_open_session' ||
    visit.crewOutcome === 'conflict_overlap'
  ) {
    return { label: 'ხელით დასწრებასთან დამთხვევა', variant: 'orange' }
  }
  if (visit.crewOutcome === 'observed' || visit.mode === 'observation') {
    return { label: 'დაკვირვების რეჟიმი', variant: 'secondary' }
  }
  if (visit.confirmedExitAt === null || visit.visitStatus === 'open') {
    return { label: 'მიმდინარე GPS ვიზიტი', variant: 'yellow' }
  }
  return { label: 'ავტომატური GPS დასწრება', variant: 'green' }
}

function payrollStatusPresentation(
  status: NonNullable<EmployeeGpsZoneVisit['payrollReviewStatus']>,
): { label: string; variant: BadgeVariant } {
  switch (status) {
    case 'needs_review':
      return { label: 'HR გადასამოწმებელია', variant: 'yellow' }
    case 'approved':
      return { label: 'ჩათვლილია GPS-ად (+30%)', variant: 'green' }
    case 'overridden':
      return { label: 'შესწორებულია HR-ის მიერ', variant: 'orange' }
    case 'voided':
      return { label: 'არ ჩაითვალა GPS-ად', variant: 'secondary' }
    case 'resolved':
      return { label: 'გადაწყვეტილია', variant: 'green' }
    case 'ready':
      return { label: 'მზადაა (+30%)', variant: 'green' }
  }
}

function formatVisitInterval(visit: EmployeeGpsZoneVisit): string {
  const entry = localTimeParts(visit.confirmedEntryAt, visit.timezone)
  if (!visit.confirmedExitAt) return `${entry.time} - მიმდინარე`
  const exit = localTimeParts(visit.confirmedExitAt, visit.timezone)
  if (exit.date !== visit.workDate) {
    return `${entry.time} - ${formatGeorgianShortDate(exit.date)} ${exit.time}`
  }
  return `${entry.time} - ${exit.time}`
}

export type ManualSessionContext = {
  startedAt: string
  endedAt: string | null
  timezone: string
}

export function GpsZoneVisitsPopover({
  visits,
  serverNow,
  manualSession,
  label,
  compact = false,
  align = 'start',
  showJobLinks = true,
  className,
}: {
  visits: readonly EmployeeGpsZoneVisit[]
  serverNow?: string
  manualSession?: ManualSessionContext | null
  label?: string
  compact?: boolean
  align?: 'start' | 'center' | 'end'
  showJobLinks?: boolean
  className?: string
}) {
  if (visits.length === 0) return null

  const totalSeconds = totalGpsZoneSeconds(visits, serverNow)
  const hasConflictOrPending = visits.some(
    (visit) =>
      visit.payrollReviewStatus === 'needs_review' ||
      visit.visitStatus === 'uncertain' ||
      ((visit.crewOutcome === 'conflict_open_session' ||
        visit.crewOutcome === 'conflict_overlap') &&
        visit.payrollReviewStatus !== 'approved' &&
        visit.payrollReviewStatus !== 'overridden' &&
        visit.payrollReviewStatus !== 'voided'),
  )
  const hasOpen = visits.some((visit) => visit.confirmedExitAt === null)
  const uniqueJobs = new Set(visits.map((visit) => visit.jobId)).size
  const triggerText =
    label ??
    (compact
      ? `GPS ${formatDuration(totalSeconds)}`
      : `GPS ზონა: ${formatDuration(totalSeconds)}`)

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant={hasConflictOrPending ? 'warning' : 'outline'}
            depth="raised"
            size="xs"
            className={cn('w-fit tabular-nums', className)}
            aria-label={`${triggerText} (${visits.length} ვიზიტი) - GPS ზონის დეტალების ნახვა`}
            onClick={(event) => event.stopPropagation()}
          />
        }
      >
        {hasConflictOrPending ? (
          <IconAlertTriangle data-icon="inline-start" aria-hidden="true" />
        ) : (
          <IconMapPin data-icon="inline-start" aria-hidden="true" />
        )}
        <span>{triggerText}</span>
        {visits.length > 1 ? (
          <span className="opacity-75">({visits.length})</span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align={align}
        className="w-80 max-w-[calc(100vw-2rem)] gap-3 rounded-xl p-3.5 shadow-popover sm:w-96"
        onClick={(event) => event.stopPropagation()}
      >
        <PopoverHeader className="gap-1">
          <div className="flex items-start justify-between gap-2">
            <PopoverTitle className="text-card-title">
              GPS ზონაში გატარებული დრო
            </PopoverTitle>
            <span className="shrink-0 text-sm font-semibold tabular-nums">
              {formatDuration(totalSeconds)}
            </span>
          </div>
          <PopoverDescription className="text-caption">
            {uniqueJobs} ობიექტი · {visits.length} ვიზიტი
            {hasOpen ? ' · მიმდინარე დრო წინასწარია' : ''}
          </PopoverDescription>
        </PopoverHeader>

        {manualSession ? (
          <div className="rounded-lg border bg-muted/30 px-2.5 py-2 text-xs tabular-nums">
            <span className="text-muted-foreground">ხელით დასწრება: </span>
            <span className="font-medium text-foreground">
              {
                localTimeParts(manualSession.startedAt, manualSession.timezone)
                  .time
              }{' '}
              -{' '}
              {manualSession.endedAt
                ? localTimeParts(manualSession.endedAt, manualSession.timezone)
                    .time
                : 'მიმდინარე'}
            </span>
          </div>
        ) : null}

        <Separator />

        <ul
          aria-label="GPS ზონის ვიზიტები"
          className="flex max-h-72 flex-col gap-2.5 overflow-y-auto pr-0.5"
        >
          {visits.map((visit) => {
            const duration = gpsVisitDurationSeconds(visit, serverNow)
            const outcome = outcomePresentation(visit)
            const payrollStatus = visit.payrollReviewStatus
              ? payrollStatusPresentation(visit.payrollReviewStatus)
              : null
            return (
              <li
                key={visit.visitId}
                className="flex flex-col gap-1.5 rounded-lg border bg-card p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    {showJobLinks ? (
                      <Link
                        to="/jobs"
                        search={{ pin: visit.jobId, view: 'list' }}
                        className="inline-flex items-center gap-1 text-sm font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
                      >
                        <span className="break-words">{visit.jobTitle}</span>
                        <IconExternalLink
                          className="size-3.5 shrink-0 opacity-70"
                          aria-hidden="true"
                        />
                      </Link>
                    ) : (
                      <span className="text-sm font-medium break-words text-foreground">
                        {visit.jobTitle}
                      </span>
                    )}
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                      <time dateTime={visit.workDate}>
                        {formatGeorgianShortDate(visit.workDate)}
                      </time>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <IconClock
                          className="size-3 shrink-0"
                          aria-hidden="true"
                        />
                        {formatVisitInterval(visit)}
                      </span>
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
                    <span className="text-xs font-semibold text-foreground">
                      {formatDuration(duration)}
                    </span>
                    {visit.payrollAmountMinor != null &&
                    visit.payrollReviewStatus !== 'voided' ? (
                      <span className="text-caption">
                        {formatLari(visit.payrollAmountMinor)}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  <Badge variant={outcome.variant}>{outcome.label}</Badge>
                  {payrollStatus ? (
                    <Badge variant={payrollStatus.variant}>
                      {payrollStatus.label}
                    </Badge>
                  ) : null}
                </div>

                {visit.conflictReason ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {visit.conflictReason}
                  </p>
                ) : null}
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
