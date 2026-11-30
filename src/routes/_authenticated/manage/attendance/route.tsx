import { useState } from 'react'
import { createFileRoute, Outlet } from '@tanstack/react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { requirePageAnyPermission } from '#/lib/auth/auth.functions'
import { useAttendanceRealtime } from '#/features/attendance/hooks/use-attendance-realtime'

export const Route = createFileRoute('/_authenticated/manage/attendance')({
  beforeLoad: () =>
    requirePageAnyPermission({
      data: {
        permissions: [
          'attendance.read.all',
          'attendance.read.team',
          'timesheets.review.team',
        ],
      },
    }),
  component: AttendanceLayout,
})
function AttendanceLayout() {
  const { actor } = Route.useRouteContext()
  return <AttendanceCache key={actor.id} actorId={actor.id} />
}
function AttendanceCache({ actorId }: { actorId: string }) {
  const [client] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={client}>
      <AttendanceRealtimeBridge actorId={actorId} />
      <Outlet />
    </QueryClientProvider>
  )
}
function AttendanceRealtimeBridge({ actorId }: { actorId: string }) {
  useAttendanceRealtime(actorId)
  return null
}
