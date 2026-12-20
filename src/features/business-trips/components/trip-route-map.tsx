import { useState } from 'react'
import {
  IconBuilding,
  IconFlag,
  IconMapPinPlus,
  IconMaximize,
  IconMinimize,
} from '@tabler/icons-react'
import { Map, MapMarker } from '#/components/ui/map'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
} from '#/components/ui/dropdown-menu'
import { cn } from '#/lib/utils'
import {
  FitMapToPoints,
  MAP_LONG_PRESS_MS,
  MapPointerPicker,
  TripRouteLayer,
  TripStartMarker,
  TripStopMarker,
} from './trip-map-layers'
import { TripPlaceSearch } from './trip-place-search'
import { useTripRoute } from './trip-route-preview'
import { TripRouteSheet } from './trip-route-sheet'
import type { MapPointerPoint } from './trip-map-layers'
import type { FoundPlace } from './trip-place-search'
import type { TripRouteChoice } from './trip-route-sheet'
import type { RefObject } from 'react'

type Point = { latitude: number; longitude: number }

const GEORGIA_CENTER: [number, number] = [43.4, 42.1]

/**
 * One leg drawn on the map once its route is back: the road line, or a dashed straight line when
 * only the distance and time are known. Nothing is drawn while it loads, so a straight guess never
 * shows before the real route.
 */
function TripLegLine({
  actorId,
  from,
  to,
}: {
  actorId: string
  from: Point
  to: Point
}) {
  const route = useTripRoute(actorId, from, to)
  if (route.isPending) return null
  return (
    <TripRouteLayer
      lines={[
        route.data?.line
          ? { coordinates: route.data.line, estimate: false }
          : {
              coordinates: [
                [from.longitude, from.latitude],
                [to.longitude, to.latitude],
              ],
              estimate: true,
            },
      ]}
    />
  )
}

/** The place being picked on the map, and where its previewed route starts. */
export type TripMapDraft = {
  place: Point | null
  from: Point | null
  /** The stop being moved; it is drawn as the draft instead of at its saved place. */
  editingIndex: number | null
  /** True while the trip's own start is being picked. */
  start: boolean
}

/**
 * The whole trip on one map, where places are also picked: a search bar on top, a click anywhere
 * to drop a pin, and a right click or a two second press for the place menu (add a stop here, start
 * the trip here, or start from the office). It shows the start, the numbered stops and every leg in
 * order, out and back (decision 19), with a route sheet at the bottom. The place being picked is
 * highlighted with its route from the chosen start, and the camera follows it; otherwise the
 * camera shows the whole route.
 */
export function TripRouteMap({
  actorId,
  start,
  stops,
  draft,
  disabled,
  searchRef,
  canAdd,
  officeSet,
  routeChoice,
  expanded,
  onExpandedChange,
  onPick,
  onSetStart,
  onOfficeStart,
}: {
  actorId: string
  start: (Point & { custom: boolean }) | null
  stops: ReadonlyArray<Point & { label: string }>
  draft: TripMapDraft | null
  disabled: boolean
  searchRef: RefObject<HTMLInputElement | null>
  /** False once the trip has the most stops it may have. */
  canAdd: boolean
  officeSet: boolean
  /** Where the drive to the place being picked starts, for the route sheet. */
  routeChoice: TripRouteChoice | null
  /** The map is open almost full screen. */
  expanded: boolean
  onExpandedChange: (expanded: boolean) => void
  /** A search result (with its name) or a map click (without one). */
  onPick: (place: Point & { label?: string }) => void
  /** The menu's "start here" on a map point. */
  onSetStart: (place: Point) => void
  /** The menu's "start from the office". */
  onOfficeStart: () => void
}) {
  // The last point stays while the menu closes, so its closing animation can finish.
  const [menu, setMenu] = useState<{
    point: MapPointerPoint | null
    open: boolean
  }>({ point: null, open: false })
  const [held, setHeld] = useState<{ x: number; y: number } | null>(null)
  const shownStart = draft?.start && draft.place ? null : start
  const shownStops = stops.filter((_, index) => index !== draft?.editingIndex)
  const points: Point[] = [...(shownStart ? [shownStart] : []), ...shownStops]
  const legs: Array<readonly [Point, Point]> = []
  // The drive back to the start closes the list whenever the start is shown with stops.
  const returnLeg =
    draft?.editingIndex == null && shownStart !== null && shownStops.length > 0
  if (draft?.editingIndex == null) {
    for (let index = 1; index < points.length; index++)
      legs.push([points[index - 1], points[index]])
    if (shownStart && returnLeg)
      legs.push([points[points.length - 1], shownStart])
  }
  const focus = draft?.place
    ? [...(draft.from ? [draft.from] : []), draft.place]
    : points

  return (
    <div
      className={cn(
        'relative flex min-w-0 flex-col gap-2',
        expanded && 'h-full',
      )}
    >
      <div
        className={cn(
          'relative overflow-hidden rounded-xl border',
          expanded ? 'min-h-64 flex-1 md:min-h-80' : 'h-72 md:h-80 xl:h-96',
        )}
      >
        <Map
          label="მივლინების მარშრუტის რუკა"
          center={GEORGIA_CENTER}
          zoom={6.5}
        >
          {!disabled ? (
            <MapPointerPicker
              onPick={(place) => {
                if (canAdd || draft) onPick(place)
              }}
              onMenu={(point) => setMenu({ point, open: true })}
              onHold={setHeld}
            />
          ) : null}
          {legs.map(([from, to], index) => (
            <TripLegLine
              key={`${index}:${from.latitude},${from.longitude}>${to.latitude},${to.longitude}`}
              actorId={actorId}
              from={from}
              to={to}
            />
          ))}
          {draft?.place && draft.from ? (
            <TripLegLine actorId={actorId} from={draft.from} to={draft.place} />
          ) : null}
          {shownStart ? (
            <MapMarker
              longitude={shownStart.longitude}
              latitude={shownStart.latitude}
            >
              <TripStartMarker custom={shownStart.custom} />
            </MapMarker>
          ) : null}
          {stops.map((stop, index) =>
            index === draft?.editingIndex ? null : (
              <MapMarker
                key={`${index}:${stop.latitude},${stop.longitude}`}
                longitude={stop.longitude}
                latitude={stop.latitude}
                priority={index + 1}
              >
                <TripStopMarker
                  number={index + 1}
                  label={`${index + 1}. ${stop.label}`}
                />
              </MapMarker>
            ),
          )}
          {draft?.place ? (
            <MapMarker
              longitude={draft.place.longitude}
              latitude={draft.place.latitude}
              elevated
            >
              {draft.start ? (
                <TripStartMarker custom />
              ) : (
                <TripStopMarker number={null} active label="მოსანიშნი ადგილი" />
              )}
            </MapMarker>
          ) : null}
          <FitMapToPoints points={focus} />
        </Map>
        <div className="absolute inset-x-2 top-2 z-10 flex items-start gap-2">
          <Button
            type="button"
            variant="outline-solid"
            depth="raised"
            size="icon"
            className="shrink-0"
            aria-label={expanded ? 'რუკის დახურვა' : 'რუკის გაშლა'}
            title={expanded ? 'დახურვა' : 'გაშლა'}
            onClick={() => onExpandedChange(!expanded)}
          >
            {expanded ? (
              <IconMinimize aria-hidden="true" />
            ) : (
              <IconMaximize aria-hidden="true" />
            )}
          </Button>
          <div className="min-w-0 flex-1 sm:max-w-sm">
            <TripPlaceSearch
              actorId={actorId}
              inputRef={searchRef}
              disabled={disabled}
              onPick={(place: FoundPlace) => onPick(place)}
            />
          </div>
        </div>
        {held ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 48 48"
            className="pointer-events-none absolute z-10 size-12 -translate-x-1/2 -translate-y-1/2 text-primary"
            style={{ left: held.x, top: held.y }}
          >
            <circle cx="24" cy="24" r="20" className="fill-primary/15" />
            <circle
              cx="24"
              cy="24"
              r="20"
              pathLength={100}
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray="100"
              transform="rotate(-90 24 24)"
              className="motion-reduce:[animation:none]"
              style={{
                animation: `map-hold-ring ${MAP_LONG_PRESS_MS}ms linear forwards`,
              }}
            />
          </svg>
        ) : null}
        <DropdownMenu
          open={menu.open}
          onOpenChange={(open) => setMenu((current) => ({ ...current, open }))}
        >
          {menu.point ? (
            <DropdownMenuContent
              anchor={{
                getBoundingClientRect: () =>
                  DOMRect.fromRect({
                    x: menu.point?.clientX ?? 0,
                    y: menu.point?.clientY ?? 0,
                  }),
              }}
              className="w-auto min-w-56"
            >
              <DropdownMenuItem
                disabled={!canAdd && !draft}
                onClick={() => {
                  if (menu.point) onPick(menu.point)
                }}
              >
                <IconMapPinPlus aria-hidden="true" />
                {draft && !draft.start ? 'ადგილი აქ' : 'ადგილის დამატება აქ'}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (menu.point) onSetStart(menu.point)
                }}
              >
                <IconFlag aria-hidden="true" />
                გასვლის ადგილად დაყენება
              </DropdownMenuItem>
              {officeSet && start?.custom ? (
                <DropdownMenuItem onClick={onOfficeStart}>
                  <IconBuilding aria-hidden="true" />
                  ოფისიდან გასვლა
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          ) : null}
        </DropdownMenu>
      </div>
      <TripRouteSheet
        actorId={actorId}
        legs={legs}
        returnLeg={returnLeg}
        draftPlace={draft?.place ?? null}
        choice={draft && !draft.start ? routeChoice : null}
        disabled={disabled}
      />
    </div>
  )
}
