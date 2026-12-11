import { useQueryClient } from '@tanstack/react-query'
import { useRealtimeEvents } from '#/hooks/use-realtime-events'
import { notificationRealtimeSchema } from '#/features/notifications/notifications.schemas'
import { leaveKey } from '#/features/leave/leave.queries'
import { dayOffAllowanceKey } from '#/features/leave/day-off-allowance.queries'
import { ownScheduleOptions } from '#/features/scheduling/scheduling.queries'
import { attendanceKey } from '#/features/attendance/attendance.queries'
import { salaryKey } from '#/features/payroll/salary.queries'
import { myLivePayrollKey } from '#/features/payroll/attendance-payroll.queries'

/** Application composition refreshes open business screens without coupling shared transport to features. */
export function useBusinessNotificationRefresh(actorId: string) {
  const client = useQueryClient()
  useRealtimeEvents('notifications', (input) => {
    const parsed = notificationRealtimeSchema.safeParse(input)
    if (!parsed.success || parsed.data.recipientId !== actorId) return
    const { changed, notification } = parsed.data
    const kind = notification?.destination?.kind
    // A reconnect snapshot reconciles changes missed while this tab was offline.
    const snapshot = !changed
    if (snapshot || kind === 'payroll') {
      void client.invalidateQueries({
        queryKey: [...salaryKey(actorId), 'mine'],
      })
      // The live month on /payroll and the dashboard salary widget.
      void client.invalidateQueries({
        queryKey: myLivePayrollKey(actorId),
      })
    }
    if (snapshot || kind === 'attendance' || kind === 'attendance_clock') {
      void client.invalidateQueries({
        queryKey: ['my-attendance-sessions', actorId],
      })
      void client.invalidateQueries({
        queryKey: ['my-attendance-corrections', actorId],
      })
      void client.invalidateQueries({
        queryKey: ['company-attendance-users', actorId],
      })
      void client.invalidateQueries({
        queryKey: ['company-attendance-user', actorId],
      })
    }
    if (snapshot || kind === 'leave') {
      void client.invalidateQueries({ queryKey: [...leaveKey, actorId] })
      void client.invalidateQueries({
        queryKey: [...dayOffAllowanceKey, 'own', actorId],
      })
    }
    if (snapshot || kind === 'schedule')
      void client.invalidateQueries({
        queryKey: ownScheduleOptions(actorId).queryKey,
      })
    if (
      snapshot ||
      kind === 'attendance' ||
      kind === 'attendance_clock' ||
      kind === 'schedule' ||
      kind === 'leave'
    ) {
      void client.invalidateQueries({ queryKey: attendanceKey(actorId) })
      void client.invalidateQueries({
        queryKey: ['company-attendance-users', actorId],
      })
      void client.invalidateQueries({ queryKey: ['timesheets', actorId] })
      void client.invalidateQueries({
        queryKey: ['company-timesheets', actorId],
      })
    }
  })
}
