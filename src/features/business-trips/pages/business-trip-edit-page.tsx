import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { IconArrowLeft } from '@tabler/icons-react'
import { LoadErrorAlert } from '#/components/common/load-error-alert'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import {
  businessTripDefaultsQuery,
  businessTripQuery,
} from '../business-trips.queries'
import { dailyAllowanceInput } from '../business-trips.schemas'
import {
  businessTripStatusLabels,
  businessTripStatusVariants,
  formatTripDates,
} from '../business-trips.presentation'
import { BusinessTripForm } from '../components/business-trip-form'
import { CancelBusinessTripDialog } from '../components/cancel-business-trip-dialog'
import { TripHistoryCard } from '../components/trip-history-card'
import { TripRouteCard } from '../components/trip-route-card'

/** `/manage/business-trips/$tripId`: edit a trip, see its route and history, or cancel it. */
export function BusinessTripEditPage({
  actorId,
  tripId,
}: {
  actorId: string
  tripId: string
}) {
  const query = useQuery(businessTripQuery(actorId, tripId))
  // The current office, in case HR switches a custom start back to it.
  const defaults = useQuery(businessTripDefaultsQuery(actorId))
  const trip = query.data
  // The server refuses changes to one's own trip; the page shows it without controls.
  const editable = trip?.status === 'active' && !trip.ownTrip

  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <header className="flex flex-col gap-group-gap">
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          nativeButton={false}
          render={<Link to="/manage/business-trips" />}
        >
          <IconArrowLeft data-icon="inline-start" aria-hidden="true" />
          მივლინებები
        </Button>
        <div className="flex flex-col gap-group-gap sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-page-title break-words">
                {trip?.title ?? 'მივლინება'}
              </h1>
              {trip ? (
                <Badge variant={businessTripStatusVariants[trip.status]}>
                  {businessTripStatusLabels[trip.status]}
                </Badge>
              ) : null}
            </div>
            {trip ? (
              <p className="text-caption tabular-nums">
                {formatTripDates(trip.startDate, trip.endDate)}
              </p>
            ) : null}
          </div>
          {trip && editable ? (
            <CancelBusinessTripDialog
              tripId={trip.id}
              revision={trip.revision}
              title={trip.title}
            />
          ) : null}
        </div>
      </header>

      {query.isPending ? (
        <div
          role="status"
          aria-busy="true"
          className="flex flex-col gap-section-gap"
        >
          <span className="sr-only">მივლინება იტვირთება</span>
          {[0, 1, 2].map((block) => (
            <Skeleton
              key={block}
              aria-hidden="true"
              className="h-48 w-full rounded-2xl motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : query.isError ? (
        <LoadErrorAlert
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        >
          {/* The server's message is a safe Georgian sentence, such as a missing trip. */}
          {query.error.message}
        </LoadErrorAlert>
      ) : !trip ? null : (
        <div className="flex min-w-0 flex-col gap-section-gap">
          <div className="flex min-w-0 flex-col gap-section-gap">
            {trip.status === 'cancelled' ? (
              <Alert>
                <AlertTitle>მივლინება გაუქმებულია</AlertTitle>
                <AlertDescription>{trip.cancelReason}</AlertDescription>
              </Alert>
            ) : trip.ownTrip ? (
              <Alert>
                <AlertTitle>ეს თქვენი მივლინებაა</AlertTitle>
                <AlertDescription>
                  საკუთარი მივლინების შეცვლა ან გაუქმება შეუძლებელია. მიმართეთ
                  სხვა მენეჯერს.
                </AlertDescription>
              </Alert>
            ) : null}
            <BusinessTripForm
              // A saved change bumps the revision and reloads the form from the server.
              key={trip.revision}
              actorId={actorId}
              tripId={trip.id}
              revision={trip.revision}
              readOnly={!editable}
              canPreviewPay={defaults.data?.canPreviewPay ?? false}
              initial={{
                title: trip.title,
                startDate: trip.startDate,
                endDate: trip.endDate,
                dailyAllowance: dailyAllowanceInput(trip.dailyAllowanceMinor),
                origin:
                  trip.origin.kind === 'custom' && trip.origin.label
                    ? {
                        kind: 'custom',
                        label: trip.origin.label,
                        latitude: trip.origin.latitude,
                        longitude: trip.origin.longitude,
                      }
                    : { kind: 'office' },
                stops: trip.stops.map((stop) => ({ ...stop })),
                members: trip.members.map((member) => ({
                  employeeId: member.employeeId,
                  startDate: member.startDate,
                  endDate: member.endDate,
                })),
              }}
              initialNames={Object.fromEntries(
                trip.members.map((member) => [
                  member.employeeId,
                  member.fullName,
                ]),
              )}
              // An office trip keeps the office point it was saved with (decision 13).
              office={
                trip.origin.kind === 'office'
                  ? {
                      latitude: trip.origin.latitude,
                      longitude: trip.origin.longitude,
                    }
                  : (defaults.data?.office ?? null)
              }
              onSaved={() => undefined}
            >
              <div className="grid min-w-0 gap-section-gap lg:grid-cols-2 lg:items-start">
                <TripRouteCard trip={trip} />
                <TripHistoryCard
                  history={trip.history}
                  timezone={trip.timezone}
                />
              </div>
            </BusinessTripForm>
          </div>
        </div>
      )}
    </section>
  )
}
