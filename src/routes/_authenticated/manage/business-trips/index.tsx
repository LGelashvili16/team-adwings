import { createFileRoute } from '@tanstack/react-router'
import { BusinessTripsPage } from '#/features/business-trips/pages/business-trips-page'
import { businessTripsContent } from '#/features/business-trips/business-trips.content'
import { businessTripSearchSchema } from '#/features/business-trips/business-trips.schemas'
import { requirePagePermission } from '#/lib/auth/auth.functions'
import { pageHead } from '#/lib/page-head'

export const Route = createFileRoute('/_authenticated/manage/business-trips/')({
  validateSearch: businessTripSearchSchema,
  beforeLoad: () =>
    requirePagePermission({ data: { permission: 'business_trips.manage' } }),
  head: () =>
    pageHead(
      businessTripsContent.list.title,
      businessTripsContent.list.description,
    ),
  component: BusinessTripsRoute,
})

function BusinessTripsRoute() {
  const search = Route.useSearch()
  const { actor } = Route.useRouteContext()
  const navigate = Route.useNavigate()
  return (
    <BusinessTripsPage
      actorId={actor.id}
      search={search}
      onChange={(next, replace) => void navigate({ search: next, replace })}
    />
  )
}
