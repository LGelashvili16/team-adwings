import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { BusinessTripEditPage } from '#/features/business-trips/pages/business-trip-edit-page'
import { businessTripsContent } from '#/features/business-trips/business-trips.content'
import { requirePagePermission } from '#/lib/auth/auth.functions'
import { pageHead } from '#/lib/page-head'

const paramsSchema = z.object({
  tripId: z.uuid({ error: 'მივლინების იდენტიფიკატორი არასწორია.' }),
})

export const Route = createFileRoute(
  '/_authenticated/manage/business-trips/$tripId',
)({
  params: { parse: (params) => paramsSchema.parse(params) },
  beforeLoad: () =>
    requirePagePermission({ data: { permission: 'business_trips.manage' } }),
  // The trip title stays out of the document title: it can name a client or a place.
  head: () =>
    pageHead(
      businessTripsContent.edit.title,
      businessTripsContent.edit.description,
    ),
  component: BusinessTripEditRoute,
})

function BusinessTripEditRoute() {
  const { tripId } = Route.useParams()
  const { actor } = Route.useRouteContext()
  return <BusinessTripEditPage actorId={actor.id} tripId={tripId} />
}
