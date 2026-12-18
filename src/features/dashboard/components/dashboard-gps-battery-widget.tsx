import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import {
  IconArrowUpRight,
  IconBattery,
  IconBattery1,
  IconBattery2,
  IconBattery4,
} from '@tabler/icons-react'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty'
import { Skeleton } from '#/components/ui/skeleton'
import {
  gpsBatteryLevelsQuery,
  gpsOwnJobBatteryLevelsQuery,
} from '#/features/gps/gps.queries'
import { gpsBatteryState } from '#/features/gps/gps.rules'
import type { GpsBatteryState } from '#/features/gps/gps.rules'
import { useGpsNow } from '#/features/gps/hooks/use-gps-now'
import { cn } from '#/lib/utils'
import {
  BatteryDeviceTile,
  fittedCountVisibility,
  tileVisibility,
} from './dashboard-gps-battery-tile'
import type { UseQueryResult } from '@tanstack/react-query'
import type { BatteryTileDevice } from './dashboard-gps-battery-tile'
import { LoadErrorAlert } from '#/components/common/load-error-alert'

type BatterySummary = {
  devices: ReadonlyArray<BatteryTileDevice>
  total: number
}

/** Company view for GPS readers, or the crew view for trackers on the actor's own open jobs. */
export type GpsBatteryAudience = 'fleet' | 'crew'

const audienceCopy = {
  fleet: {
    title: 'GPS მოწყობილობების ბატარეა',
    headerLinkLabel: 'GPS მოწყობილობების გვერდზე გადასვლა',
  },
  crew: {
    title: 'თქვენი GPS მოწყობილობების ბატარეა',
    headerLinkLabel: 'სამუშაოების გვერდზე გადასვლა',
  },
} as const

// The header icon follows the most depleted tracker, which the server lists first.
const headerTone = {
  critical: {
    icon: IconBattery1,
    className: 'bg-badge-red text-badge-red-foreground',
  },
  low: {
    icon: IconBattery2,
    className: 'bg-badge-orange text-badge-orange-foreground',
  },
  charged: {
    icon: IconBattery4,
    className: 'bg-badge-green text-badge-green-foreground',
  },
  unknown: { icon: IconBattery, className: 'bg-muted text-muted-foreground' },
} as const satisfies Record<
  GpsBatteryState | 'unknown',
  { icon: typeof IconBattery; className: string }
>

function BatteryRetry({
  fetching,
  onRetry,
}: {
  fetching: boolean
  onRetry: () => Promise<unknown>
}) {
  return (
    <LoadErrorAlert onRetry={onRetry} retrying={fetching}>
      GPS მოწყობილობების ბატარეის მონაცემები ვერ ჩაიტვირთა.
    </LoadErrorAlert>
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

/** Placeholder row matching the loaded tiles, using the same fitted-row visibility rules. */
function BatteryTilesSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="GPS მოწყობილობების ბატარეა იტვირთება"
      className="flex items-stretch gap-3 overflow-hidden"
    >
      {tileVisibility.map((visibility, index) => (
        <Skeleton
          key={index}
          aria-hidden="true"
          className={cn(
            'h-36 w-56 max-w-full shrink-0 rounded-xl @max-[28.75rem]/gps-battery:w-[85%]',
            visibility,
          )}
        />
      ))}
    </div>
  )
}

function NoBatteryReports() {
  return (
    <Empty className="rounded-xl border border-dashed bg-muted/20 px-4 py-6 md:py-6">
      <EmptyHeader>
        <EmptyMedia>
          <IconBattery aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>
          GPS მოწყობილობებს ბატარეის მონაცემი ჯერ არ გამოუგზავნიათ
        </EmptyTitle>
      </EmptyHeader>
    </Empty>
  )
}

/**
 * Shared card for both audiences, listing every enabled tracker in scope with its charge, most
 * depleted first. The company card always renders, with loading and empty states. The crew card
 * stays hidden while loading and when the actor has no tracker on an open job, so employees who
 * never carry one do not get an empty GPS card on their dashboard.
 */
function BatteryCard({
  audience,
  query,
}: {
  audience: GpsBatteryAudience
  query: UseQueryResult<BatterySummary>
}) {
  const now = useGpsNow(60_000)
  const fleet = audience === 'fleet'

  if (!fleet && (query.isPending || query.data?.total === 0)) return null

  const summary = query.data
  const firstDevice = summary?.devices.at(0)
  const tone =
    headerTone[
      firstDevice
        ? gpsBatteryState(Math.round(firstDevice.batteryPercent))
        : 'unknown'
    ]
  const HeaderIcon = tone.icon

  return (
    <Card size="sm" className="rounded-2xl">
      <CardHeader>
        <div className="flex items-center justify-between gap-control-gap">
          <CardTitle className="text-card-title flex min-w-0 items-center gap-control-gap">
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-lg md:size-9 md:rounded-xl',
                tone.className,
              )}
            >
              <HeaderIcon
                className="size-icon-md md:size-icon-lg"
                aria-hidden="true"
              />
            </span>
            <span className="min-w-0">{audienceCopy[audience].title}</span>
          </CardTitle>
          <HeaderLink audience={audience} />
        </div>
      </CardHeader>
      <CardContent className="@container/gps-battery flex flex-col gap-3">
        {query.isPending ? (
          <BatteryTilesSkeleton />
        ) : !summary ? (
          <BatteryRetry
            fetching={query.isFetching}
            onRetry={() => query.refetch()}
          />
        ) : summary.total === 0 ? (
          <NoBatteryReports />
        ) : (
          <>
            <ul
              aria-label="GPS მოწყობილობების ბატარეის დონე"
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
                <BatteryDeviceTile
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

/** Every enabled tracker's charge, for accounts with GPS read access. */
export function DashboardGpsBatteryWidget({ actorId }: { actorId: string }) {
  const query = useQuery(gpsBatteryLevelsQuery(actorId))
  return <BatteryCard audience="fleet" query={query} />
}

/** Charge of the trackers on the actor's own open jobs, for crew members without GPS access. */
export function DashboardCrewGpsBatteryWidget({
  actorId,
}: {
  actorId: string
}) {
  const query = useQuery(gpsOwnJobBatteryLevelsQuery(actorId))
  return <BatteryCard audience="crew" query={query} />
}
