import { createFileRoute } from '@tanstack/react-router'
import { BusinessTripCreatePage } from '#/features/business-trips/pages/business-trip-create-page'
import { businessTripsContent } from '#/features/business-trips/business-trips.content'
import { requirePagePermission } from '#/lib/auth/auth.functions'
import { pageHead } from '#/lib/page-head'

export const Route = createFileRoute(
  '/_authenticated/manage/business-trips/new',
)({
  beforeLoad: () =>
    requirePagePermission({ data: { permission: 'business_trips.manage' } }),
  head: () =>
    pageHead(
      businessTripsContent.create.title,
      businessTripsContent.create.description,
    ),
  component: BusinessTripCreateRoute,
})

function BusinessTripCreateRoute() {
  const { actor } = Route.useRouteContext()
  return <BusinessTripCreatePage actorId={actor.id} />
}
