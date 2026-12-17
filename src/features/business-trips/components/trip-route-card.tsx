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
 * The stored drives of a trip (decision 19): distance, drive time and who gave them. OSRM and
 * Geoapify use OpenStreetMap data, credited beside them. HR can route everything again or correct
 * one drive by hand.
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
  const usesOpenStreetMap = trip.drives.some(
    (drive) => drive.source === 'osrm' || drive.source === 'geoapify',
  )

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
      <CardContent className="flex flex-col gap-3">
        <ul className="flex flex-col divide-y rounded-xl border">
          {trip.drives.map((drive) => (
            <li key={drive.id} className="flex flex-col gap-1.5 px-3 py-2.5">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-body">
                <span className="break-words">
                  {drivePointLabel(drive.fromLabel)}
                </span>
                <IconArrowRight
                  className="size-icon-sm shrink-0 text-muted-foreground"
                  aria-label="დან"
                />
                <span className="break-words">
                  {drivePointLabel(drive.toLabel)}
                </span>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <span className="tabular-nums">
                  {formatTripDistance(drive.meters)}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {formatTripDuration(drive.seconds)}
                </span>
                <Badge
                  variant={drive.source === 'manual' ? 'orange' : 'outline'}
                  title={drive.manualReason || undefined}
                >
                  {routeSourceLabels[drive.source]}
                </Badge>
                {editable ? (
                  <CorrectDriveDialog
                    tripId={trip.id}
                    revision={trip.revision}
                    drive={drive}
                  />
                ) : null}
              </div>
            </li>
          ))}
          {total ? (
            <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 bg-muted/40 px-3 py-2.5">
              <span className="text-label">სულ, დაბრუნების ჩათვლით</span>
              <span className="flex flex-wrap items-baseline gap-2">
                <span className="font-semibold tabular-nums">
                  {formatTripDistance(total.meters)}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatTripDuration(total.seconds)}
                </span>
              </span>
            </li>
          ) : null}
        </ul>
        {usesOpenStreetMap ? (
          <p className="text-caption">
            გზის მარშრუტი:{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2"
            >
              © OpenStreetMap
            </a>
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
