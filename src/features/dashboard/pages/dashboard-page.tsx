import { AttendanceOverview } from '#/features/attendance/components/attendance-overview'
import { DashboardLeaveWidget } from '../components/dashboard-leave-widget'
import { DashboardSalaryWidget } from '../components/dashboard-salary-widget'

export function DashboardPage({
  actorId,
  actorName,
}: {
  actorId: string
  actorName: string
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
      />
    </section>
  )
}
