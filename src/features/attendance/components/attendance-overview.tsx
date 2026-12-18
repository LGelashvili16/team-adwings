import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query'
import { MotionConfig, motion, useReducedMotion } from 'motion/react'
import { toast } from 'sonner'
import { IconWifiOff } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import {
  LoadErrorAlert,
  PageReloadButton,
} from '#/components/common/load-error-alert'
import { isTransientRequestError } from '#/lib/query/transient-request-error'
import { attendanceOptions } from '../attendance.queries'
import { AttendanceClock } from './attendance-clock'
import { RecentAttendance } from './recent-attendance'
import { useBusinessNotificationRefresh } from '#/hooks/use-business-notification-refresh'
import { useDeviceCacheRealtime } from '#/features/attendance-security/hooks/use-device-realtime'
import { TodayCalendarWidget } from './today-calendar-widget'
import { DailyGoalWidget } from './daily-goal-widget'
import { cn } from '#/lib/utils'
import { TimeGreeting } from '#/components/common/time-greeting'
import { AttendanceScheduleWidget } from './attendance-schedule-widget'
import { AttendanceWeeklyWidget } from './attendance-weekly-widget'
import { ApprovedLeaveNotice } from './approved-leave-notice'

import {
  AttendanceOverviewSkeleton,
  dashboardGrid,
  dashboardClock,
  dashboardSummary,
} from './attendance-overview-skeleton'

export function AttendanceOverview({
  actorId,
  dashboardLayout = false,
  greetingName,
  topRightWidget,
  bottomRightWidget,
  alertWidget,
}: {
  actorId: string
  dashboardLayout?: boolean
  greetingName?: string
  topRightWidget?: ReactNode
  bottomRightWidget?: ReactNode
  /** Full-width dashboard slot below the summary grid. */
  alertWidget?: ReactNode
}) {
  // Keep this employee cache scoped to the mounted private page, including across account changes.
  const [client] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={client}>
      <OverviewContent
        actorId={actorId}
        dashboardLayout={dashboardLayout}
        greetingName={greetingName}
        topRightWidget={topRightWidget}
        bottomRightWidget={bottomRightWidget}
        alertWidget={alertWidget}
      />
    </QueryClientProvider>
  )
}

function OverviewContent({
  actorId,
  dashboardLayout,
  greetingName,
  topRightWidget,
  bottomRightWidget,
  alertWidget,
}: {
  actorId: string
  dashboardLayout: boolean
  greetingName?: string
  topRightWidget?: ReactNode
  bottomRightWidget?: ReactNode
  alertWidget?: ReactNode
}) {
  const query = useQuery(attendanceOptions(actorId))
  useBusinessNotificationRefresh(actorId)
  useDeviceCacheRealtime(actorId)
  const reducedMotion = useReducedMotion()
  const heading =
    greetingName === undefined ? null : (
      <TimeGreeting
        name={greetingName}
        clock={
          query.data?.ok
            ? {
                instant: query.data.value.serverNow,
                timezone: query.data.value.workday.timezone,
              }
            : undefined
        }
      />
    )
  if (query.isPending)
    return (
      <AttendanceOverviewSkeleton
        dashboardLayout={dashboardLayout}
        heading={heading}
      />
    )
  const result = query.data
  async function refresh() {
    const response = await query.refetch().catch(() => null)
    if (response?.data?.ok && !response.isError)
      toast.success('დასწრების მონაცემები განახლებულია.')
    else toast.error('დასწრების განახლება ვერ მოხერხდა. სცადეთ ხელახლა.')
  }
  // A failed background refetch keeps the last good overview in `data`. Replacing the
  // whole dashboard with an error then would hide valid data after a brief network
  // drop, for example when a backgrounded tab or a waking phone refetches on focus.
  if (!result?.ok)
    return (
      <div className="flex flex-col items-start gap-4">
        {heading}
        <LoadErrorAlert
          onRetry={() => void refresh()}
          retrying={query.isFetching}
        >
          {result
            ? result.message
            : isTransientRequestError(query.error)
              ? 'სერვერთან კავშირი ვერ დამყარდა. შეამოწმეთ ინტერნეტთან კავშირი და სცადეთ ხელახლა.'
              : 'დასწრების ჩატვირთვა ვერ მოხერხდა. გადაამოწმეთ წვდომა.'}
        </LoadErrorAlert>
      </div>
    )
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reducedMotion ? 0 : 0.2 }}
        className={cn(
          'flex flex-col',
          dashboardLayout ? 'gap-group-gap' : 'gap-section-gap',
        )}
      >
        {heading ? <div className="mb-1 md:mb-2">{heading}</div> : null}
        {query.isError ? <StaleOverviewNotice /> : null}
        {result.value.approvedLeave ? (
          <ApprovedLeaveNotice leave={result.value.approvedLeave} />
        ) : null}
        <div
          className={cn(
            'grid gap-group-gap',
            dashboardLayout ? dashboardGrid : '',
          )}
        >
          <div className={cn('min-w-0', dashboardLayout ? dashboardClock : '')}>
            <AttendanceClock
              overview={result.value}
              actorId={actorId}
              compact={dashboardLayout}
              workLog={!dashboardLayout}
            />
          </div>
          {dashboardLayout ? (
            <>
              <div className="min-w-0">
                <TodayCalendarWidget
                  date={result.value.workday.date}
                  timezone={result.value.workday.timezone}
                />
              </div>
              <div className="min-w-0">
                {topRightWidget ?? (
                  <AttendanceScheduleWidget
                    workday={result.value.workday}
                    approvedLeave={result.value.approvedLeave}
                    businessTrip={result.value.businessTrip}
                    compact
                  />
                )}
              </div>
              <div className={dashboardSummary}>
                <AttendanceWeeklyWidget overview={result.value} />
              </div>
              <div className={dashboardSummary}>
                {bottomRightWidget ?? (
                  <DailyGoalWidget overview={result.value} />
                )}
              </div>
            </>
          ) : null}
        </div>
        {/* The dashboard's weekly card covers the recent days and links to the full history, so
            the recent-attendance table stays on the attendance page only. */}
        {dashboardLayout ? (
          alertWidget
        ) : (
          <RecentAttendance overview={result.value} />
        )}
      </motion.div>
    </MotionConfig>
  )
}

/** Shown above still-visible data while background refreshes keep failing. */
function StaleOverviewNotice() {
  return (
    <Alert variant="warning" role="status">
      <IconWifiOff aria-hidden="true" />
      <AlertDescription className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span>
          მონაცემები ვერ განახლდა. ნაჩვენებია ბოლოს ჩატვირთული ინფორმაცია.
        </span>
        <PageReloadButton />
      </AlertDescription>
    </Alert>
  )
}
