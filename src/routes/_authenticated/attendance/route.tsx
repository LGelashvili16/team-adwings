import { createFileRoute, Outlet } from '@tanstack/react-router'
import { AttendanceNavigation } from '#/features/attendance/components/attendance-navigation'
import { attendanceContent } from '#/features/attendance/attendance.content'

export const Route = createFileRoute('/_authenticated/attendance')({
  component: AttendanceLayout,
})

function AttendanceLayout() {
  return (
    <section className="flex min-w-0 flex-col gap-section-gap">
      <h1 className="text-page-title">{attendanceContent.attendance.title}</h1>
      <AttendanceNavigation>
        <Outlet />
      </AttendanceNavigation>
    </section>
  )
}
