import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconArrowRight, IconRefresh, IconRoute } from '@tabler/icons-react'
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
  const editable = trip.status === 'active'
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
      <CardHeader>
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
            className="flex flex-col gap-3 rounded-xl bg-muted/50 p-4"
          >
            <span className="text-caption">
              სულ, დაბრუნების ჩათვლით · {trip.drives.length} მონაკვეთი
            </span>
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
              <div className="flex flex-col gap-0.5">
                <dt className="text-caption">მანძილი</dt>
                <dd className="text-metric">
                  {formatTripDistance(total.meters)}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-caption">გზაში</dt>
                <dd className="text-metric">
                  {formatTripDuration(total.seconds)}
                </dd>
              </div>
            </dl>
          </section>
        ) : null}
        <ol
          aria-label="მონაკვეთები"
          className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card"
        >
          {trip.drives.map((drive, index) => (
            <li key={drive.id} className="flex items-center gap-3 px-4 py-3">
              {/* The drive's place in the journey, like a step in turn-by-turn directions. */}
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground tabular-nums"
              >
                {index + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 font-medium">
                  <span className="break-words">
                    {drivePointLabel(drive.fromLabel)}
                  </span>
                  <IconArrowRight
                    className="size-icon-sm shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="sr-only">-</span>
                  <span className="break-words">
                    {drivePointLabel(drive.toLabel)}
                  </span>
                </span>
                <span className="flex min-w-0 items-center gap-2">
                  <Badge
                    variant={drive.source === 'manual' ? 'orange' : 'outline'}
                    className="shrink-0"
                  >
                    {routeSourceLabels[drive.source]}
                  </Badge>
                  {/* A correction's reason is shown, not hidden in a tooltip, so HR sees why at a glance. */}
                  {drive.manualReason ? (
                    <span
                      className="truncate text-caption"
                      title={drive.manualReason}
                    >
                      {drive.manualReason}
                    </span>
                  ) : null}
                </span>
              </div>
              <span className="flex shrink-0 flex-col items-end gap-0.5">
                <span className="font-semibold tabular-nums">
                  {formatTripDistance(drive.meters)}
                </span>
                <span className="text-caption tabular-nums">
                  {formatTripDuration(drive.seconds)}
                </span>
              </span>
              {editable ? (
                <CorrectDriveDialog
                  tripId={trip.id}
                  revision={trip.revision}
                  drive={drive}
                />
              ) : null}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
