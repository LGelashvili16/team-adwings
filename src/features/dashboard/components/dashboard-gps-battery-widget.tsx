import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  IconArrowUpRight,
  IconBattery1,
  IconRefresh,
} from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Spinner } from '#/components/ui/spinner'
import {
  gpsLowBatteryQuery,
  gpsOwnJobLowBatteryQuery,
} from '#/features/gps/gps.queries'
import { gpsLowBatteryPercent } from '#/features/gps/gps.rules'
import { useGpsNow } from '#/features/gps/hooks/use-gps-now'
import { cn } from '#/lib/utils'
import {
  LowBatteryDeviceTile,
  fittedCountVisibility,
  tileVisibility,
} from './dashboard-gps-battery-tile'
import type { UseQueryResult } from '@tanstack/react-query'
import type { LowBatteryTileDevice } from './dashboard-gps-battery-tile'

type LowBatterySummary = {
  devices: ReadonlyArray<LowBatteryTileDevice>
  total: number
}

/** Company view for GPS readers, or the crew view for trackers on the actor's own open jobs. */
export type GpsBatteryAudience = 'fleet' | 'crew'

const audienceCopy = {
  fleet: {
    title: 'დასამუხტი GPS მოწყობილობები',
    headerLinkLabel: 'GPS მოწყობილობების გვერდზე გადასვლა',
  },
  crew: {
    title: 'დაამუხტეთ თქვენი GPS მოწყობილობა',
    headerLinkLabel: 'სამუშაოების გვერდზე გადასვლა',
  },
} as const

function LowBatteryRetry({
  fetching,
  onRetry,
}: {
  fetching: boolean
  onRetry: () => void
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <Alert variant="destructive">
        <AlertDescription>
          GPS მოწყობილობების ბატარეის მონაცემები ვერ ჩაიტვირთა.
        </AlertDescription>
      </Alert>
      <Button
        variant="outline"
        size="sm"
        depth="raised"
        disabled={fetching}
        aria-busy={fetching}
        onClick={onRetry}
      >
        {fetching ? (
          <Spinner data-icon="inline-start" aria-hidden="true" />
        ) : (
          <IconRefresh data-icon="inline-start" aria-hidden="true" />
        )}
        ხელახლა ცდა
      </Button>
    </div>
  )
}

/**
 * One note per possible row size, each shown only while that many tiles fit, so the count of
 * trackers left out always matches what is on screen. GPS readers can open the full registry.
 */
function HiddenDevicesNotes({
  total,
  listed,
  linked,
}: {
  total: number
  listed: number
  linked: boolean
}) {
  return fittedCountVisibility.map((visibility, index) => {
    // Index 0 is the phone swipe row, where every listed tile is reachable.
    const shown = index === 0 ? listed : Math.min(index + 1, listed)
    const hidden = total - shown
    if (hidden <= 0) return null
    const text = `და კიდევ ${hidden} მოწყობილობა`
    return linked ? (
      <Link
        key={visibility}
        to="/manage/gps"
        search={{ q: '' }}
        className={cn(
          'self-start text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
          visibility,
        )}
      >
        {text}
      </Link>
    ) : (
      <span
        key={visibility}
        className={cn('text-xs text-muted-foreground', visibility)}
      >
        {text}
      </span>
    )
  })
}

function HeaderLink({ audience }: { audience: GpsBatteryAudience }) {
  const className =
    'inline-flex size-control-sm shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'
  const icon = <IconArrowUpRight className="size-icon-md" aria-hidden="true" />
  const label = audienceCopy[audience].headerLinkLabel
  return audience === 'fleet' ? (
    <Link
      to="/manage/gps"
      search={{ q: '' }}
      aria-label={label}
      className={className}
    >
      {icon}
    </Link>
  ) : (
    <Link to="/jobs" aria-label={label} className={className}>
      {icon}
    </Link>
  )
}

/**
 * Shared card for both audiences. It renders nothing while loading and when no tracker in scope
 * is below the threshold, so the dashboard only grows when charging is actually needed.
 */
function LowBatteryCard({
  audience,
  query,
}: {
  audience: GpsBatteryAudience
  query: UseQueryResult<LowBatterySummary>
}) {
  const now = useGpsNow(60_000)

  if (query.isPending) return null
  if (query.data && query.data.total === 0) return null

  const summary = query.data
  const fleet = audience === 'fleet'

  return (
    <Card size="sm" className="rounded-2xl">
      <CardHeader>
        <div className="flex items-center justify-between gap-control-gap">
          <CardTitle className="text-card-title flex min-w-0 items-center gap-control-gap">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-badge-red text-badge-red-foreground md:size-9 md:rounded-xl">
              <IconBattery1
                className="size-icon-md md:size-icon-lg"
                aria-hidden="true"
              />
            </span>
            <span className="min-w-0">
              {audienceCopy[audience].title}
              <span className="sr-only">
                {' '}
                (ბატარეა {gpsLowBatteryPercent}%-ზე ნაკლებია)
              </span>
            </span>
          </CardTitle>
          <HeaderLink audience={audience} />
        </div>
      </CardHeader>
      <CardContent className="@container/gps-battery flex flex-col gap-3">
        {!summary ? (
          <LowBatteryRetry
            fetching={query.isFetching}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <>
            <ul
              aria-label="დაბალი ბატარეის მქონე GPS მოწყობილობები"
              // Static crew tiles hold no focusable element, so the swipe row itself takes focus.
              tabIndex={fleet ? undefined : 0}
              className={cn(
                'flex items-stretch gap-3',
                // Phones: native swipe with momentum, snapping each tile to the card's inner edge.
                // The row bleeds to the card edges so the next tile visibly peeks in.
                '@max-[28.75rem]/gps-battery:-mx-(--card-spacing) @max-[28.75rem]/gps-battery:-my-1 @max-[28.75rem]/gps-battery:snap-x @max-[28.75rem]/gps-battery:snap-mandatory @max-[28.75rem]/gps-battery:scroll-px-(--card-spacing) @max-[28.75rem]/gps-battery:overflow-x-auto @max-[28.75rem]/gps-battery:overscroll-x-contain @max-[28.75rem]/gps-battery:px-(--card-spacing) @max-[28.75rem]/gps-battery:py-1 @max-[28.75rem]/gps-battery:[scrollbar-width:none] @max-[28.75rem]/gps-battery:[&::-webkit-scrollbar]:hidden',
                'rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
              )}
            >
              {summary.devices.map((device, index) => (
                <LowBatteryDeviceTile
                  key={device.id}
                  device={device}
                  linkToHistory={fleet}
                  now={now}
                  delay={index * 0.08}
                  className={tileVisibility[index] ?? 'hidden'}
                />
              ))}
            </ul>
            <HiddenDevicesNotes
              total={summary.total}
              listed={summary.devices.length}
              linked={fleet}
            />
          </>
        )}
      </CardContent>
    </Card>
  )
}

/** Company-wide low trackers for accounts with GPS read access. */
export function DashboardGpsBatteryWidget({ actorId }: { actorId: string }) {
  const query = useQuery(gpsLowBatteryQuery(actorId))
  return <LowBatteryCard audience="fleet" query={query} />
}

/** Low trackers on the actor's own open jobs, for crew members without GPS access. */
export function DashboardCrewGpsBatteryWidget({
  actorId,
}: {
  actorId: string
}) {
  const query = useQuery(gpsOwnJobLowBatteryQuery(actorId))
  return <LowBatteryCard audience="crew" query={query} />
}
