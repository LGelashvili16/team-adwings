import { useQueryClient } from '@tanstack/react-query'
import { IconArrowRight } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import {
  formatAttendanceTime,
  formatWorkedTime,
} from '#/features/attendance/attendance.rules'
import {
  JobTravelDistanceSheet,
  formatKilometres,
} from '#/features/gps/components/job-travel-distance-sheet'
import { attendancePayrollKey } from '#/features/payroll/attendance-payroll.queries'
import { isCountedGpsItem } from '#/features/payroll/attendance-payroll/gps-counted.rules'
import { monthlyKey } from '#/features/payroll/monthly.queries'
import type { TravelRouteProvider } from '#/db/schema/gps/gps-travel.schema'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import { formatTimeRange } from './review-item.presentation'

const distanceSources = {
  hr_override: { label: 'HR-ის მანძილი', variant: 'blue' },
  route: { label: 'გზის მარშრუტი', variant: 'green' },
  computed: { label: 'სწორი ხაზით', variant: 'secondary' },
  unknown: { label: 'უცნობი', variant: 'orange' },
} as const

/** The distance the app would use without HR's value: the road route, else the straight line times the road factor. */
function automaticMeters(
  travel: NonNullable<AttendancePayrollItem['formula']['travel']>,
  rates: RateRules,
) {
  if (travel.routeMeters !== null) return travel.routeMeters
  return travel.straightLineMeters === null
    ? null
    : Math.round(
        (travel.straightLineMeters * rates.gpsTravel.roadFactorPercent) / 100,
      )
}

const routeProviders = {
  osrm: { href: 'https://project-osrm.org/', label: 'OSRM' },
  geoapify: { href: 'https://www.geoapify.com/', label: 'Geoapify' },
} as const

function CreditLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-2"
    >
      {label}
    </a>
  )
}

/**
 * Required attribution for a road route: both services route on OpenStreetMap data, and
 * Geoapify's free plan asks for a visible link too.
 */
function RouteCredit({ provider }: { provider: TravelRouteProvider }) {
  return (
    <p className="text-muted-foreground">
      გზის მარშრუტი:{' '}
      <CreditLink
        href="https://www.openstreetmap.org/copyright"
        label="© OpenStreetMap"
      />
      {' · '}
      <CreditLink {...routeProviders[provider]} />
    </p>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground tabular-nums">{value}</dd>
    </div>
  )
}

/**
 * One paid GPS travel leg on the review card: the route with its departure and arrival, the
 * planned distance and where it comes from, and planned, actual and paid time. A GPS reviewer
 * (`distanceActorId` set) can set HR's distance from the office for an office leg.
 */
export function GpsTravelDetails({
  item,
  rates,
  timezone,
  distanceActorId = null,
}: {
  item: AttendancePayrollItem
  rates: RateRules
  timezone: string
  distanceActorId?: string | null
}) {
  const client = useQueryClient()
  const travel = item.formula.travel
  if (!travel) return null
  const source = distanceSources[travel.distanceSource]
  const officeJobTitle =
    travel.originKind === 'office_exit'
      ? travel.toJobTitle
      : travel.fromJobTitle
  const overlappingSessions = item.formula.overlappingSessions ?? []
  const overlapSeconds = item.formula.overlapSeconds ?? 0

  return (
    <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/25 p-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="font-medium text-foreground">
            {travel.fromJobTitle ?? 'ოფისი'}
          </span>
          <IconArrowRight
            className="size-icon-sm text-muted-foreground"
            aria-label="მიმართულება"
          />
          <span className="font-medium text-foreground">
            {travel.toJobTitle ?? 'ოფისი'}
          </span>
          <span className="text-muted-foreground tabular-nums">
            {/* A vehicle that never returned has no arrival: show the departure only, never "current". */}
            {travel.arrivedAt
              ? formatTimeRange(travel.departedAt, travel.arrivedAt, timezone)
              : `გასვლა ${formatAttendanceTime(travel.departedAt, timezone)}`}
          </span>
          {travel.destinationKind === 'not_returned' ? (
            <Badge variant="orange">ოფისში არ დაბრუნებულა</Badge>
          ) : null}
        </div>
        {distanceActorId && travel.officeDistanceJobId && officeJobTitle ? (
          <JobTravelDistanceSheet
            jobId={travel.officeDistanceJobId}
            jobTitle={officeJobTitle}
            overrideMeters={travel.overrideMeters}
            computedMeters={automaticMeters(travel, rates)}
            onSaved={async () => {
              await Promise.all([
                client.invalidateQueries({
                  queryKey: attendancePayrollKey(distanceActorId),
                }),
                client.invalidateQueries({
                  queryKey: monthlyKey(distanceActorId),
                }),
              ])
            }}
          />
        ) : null}
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-muted-foreground">მანძილი</dt>
          <dd className="flex flex-wrap items-center gap-1 font-medium text-foreground tabular-nums">
            {travel.plannedMeters === null
              ? 'უცნობია'
              : formatKilometres(travel.plannedMeters)}
            <Badge variant={source.variant}>{source.label}</Badge>
          </dd>
        </div>
        <Fact
          label="დაგეგმილი"
          value={formatWorkedTime(travel.plannedSeconds)}
        />
        <Fact
          label="ფაქტობრივი"
          value={
            travel.actualSeconds === null
              ? 'უცნობია'
              : formatWorkedTime(travel.actualSeconds)
          }
        />
        <Fact
          label="ანაზღაურებადი"
          value={formatWorkedTime(travel.paidSeconds)}
        />
      </dl>
      {travel.scheduledSeconds > 0 ? (
        <p className="text-muted-foreground tabular-nums">
          განრიგის საათებში:{' '}
          <strong className="font-medium text-foreground">
            {formatWorkedTime(travel.scheduledSeconds)}
          </strong>
          , მას ფიქსირებული ხელფასი ანაზღაურებს.
        </p>
      ) : null}
      {overlappingSessions.length > 0 && overlapSeconds > 0 ? (
        <p className="text-muted-foreground tabular-nums">
          ღილაკით დასწრება:{' '}
          <strong className="font-medium text-foreground">
            {overlappingSessions
              .map((session) =>
                formatTimeRange(session.startedAt, session.endedAt, timezone),
              )
              .join(', ')}
          </strong>
          {' · '}
          {isCountedGpsItem(item) ? 'გზამ ჩაანაცვლა' : 'ჩანაცვლდება'}:{' '}
          <strong className="font-medium text-foreground">
            {formatWorkedTime(overlapSeconds)}
          </strong>
        </p>
      ) : null}
      {/* Shown whenever a road route was used, including HR's distance timed at the route's speed. */}
      {travel.routeProvider &&
      (travel.distanceSource === 'route' ||
        travel.distanceSource === 'hr_override') ? (
        <RouteCredit provider={travel.routeProvider} />
      ) : null}
    </div>
  )
}
