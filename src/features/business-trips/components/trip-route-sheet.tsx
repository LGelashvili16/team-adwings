import { useQueries } from '@tanstack/react-query'
import { IconCar, IconHandFinger, IconMouse } from '@tabler/icons-react'
import { AppSelect } from '#/components/common/app-select'
import { Badge } from '#/components/ui/badge'
import { Spinner } from '#/components/ui/spinner'
import { businessTripRoutePreviewQuery } from '../business-trips.queries'
import {
  formatTripDistance,
  formatTripDuration,
  routeSourceLabels,
} from '../business-trips.presentation'
import { useTripRoute } from './trip-route-preview'
import type { BusinessTripRoutePreview } from '../business-trips.types'
import type { TripRouteStart } from './trip-route-preview'

type Point = { latitude: number; longitude: number }

/** Where the previewed drive to the place being picked starts, chosen in the sheet. */
export type TripRouteChoice = {
  starts: readonly TripRouteStart[]
  startId: string | null
  onStartChange: (id: string) => void
}

function startLabel(start: TripRouteStart) {
  return start.kind === 'stop' ? `${start.number}. ${start.label}` : start.label
}

/** The headline of the sheet: drive time big, distance and where the figures come from below. */
function RouteFigures({
  route,
  detail,
}: {
  route: Pick<BusinessTripRoutePreview, 'meters' | 'seconds'> & {
    estimate: boolean
    source: BusinessTripRoutePreview['source'] | null
  }
  detail: string
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-xl leading-tight font-semibold tabular-nums">
          {formatTripDuration(route.seconds)}
        </span>
        {route.source ? (
          <Badge
            variant={route.estimate ? 'orange' : 'outline'}
            className="h-auto min-h-5 max-w-full whitespace-normal py-0.5 text-left leading-snug"
          >
            {routeSourceLabels[route.source]}
          </Badge>
        ) : null}
      </div>
      <p className="text-caption tabular-nums break-words">
        {[formatTripDistance(route.meters), detail].filter(Boolean).join(' · ')}
      </p>
    </div>
  )
}

/** The drive to the place being picked, from the start chosen right in the sheet. */
function DraftRoute({
  actorId,
  choice,
  to,
}: {
  actorId: string
  choice: TripRouteChoice
  to: Point
}) {
  const start =
    choice.starts.find((candidate) => candidate.id === choice.startId) ?? null
  const route = useTripRoute(actorId, start, to)
  return (
    <div className="flex flex-col gap-2.5">
      <div
        className="flex min-h-11 items-center gap-3"
        aria-live="polite"
        aria-busy={route.isFetching}
      >
        <RouteIcon />
        {route.isPending ? (
          <span className="flex items-center gap-2 text-caption">
            <Spinner aria-hidden="true" />
            მარშრუტი ითვლება
          </span>
        ) : route.isError ? (
          <span className="text-caption text-destructive">
            მარშრუტი ვერ გამოითვალა. სცადეთ ხელახლა.
          </span>
        ) : (
          <RouteFigures
            route={{
              ...route.data,
              estimate: route.data.source === 'computed',
            }}
            detail={
              route.data.line === null
                ? 'რუკაზე სწორი ხაზია'
                : // With several possible starts the selector below already names it.
                  choice.starts.length > 1 || !start
                  ? ''
                  : start.kind === 'office'
                    ? 'ოფისიდან'
                    : `საიდან: ${startLabel(start)}`
            }
          />
        )}
      </div>
      {choice.starts.length > 1 ? (
        <div className="flex items-center gap-2">
          <label htmlFor="trip-route-start" className="shrink-0 text-caption">
            საიდან
          </label>
          <div className="min-w-0 flex-1">
            <AppSelect
              id="trip-route-start"
              value={choice.startId ?? ''}
              items={choice.starts.map((candidate) => ({
                value: candidate.id,
                label: startLabel(candidate),
              }))}
              onChange={choice.onStartChange}
              triggerClassName="h-8 w-full"
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** Drive time and distance of some legs added up, with the source that names them all. */
function addUpLegs(legs: readonly BusinessTripRoutePreview[]) {
  const sources = new Set(legs.map((route) => route.source))
  return {
    meters: legs.reduce((sum, route) => sum + route.meters, 0),
    seconds: legs.reduce((sum, route) => sum + route.seconds, 0),
    estimate: sources.has('computed'),
    // One source names all legs; mixed sources are named only when some are estimates.
    source:
      sources.size === 1
        ? (legs[0]?.source ?? null)
        : sources.has('computed')
          ? ('computed' as const)
          : null,
  }
}

/**
 * The whole trip while no place is being picked. The headline is one way, from the start through
 * every stop to the last one, the same kind of figure shown while picking a place; the drive back
 * is added in the row below, so the two never read as the same number.
 */
function WholeRoute({
  actorId,
  legs,
  returnLeg,
}: {
  actorId: string
  legs: ReadonlyArray<readonly [Point, Point]>
  /** The last leg is the drive back to the start. */
  returnLeg: boolean
}) {
  const routes = useQueries({
    queries: legs.map(([from, to]) =>
      businessTripRoutePreviewQuery(actorId, { from, to }),
    ),
  })
  const pending = routes.some((route) => route.isPending)
  const failed = routes.some((route) => route.isError)
  const known = routes.flatMap((route) => (route.data ? [route.data] : []))
  const outbound = returnLeg ? known.slice(0, -1) : known
  const oneWay = addUpLegs(outbound)
  const roundTrip = addUpLegs(known)
  return (
    <div
      className="flex flex-col gap-2.5"
      aria-live="polite"
      aria-busy={pending}
    >
      <div className="flex min-h-11 items-center gap-3">
        <RouteIcon />
        {pending ? (
          <span className="flex items-center gap-2 text-caption">
            <Spinner aria-hidden="true" />
            მარშრუტი ითვლება
          </span>
        ) : failed ? (
          <span className="text-caption text-destructive">
            მარშრუტის ნაწილი ვერ გამოითვალა.
          </span>
        ) : (
          <RouteFigures
            route={oneWay}
            detail={
              outbound.length > 1
                ? `ერთი მიმართულებით, ${outbound.length} მონაკვეთი`
                : 'ერთი მიმართულებით'
            }
          />
        )}
      </div>
      {returnLeg && !pending && !failed ? (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t pt-2.5 text-caption">
          <span>სულ, დაბრუნების ჩათვლით</span>
          <span className="font-medium whitespace-nowrap text-foreground tabular-nums">
            {formatTripDuration(roundTrip.seconds)} ·{' '}
            {formatTripDistance(roundTrip.meters)}
          </span>
        </div>
      ) : null}
    </div>
  )
}

function RouteIcon() {
  return (
    <span
      aria-hidden="true"
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
    >
      <IconCar className="size-icon-md" />
    </span>
  )
}

/**
 * A floating sheet at the bottom of the trip map, like the route card of a maps app: the drive
 * time large, the distance under it, and where the figures come from. While a place is being
 * picked it shows the drive there and lets HR choose where it starts; otherwise it shows the whole
 * trip one way and, below it, out and back; with no stops yet it explains how to use the map.
 */
export function TripRouteSheet({
  actorId,
  legs,
  returnLeg,
  draftPlace,
  choice,
  disabled,
}: {
  actorId: string
  legs: ReadonlyArray<readonly [Point, Point]>
  /** The last leg is the drive back to the start. */
  returnLeg: boolean
  draftPlace: Point | null
  choice: TripRouteChoice | null
  disabled: boolean
}) {
  const content =
    draftPlace && choice && choice.starts.length > 0 ? (
      <DraftRoute actorId={actorId} choice={choice} to={draftPlace} />
    ) : !draftPlace && legs.length > 0 ? (
      <WholeRoute actorId={actorId} legs={legs} returnLeg={returnLeg} />
    ) : disabled ? null : (
      <ul className="flex flex-col gap-1.5 text-caption">
        <li className="flex items-center gap-2">
          <IconMouse className="size-icon-sm shrink-0" aria-hidden="true" />
          დააწკაპუნეთ ან მოძებნეთ: ახალი ადგილი
        </li>
        <li className="flex items-center gap-2">
          <IconHandFinger
            className="size-icon-sm shrink-0"
            aria-hidden="true"
          />
          მარჯვენა ღილაკი ან 2 წამით დაჭერა: გასვლის ადგილი
        </li>
      </ul>
    )
  if (!content) return null
  return (
    <section
      aria-label="მარშრუტის მონაცემები"
      className="min-w-0 rounded-xl border bg-muted/40 p-3 md:absolute md:bottom-2 md:left-2 md:z-10 md:w-88 md:max-w-[calc(100%-3.25rem)] md:rounded-2xl md:bg-background/90 md:shadow-popover md:backdrop-blur-md"
    >
      {content}
    </section>
  )
}
