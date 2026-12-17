import { IconLuggage } from '@tabler/icons-react'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { formatTripDates } from '../business-trips.presentation'
import type { CurrentBusinessTrip } from '../business-trips.types'

/**
 * Shown on the clock card on a person's trip day instead of the clock-in button (decision 18): the
 * day is paid as 8 hours automatically, so there is nothing to clock.
 */
export function BusinessTripClockBanner({
  trip,
  className,
}: {
  trip: CurrentBusinessTrip
  className?: string
}) {
  return (
    <Alert variant="info" className={className}>
      <IconLuggage aria-hidden="true" />
      <AlertTitle>დღეს მივლინებაში ხართ</AlertTitle>
      <AlertDescription className="flex flex-col gap-1">
        <span>სამუშაო საათები ავტომატურად ჩაითვლება.</span>
        <span className="text-caption">
          {trip.title}
          {trip.stopLabel ? ` · ${trip.stopLabel}` : ''} ·{' '}
          {formatTripDates(trip.startDate, trip.endDate)}
        </span>
      </AlertDescription>
    </Alert>
  )
}
