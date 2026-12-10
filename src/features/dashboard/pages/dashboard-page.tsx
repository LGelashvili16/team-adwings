import { AttendanceOverview } from '#/features/attendance/components/attendance-overview'
import {
  DashboardCrewGpsBatteryWidget,
  DashboardGpsBatteryWidget,
} from '../components/dashboard-gps-battery-widget'
import type { GpsBatteryAudience } from '../components/dashboard-gps-battery-widget'
import { DashboardLeaveWidget } from '../components/dashboard-leave-widget'
import { DashboardSalaryWidget } from '../components/dashboard-salary-widget'

export function DashboardPage({
  actorId,
  actorName,
  gpsBatteryAudience,
}: {
  actorId: string
  actorName: string
  /** UX choice only; each server function scopes or authorizes its own read. */
  gpsBatteryAudience: GpsBatteryAudience
}) {
  return (
    <section className="flex flex-col gap-section-gap">
      <AttendanceOverview
        key={actorId}
        actorId={actorId}
        dashboardLayout
        greetingName={actorName}
        topRightWidget={<DashboardLeaveWidget actorId={actorId} />}
        bottomRightWidget={<DashboardSalaryWidget actorId={actorId} />}
        alertWidget={
          gpsBatteryAudience === 'fleet' ? (
            <DashboardGpsBatteryWidget actorId={actorId} />
          ) : (
            <DashboardCrewGpsBatteryWidget actorId={actorId} />
          )
        }
      />
    </section>
  )
}
