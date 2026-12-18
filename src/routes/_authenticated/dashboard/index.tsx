import { createFileRoute } from '@tanstack/react-router'
import { DashboardPage } from '#/features/dashboard/pages/dashboard-page'
import { dashboardContent } from '#/features/dashboard/dashboard.content'
import { gpsFleetBatteryPermissions } from '#/features/gps/gps.rules'
import { attendanceAttentionPermissions } from '#/features/attendance/attendance.rules'
import { hasEveryPermission } from '#/lib/authorization/permissions'
import { pageHead } from '#/lib/page-head'

export const Route = createFileRoute('/_authenticated/dashboard/')({
  head: () =>
    pageHead(
      dashboardContent.dashboard.title,
      dashboardContent.dashboard.description,
    ),
  component: DashboardRoute,
})

function DashboardRoute() {
  const { actor } = Route.useRouteContext()
  return (
    <DashboardPage
      actorId={actor.id}
      actorName={actor.name}
      // Tracker dispatchers see every tracker; everyone else sees trackers on their own open jobs.
      gpsBatteryAudience={
        hasEveryPermission(actor, gpsFleetBatteryPermissions) ? 'fleet' : 'crew'
      }
      attendanceAttention={hasEveryPermission(
        actor,
        attendanceAttentionPermissions,
      )}
    />
  )
}
