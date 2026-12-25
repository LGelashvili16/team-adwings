import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconArrowRight, IconRefresh, IconRoute } from '@tabler/icons-react'
import { cn } from 'cn'
import { toast } from 'sonner'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { Spinner } from '#/components/ui/spinner'
import { recalculateBusinessTripFn } from '../business-trips.functions'
import { businessTripsKey } from '../business-trips.queries'
import {
  drivePointLabel,
  formatTripDistance,
  formatTripDuration,
  routeSourceLabels,
} from '../business-trips.presentation'
import { fullRouteTotal } from '../business-trips.rules'
import { CorrectDriveDialog } from './correct-drive-dialog'
import type { BusinessTripDetail } from '../business-trips.types'

const FAILED = 'მარშრუტი ვერ გადაითვალა. სცადეთ ხელახლა.'

/**
 * The stored drives of a trip (decision 19): the whole journey's distance and drive time on top,
 * then each drive in order with who gave its numbers. OpenStreetMap is credited by the route map
 * on the same page. HR can route everything again or correct one drive by hand.
 */
export function TripRouteCard({ trip }: { trip: BusinessTripDetail }) {
  const client = useQueryClient()
  const editable = trip.status === 'active' && !trip.ownTrip
  const recalculate = useMutation({
    mutationFn: () =>
      recalculateBusinessTripFn({
        data: { tripId: trip.id, revision: trip.revision },
      }),
    retry: false,
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success('მარშრუტი გადაითვალა.')
      await client.invalidateQueries({ queryKey: businessTripsKey })
    },
    onError: () => toast.error(FAILED),
  })
  // The stored drives, corrections included, are what payroll pays; the map's total is a fresh
  // preview and can differ after a correction.
  const total = fullRouteTotal(trip, trip.stops, trip.drives)

  return (
    <Card className="shadow-card">
      <CardHeader className="max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:justify-between max-sm:gap-x-3 max-sm:gap-y-2">
        <CardTitle className="flex items-center gap-2 text-card-title">
          <IconRoute
            className="size-icon-md text-muted-foreground"
            aria-hidden="true"
          />
          მარშრუტი
        </CardTitle>
        {editable ? (
          <CardAction>
            <Button
              type="button"
              size="sm"
              variant="outline"
              depth="raised"
              disabled={recalculate.isPending}
              aria-busy={recalculate.isPending}
              onClick={() => recalculate.mutate()}
            >
              {recalculate.isPending ? (
                <Spinner aria-hidden="true" data-icon="inline-start" />
              ) : (
                <IconRefresh data-icon="inline-start" aria-hidden="true" />
              )}
              მარშრუტის გადათვლა
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {total ? (
          <section
            aria-label="სულ, დაბრუნების ჩათვლით"
            className="flex flex-col gap-3 rounded-xl bg-muted/50 p-3.5 sm:p-4"
          >
            <span className="text-caption">
              სულ, დაბრუნების ჩათვლით · {trip.drives.length} მონაკვეთი
            </span>
            <dl className="flex flex-wrap gap-x-6 gap-y-3 sm:gap-x-8">
              <div className="flex flex-col gap-0.5">
                <dt className="text-caption">მანძილი</dt>
                <dd className="text-metric whitespace-nowrap">
                  {formatTripDistance(total.meters)}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-caption">გზაში</dt>
                <dd className="text-metric whitespace-nowrap">
                  {formatTripDuration(total.seconds)}
                </dd>
              </div>
            </dl>
          </section>
        ) : null}
        <ol
          aria-label="მონაკვეთები"
          className="@container flex flex-col divide-y overflow-hidden rounded-xl border bg-card"
        >
          {trip.drives.map((drive, index) => {
            const sourceBadge = (
              <Badge
                variant={drive.source === 'manual' ? 'orange' : 'outline'}
                className="h-auto min-h-5 max-w-full shrink-0 whitespace-normal py-0.5 text-left leading-snug"
              >
                {routeSourceLabels[drive.source]}
              </Badge>
            )
            return (
              <li
                key={drive.id}
                className={cn(
                  'grid items-start gap-x-3 gap-y-2 px-3.5 py-3 @md:items-center @md:px-4',
                  editable
                    ? 'grid-cols-[auto_minmax(0,1fr)_auto] @md:grid-cols-[auto_minmax(0,1fr)_auto_auto]'
                    : 'grid-cols-[auto_minmax(0,1fr)] @md:grid-cols-[auto_minmax(0,1fr)_auto]',
                )}
              >
                {/* The drive's place in the journey, like a step in turn-by-turn directions. */}
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground tabular-nums @md:size-8"
                >
                  {index + 1}
                </span>
                <div className="flex min-w-0 flex-col gap-1 pt-0.5 @md:pt-0">
                  <span className="leading-snug font-medium break-words">
                    <span>{drivePointLabel(drive.fromLabel)}</span>
                    <span className="mx-1.5 inline-flex align-middle text-muted-foreground">
                      <IconArrowRight
                        className="size-icon-sm"
                        aria-hidden="true"
                      />
                      <span className="sr-only"> - </span>
                    </span>
                    <span>{drivePointLabel(drive.toLabel)}</span>
                  </span>
                  <div className="hidden min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @md:flex">
                    {sourceBadge}
                    {/* A correction's reason is shown, not hidden in a tooltip, so HR sees why at a glance. */}
                    {drive.manualReason ? (
                      <span className="text-caption break-words">
                        {drive.manualReason}
                      </span>
                    ) : null}
                  </div>
                </div>
                {editable ? (
                  <div className="col-start-3 row-start-1 @md:col-start-4">
                    <CorrectDriveDialog
                      tripId={trip.id}
                      revision={trip.revision}
                      drive={drive}
                    />
                  </div>
                ) : null}
                <div
                  className={cn(
                    'col-start-2 flex flex-col gap-1.5 @md:col-span-1 @md:col-start-3 @md:row-start-1 @md:items-end @md:gap-0.5',
                    editable && 'col-span-2',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 @md:flex-col @md:items-end @md:gap-0.5">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 @md:flex-col @md:items-end @md:gap-0.5">
                      <span className="font-semibold whitespace-nowrap tabular-nums">
                        {formatTripDistance(drive.meters)}
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-caption @md:hidden"
                      >
                        ·
                      </span>
                      <span className="text-caption whitespace-nowrap tabular-nums">
                        {formatTripDuration(drive.seconds)}
                      </span>
                    </div>
                    <div className="min-w-0 @md:hidden">{sourceBadge}</div>
                  </div>
                  {drive.manualReason ? (
                    <p className="text-caption break-words @md:hidden">
                      {drive.manualReason}
                    </p>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
