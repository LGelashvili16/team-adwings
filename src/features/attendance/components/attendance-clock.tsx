import { useCallback, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { deviceStatusOptions } from '#/features/attendance-security/attendance-security.queries'
import { CurrentDeviceSetup } from '#/features/attendance-security/components/current-device-setup'
import {
  IconCirclePause,
  IconCirclePlay,
  IconClock,
  IconClockPause,
  IconLock,
  IconWifiOff,
} from '@tabler/icons-react'
import { workLocationLabel } from '#/features/scheduling/scheduling.content'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { Alert, AlertDescription, AlertTitle } from '#/components/ui/alert'
import { PageReloadButton } from '#/components/common/load-error-alert'
import { AttendanceDeviationBadges } from './attendance-deviation-badges'
import { useModal } from '#/hooks/use-modal'
import { formatGeorgianDate } from '#/lib/date-format'
import { FinishWorkConfirmation } from './finish-work-confirmation'
import { StartNonworkingDayConfirmation } from './start-nonworking-day-confirmation'
import { ChartStatFlow } from '#/components/charts/chart-stat-flow'
import { useAttendanceActions } from '../hooks/use-attendance-actions'
import { useElapsedSeconds } from '../hooks/use-elapsed-seconds'
import {
  elapsedSeconds,
  formatAttendanceDateTime,
  formatAttendanceTime,
  formatWorkedTime,
  needsSessionReview,
} from '../attendance.rules'
import type { AttendanceOverview } from '../attendance.types'
import {
  attendanceStatus,
  formatAttendanceDate,
  workDurationStatus,
} from '../attendance.presentation'
import { cn } from '#/lib/utils'
import { AttendanceClockPattern } from './attendance-clock-pattern'
import { WorkCurrent } from './work-current'
import { AttendanceGpsZonePanel } from './attendance-gps-zone-panel'
import { workDuringLeaveTitles } from '#/features/leave/leave.presentation'
import { ownCurrentBusinessTripQuery } from '#/features/business-trips/business-trips.queries'
import { BusinessTripClockBanner } from '#/features/business-trips/components/business-trip-clock-banner'
import { RestPeriodNotice } from './rest-period-notice'

const digitFormat = { minimumIntegerDigits: 2, maximumFractionDigits: 0 }

export function AttendanceClock({
  overview,
  actorId,
  compact = false,
  workLog = false,
}: {
  overview: AttendanceOverview
  actorId: string
  compact?: boolean
  workLog?: boolean
}) {
  const action = useAttendanceActions(actorId, overview)
  const security = useQuery(deviceStatusOptions(actorId))
  const deviceStatus = security.data?.ok ? security.data.value : null
  const setupRequired = Boolean(
    deviceStatus &&
    ((deviceStatus.browserApprovalRequired &&
      deviceStatus.currentDevice?.state !== 'approved') ||
      (deviceStatus.passkeyRequired &&
        (deviceStatus.currentDevice?.state !== 'approved' ||
          !deviceStatus.currentDevice.hasPasskey))),
  )
  // The server decides with the same rule the punch enforces; the client never checks IPs.
  const networkBlocked = deviceStatus?.clockNetworkAllowed === false
  const { openModal } = useModal()
  const submitting = useRef(false)
  const sampleReceivedAt = useRef<number | null>(null)
  const recordClockStart = useCallback((startedAt: number) => {
    sampleReceivedAt.current = startedAt
  }, [])
  const open = overview.openSession
  // On a business trip day the day is paid as 8 hours, so clock-in gives way to a banner
  // (decision 18). An open session can still be finished.
  const tripQuery = useQuery(ownCurrentBusinessTripQuery(actorId))
  const trip = open ? null : (tripQuery.data ?? null)
  // The server rejects clock-in too; the disabled button and notice explain why up front.
  const clockBlock = open ? null : overview.clockBlock
  const nightLock = open ? null : overview.nightLock
  // The evening rest period replaces the start button until it ends; the server refuses too.
  const restPeriod = open ? null : overview.restPeriod
  const restDayBlocked =
    !open &&
    overview.workday.kind === 'day_off' &&
    !overview.restDayClockInAllowed
  const status = attendanceStatus(overview)
  const oldSession = open !== null && open.workDate !== overview.workday.date
  const activeDay = oldSession
    ? overview.recent.find((day) => day.date === open.workDate)
    : overview.today
  const needsReview =
    open !== null &&
    needsSessionReview(open.startedAt, overview.serverNow, open.maxOpenHours)
  const firstIn = activeDay?.firstIn ?? open?.startedAt
  const initialSeconds = oldSession
    ? (activeDay?.seconds ?? elapsedSeconds(open.startedAt, overview.serverNow))
    : (overview.today?.seconds ?? 0)

  return (
    <Card
      className={cn(
        'h-full rounded-2xl [--card-spacing:--spacing(4)] md:[--card-spacing:--spacing(5)]',
        !compact && 'md:[--card-spacing:--spacing(6)]',
      )}
    >
      <CardHeader className="flex flex-wrap items-center justify-between gap-group-gap">
        <CardTitle className="text-card-title flex items-center gap-control-gap">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground md:size-9 md:rounded-xl">
            <IconClock
              className="size-icon-md md:size-icon-lg"
              aria-hidden="true"
            />
          </span>
          {oldSession
            ? `${formatGeorgianDate(open.workDate)} დღის აღრიცხული დრო`
            : 'დღეს ნამუშევარი'}
        </CardTitle>
        <div className="flex flex-wrap items-center gap-control-gap md:gap-3">
          {workLog ? (
            <time
              dateTime={overview.workday.date}
              className="text-caption tabular-nums md:text-sm"
            >
              {formatAttendanceDate(overview.workday.date)}
            </time>
          ) : null}
          {compact && !oldSession && overview.remoteWorkday ? (
            <Badge variant="blue">{workLocationLabel(true)}</Badge>
          ) : null}
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
      </CardHeader>
      <CardContent
        className={cn(
          workLog
            ? 'grid items-center gap-group-gap md:gap-6 lg:grid-cols-[auto_1fr_auto]'
            : 'flex flex-1 flex-col',
          compact ? 'gap-4' : 'gap-group-gap md:gap-6',
        )}
      >
        {setupRequired && deviceStatus ? (
          <div className="w-full lg:col-span-full">
            <CurrentDeviceSetup actorId={actorId} status={deviceStatus} clock />
          </div>
        ) : null}
        {security.isError || security.data?.ok === false ? (
          <Alert variant="warning" className="lg:col-span-full">
            <AlertDescription className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>
                მოწყობილობის სტატუსი ვერ შემოწმდა. განაახლეთ გვერდი ან
                დაუკავშირდით HR-ს.
              </span>
              <PageReloadButton />
            </AlertDescription>
          </Alert>
        ) : null}
        {networkBlocked ? (
          <Alert variant="warning" className="lg:col-span-full">
            <IconWifiOff aria-hidden="true" />
            <AlertTitle>საჭიროა სამსახურის ქსელი</AlertTitle>
            <AlertDescription>
              სამუშაოს დაწყება და დასრულება შესაძლებელია მხოლოდ სამსახურის
              ინტერნეტთან დაკავშირებისას. დაუკავშირდით სამსახურის ქსელს.
            </AlertDescription>
          </Alert>
        ) : null}
        {trip ? (
          <BusinessTripClockBanner trip={trip} className="lg:col-span-full" />
        ) : null}
        {action.errorMessage ? (
          <Alert
            variant="warning"
            className="flex flex-col items-start gap-3 lg:col-span-full"
          >
            <AlertDescription>{action.errorMessage}</AlertDescription>
            <Button
              nativeButton={false}
              role="link"
              variant="outline"
              depth="raised"
              size="sm"
              render={<a href="/settings/security" />}
            >
              მოწყობილობის გამართვა
            </Button>
          </Alert>
        ) : null}
        <div
          className={cn(
            workLog
              ? 'contents'
              : '@container/clock relative flex flex-1 flex-col items-center justify-center gap-6 overflow-hidden rounded-xl border border-border/60 bg-muted/30 px-3',
            !workLog && (compact ? 'min-h-48 py-5 sm:py-6' : 'py-7 sm:py-10'),
          )}
        >
          {compact ? <AttendanceClockPattern /> : null}
          <ClockTimer
            sampleKey={`${overview.serverNow}:${open?.id ?? 'stopped'}`}
            seconds={initialSeconds}
            running={open !== null}
            onStart={recordClockStart}
            compact={compact}
            workLog={workLog}
            showWorkTarget={!overview.approvedLeave && !overview.businessTrip}
          />
          {trip ? null : restPeriod ? (
            <RestPeriodNotice
              restPeriod={restPeriod}
              timezone={overview.workday.timezone}
              className={cn(
                'relative w-full sm:max-w-md',
                workLog && 'order-3 lg:justify-self-end',
              )}
            />
          ) : (
            <Button
              depth="raised"
              className={cn(
                'work-current-button relative w-full sm:w-auto',
                workLog
                  ? 'order-3 h-control-md sm:min-w-48 lg:justify-self-end'
                  : 'h-control-touch sm:min-w-52',
              )}
              disabled={
                action.pending ||
                clockBlock !== null ||
                nightLock !== null ||
                restDayBlocked ||
                setupRequired ||
                networkBlocked ||
                (!open && overview.workday.kind === 'unconfigured')
              }
              aria-busy={action.pending}
              onClick={() => {
                if (
                  !open &&
                  (overview.workday.kind === 'day_off' ||
                    overview.approvedLeave)
                ) {
                  openModal(
                    <StartNonworkingDayConfirmation
                      start={() => action.start(true)}
                      submitting={submitting}
                      leaveKind={overview.approvedLeave?.kind}
                    />,
                    {
                      title: overview.approvedLeave
                        ? workDuringLeaveTitles[overview.approvedLeave.kind]
                        : 'არასამუშაო დღეს მუშაობა',
                      canClose: () => !submitting.current,
                    },
                  )
                } else if (!open) void action.start()
                else {
                  openModal(
                    <FinishWorkConfirmation
                      oldSession={oldSession}
                      needsReview={needsReview}
                      workDate={open.workDate}
                      workedSeconds={initialSeconds}
                      clockStartedAt={
                        sampleReceivedAt.current ?? performance.now()
                      }
                      remainingSeconds={elapsedSeconds(
                        overview.serverNow,
                        open.expectedEndAt,
                      )}
                      nightLock={
                        open.nightLockFrom
                          ? {
                              serverNow: overview.serverNow,
                              secondsUntilWindow: elapsedSeconds(
                                overview.serverNow,
                                open.nightLockFrom,
                              ),
                              timezone: open.timezone,
                            }
                          : null
                      }
                      finish={() => action.finish(true)}
                      submitting={submitting}
                    />,
                    {
                      title: 'სამუშაოს დასრულება',
                      canClose: () => !submitting.current,
                    },
                  )
                }
              }}
            >
              {open ? <WorkCurrent /> : null}
              <span className="relative flex size-4 items-center justify-center">
                {action.pending ? (
                  <Spinner aria-hidden="true" />
                ) : open ? (
                  <IconCirclePause aria-hidden="true" />
                ) : (
                  <IconCirclePlay aria-hidden="true" />
                )}
              </span>
              <span className="relative">
                {open ? 'სამუშაოს დასრულება' : 'სამუშაოს დაწყება'}
              </span>
            </Button>
          )}
          {!workLog && overview.workday.kind === 'day_off' ? (
            <Badge variant="secondary" className="relative">
              არასამუშაო დღე
            </Badge>
          ) : null}
        </div>
        {workLog ? null : <AttendanceGpsZonePanel overview={overview} />}
        <div
          className={cn(
            'flex flex-wrap gap-group-gap text-xs text-muted-foreground md:text-sm',
            workLog && 'order-2 flex-col lg:border-l lg:pl-6',
          )}
        >
          {workLog ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>დღევანდელი განრიგი</span>
              <span className="font-medium text-foreground tabular-nums">
                {overview.approvedLeave
                  ? 'სამუშაო მიზანი არ არის განსაზღვრული'
                  : overview.workday.kind === 'scheduled'
                    ? `${overview.workday.start} - ${overview.workday.end}`
                    : overview.workday.kind === 'day_off'
                      ? 'არასამუშაო დღე'
                      : 'განრიგი არ არის განსაზღვრული'}
              </span>
            </div>
          ) : null}
          <div
            className={cn(
              workLog
                ? 'flex flex-wrap items-center gap-x-4 gap-y-2'
                : 'contents',
            )}
          >
            {/* A trip day has no clock-in by design, so no "not recorded yet" (decision 16). */}
            {firstIn || !overview.businessTrip ? (
              <span>
                შესვლა:{' '}
                {firstIn
                  ? formatAttendanceTime(
                      firstIn,
                      open?.timezone ?? overview.workday.timezone,
                    )
                  : 'ჯერ არ დაფიქსირებულა'}
              </span>
            ) : null}
            {overview.today?.lastOut ? (
              <span>
                გასვლა:{' '}
                {formatAttendanceTime(
                  overview.today.lastOut,
                  overview.today.timezone,
                )}
              </span>
            ) : null}
            {activeDay ? <AttendanceDeviationBadges {...activeDay} /> : null}
          </div>
        </div>
        {clockBlock ? (
          <Alert
            className={cn(workLog && 'order-4 lg:col-span-3')}
            variant="destructive"
          >
            <IconLock aria-hidden="true" />
            <AlertTitle>სამუშაოს დაწყება დაბლოკილია. მიმართეთ HR-ს.</AlertTitle>
            <AlertDescription>
              სამუშაო საათების შემდეგ{' '}
              {formatAttendanceDateTime(
                clockBlock.session.startedAt,
                clockBlock.session.timezone,
              )}
              -ზე დაწყებულ სესიაზე გასვლა არ დააფიქსირეთ, ამიტომ სისტემამ ის{' '}
              {formatAttendanceDateTime(
                clockBlock.session.endedAt,
                clockBlock.session.timezone,
              )}
              -ზე დაასრულა. ეს სესია ნამუშევარ დროში არ ჩაითვალა: ითვლება მხოლოდ
              რეალურად ნამუშევარი განრიგის საათები. HR გადაამოწმებს ნამუშევარ
              საათებს და განბლოკავს შესვლას.
            </AlertDescription>
          </Alert>
        ) : null}
        {nightLock ? (
          <Alert
            className={cn(workLog && 'order-4 lg:col-span-3')}
            variant="warning"
          >
            <IconClockPause aria-hidden="true" />
            <AlertTitle>
              სამუშაოს ხელახლა დაწყება შესაძლებელია{' '}
              {formatAttendanceTime(
                nightLock.endsAt,
                overview.workday.timezone,
              )}
              -დან
            </AlertTitle>
            <AlertDescription>
              სამუშაო საათების შემდეგ დაწყებული სესია ღამით,{' '}
              {formatAttendanceTime(
                nightLock.clockedOutAt,
                overview.workday.timezone,
              )}
              -ზე დაასრულეთ, ამიტომ ხელახლა დაწყება 3 საათით შეიზღუდა.
              საჭიროების შემთხვევაში მიმართეთ HR-ს.
            </AlertDescription>
          </Alert>
        ) : null}
        {open?.cutoffKind === 'after_hours' && open.scheduleCutoffAt ? (
          <Alert
            className={cn(workLog && 'order-4 lg:col-span-3')}
            variant="warning"
          >
            <AlertDescription>
              სესია სამუშაო საათების შემდეგ დაიწყო და გადასამოწმებლად
              მოინიშნება. თუ გასვლას არ დააფიქსირებთ,{' '}
              {formatAttendanceTime(open.scheduleCutoffAt, open.timezone)}-ზე ის
              ავტომატურად დასრულდება
              {overview.clockBlockExempt
                ? ' და საათებს სხვა განმხილველი გადაამოწმებს.'
                : ' და სამუშაოს დაწყება დაიბლოკება.'}
              {open.nightLockFrom
                ? ' თუ 00:00-ის შემდეგ დაასრულებთ, ხელახლა დაწყება 3 საათით შეიზღუდება.'
                : ''}
            </AlertDescription>
          </Alert>
        ) : null}
        {restDayBlocked ? (
          <Alert
            className={cn(workLog && 'order-4 lg:col-span-3')}
            variant="info"
            role="note"
          >
            <AlertDescription>
              დასვენების დღეს სამუშაოს დაწყება თქვენს ანგარიშზე გამორთულია.
              საჭიროების შემთხვევაში მიმართეთ HR-ს ან ადმინისტრატორს.
            </AlertDescription>
          </Alert>
        ) : null}
        {oldSession || needsReview ? (
          <Alert
            className={cn(workLog && 'order-4 lg:col-span-3')}
            variant={needsReview ? 'destructive' : 'default'}
          >
            <AlertDescription>
              {needsReview
                ? `ჩანაწერი უწყვეტად ღიაა სულ მცირე ${open.maxOpenHours} საათი და საჭიროებს ხელმძღვანელის გადამოწმებას. თუ სამუშაო დაასრულეთ, დააფიქსირეთ გასვლა.`
                : 'სამუშაო წინა დღეს დაიწყო. დრო ეკუთვნის დაწყების სამუშაო დღეს და აღრიცხვა გრძელდება დასრულებამდე.'}
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  )
}

export function ClockTimer({
  seconds,
  running,
  sampleKey,
  onStart,
  compact = false,
  workLog = false,
  showWorkTarget = true,
}: {
  seconds: number
  running: boolean
  sampleKey?: string
  onStart?: (startedAt: number) => void
  compact?: boolean
  workLog?: boolean
  showWorkTarget?: boolean
}) {
  const total =
    seconds + useElapsedSeconds(running, undefined, onStart, sampleKey)
  const durationStatus = workDurationStatus(total)
  const values = [
    Math.floor(total / 3600),
    Math.floor(total / 60) % 60,
    total % 60,
  ]
  if (workLog)
    return (
      <div
        role="timer"
        aria-live="off"
        aria-label="ნამუშევარი დრო"
        className="flex flex-col items-start gap-2"
      >
        <span className="sr-only">{formatWorkedTime(total)}</span>
        <span aria-hidden="true" className="text-metric">
          {values.map((value) => String(value).padStart(2, '0')).join(':')}
        </span>
        {showWorkTarget ? (
          <Badge
            variant={durationStatus.variant}
            className="h-auto min-h-5 max-w-full whitespace-normal"
          >
            {durationStatus.label}
          </Badge>
        ) : null}
      </div>
    )
  return (
    <div
      className={cn(
        'relative flex flex-col items-center',
        compact ? 'gap-3 @lg/clock:gap-4' : 'gap-2',
      )}
      role="timer"
      aria-live="off"
      aria-label="ნამუშევარი დრო"
    >
      <span className="sr-only">{formatWorkedTime(total)}</span>
      <div aria-hidden="true" className="flex items-start gap-3 py-3 sm:gap-5">
        {values.map((value, index) => (
          <div key={index} className="flex items-start gap-3 sm:gap-5">
            {index > 0 ? (
              <span
                className={cn(
                  'pt-1 text-4xl text-muted-foreground',
                  compact ? 'sm:text-6xl @lg/clock:text-7xl' : 'sm:text-6xl',
                )}
              >
                :
              </span>
            ) : null}
            <div className="flex flex-col items-center">
              <ChartStatFlow
                value={value}
                label={['საათი', 'წუთი', 'წამი'][index]}
                formatOptions={digitFormat}
                valueClassName={cn(
                  'text-4xl font-semibold tracking-tight',
                  compact ? 'sm:text-6xl @lg/clock:text-7xl' : 'sm:text-6xl',
                )}
                labelClassName={cn(
                  'text-xs text-muted-foreground',
                  compact && '@lg/clock:text-sm',
                )}
              />
            </div>
          </div>
        ))}
      </div>
      {showWorkTarget ? (
        <Badge
          variant={durationStatus.variant}
          className="h-auto min-h-5 max-w-full text-center whitespace-normal"
        >
          {durationStatus.label}
        </Badge>
      ) : null}
    </div>
  )
}
