import { useState } from 'react'
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { ka } from 'date-fns/locale'
import {
  IconCalendarCheck,
  IconCalendarOff,
  IconClock,
  IconClockExclamation,
  IconCheck,
  IconLuggage,
  IconMinus,
} from '@tabler/icons-react'
import { Card, CardContent } from '#/components/ui/card'
import { Badge } from '#/components/ui/badge'
import {
  attendanceWeek,
  formatWorkedTime,
  sessionAwaitsReview,
  sessionMetrics,
} from '../attendance.rules'
import type { CompanyAttendanceUser } from '../company-attendance.types'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import { cn } from '#/lib/utils'
import { AttendanceDayActions } from './attendance-day-actions'
import { GpsPayrollReviewLink } from './gps-payroll-review-link'
import { AttendanceRecordSheet } from './attendance-record-sheet'
import { tripRangeOn } from '#/features/business-trips/business-trips.rules'
import { businessTripDayLabel } from '#/features/business-trips/business-trips.presentation'
import { kindLabels } from '#/features/leave/leave.presentation'
import { approvedAbsenceOn } from '../attendance-absences.rules'

const monthStartColumns = [
  'xl:first:col-start-7',
  'xl:first:col-start-1',
  'xl:first:col-start-2',
  'xl:first:col-start-3',
  'xl:first:col-start-4',
  'xl:first:col-start-5',
  'xl:first:col-start-6',
]

export function EmployeeAttendanceSummary({
  result,
  monthly = false,
  gpsPayrollUserId = null,
}: {
  monthly?: boolean
  result: CompanyAttendanceUser
  /** Employee whose GPS chips link to their payroll sheet; null hides the link. */
  gpsPayrollUserId?: string | null
}) {
  // The sheet stays mounted, closed, whenever the period has an editable session: mounting it already open
  // would skip its slide-in, and keeping the last session lets it animate closed.
  const [editing, setEditing] = useState<{ id: string; open: boolean } | null>(
    null,
  )
  const editingSession =
    result.sessions.find((session) => session.id === editing?.id) ??
    result.sessions.find((session) => session.canReview || session.canCorrect)
  const start = monthly ? result.date : attendanceWeek(result.date).start
  const length = monthly
    ? differenceInCalendarDays(parseISO(result.endDate), parseISO(start)) + 1
    : 7
  const days = Array.from({ length }, (_, index) => {
    const date = format(addDays(parseISO(start), index), 'yyyy-MM-dd')
    const sessions = result.sessions.filter((session) => session.date === date)
    const gpsVisits = (
      Array.isArray(result.gpsVisits) ? result.gpsVisits : []
    ).filter((visit) => visit.workDate === date)
    const first = [...sessions]
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
      .at(0)
    return {
      date,
      sessions,
      gpsVisits,
      // A trip day is paid as 8 hours without a clock-in (business trips, decision 16).
      trip: tripRangeOn(result.businessTrips, date),
      absence: approvedAbsenceOn(result.absences, date),
      open: sessions.some((session) => !session.endedAt),
      needsReview: sessions.some((session) =>
        sessionAwaitsReview(session, result.serverNow),
      ),
      // A forgotten after-hours session counts 0 until HR unblocks clock-in.
      seconds: sessions.reduce(
        (sum, session) =>
          session.uncounted
            ? sum
            : sum +
              sessionMetrics(
                session.startedAt,
                session.endedAt,
                session.expectedStartAt,
                session.expectedEndAt,
                result.serverNow,
                session,
              ).seconds,
        0,
      ),
      late: first
        ? sessionMetrics(
            first.startedAt,
            first.endedAt,
            first.expectedStartAt,
            first.expectedEndAt,
            result.serverNow,
            first,
          ).lateSeconds > 0
        : false,
    }
  })
  const statistics = [
    {
      label: 'აღრიცხული დრო',
      value: formatWorkedTime(days.reduce((sum, day) => sum + day.seconds, 0)),
      icon: IconClock,
    },
    {
      label: 'დღეები ჩანაწერით',
      value: String(days.filter((day) => day.sessions.length).length),
      icon: IconCalendarCheck,
    },
    {
      label: 'გვიან დაწყებული დღეები',
      value: String(days.filter((day) => day.late).length),
      icon: IconClockExclamation,
    },
  ]
  return (
    <div className="flex min-w-0 flex-col gap-group-gap">
      <dl className="grid gap-group-gap sm:grid-cols-3">
        {statistics.map((stat) => (
          <Card key={stat.label} className="rounded-2xl shadow-card">
            <CardContent className="flex items-start justify-between gap-4">
              <div>
                <dt className="text-caption">{stat.label}</dt>
                <dd className="text-metric mt-2 tabular-nums">{stat.value}</dd>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-muted-foreground">
                <stat.icon className="size-icon-lg" aria-hidden="true" />
              </span>
            </CardContent>
          </Card>
        ))}
      </dl>
      <Card className="rounded-2xl shadow-card">
        <CardContent className="flex min-w-0 flex-col gap-group-gap">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-card-title">
              {monthly ? 'თვის აქტივობა' : 'კვირის აქტივობა'}
            </h2>
            <span className="text-caption">
              {result.sessions.some((session) => !session.endedAt)
                ? 'მიმდინარე სესიის დრო წინასწარია'
                : monthly
                  ? 'არჩეული თვე'
                  : 'არჩეული კვირა'}
            </span>
          </div>
          <ol
            aria-label={
              monthly
                ? 'თვის დასწრების მიმოხილვა'
                : 'კვირის დასწრების მიმოხილვა'
            }
            className="grid grid-cols-2 gap-control-gap sm:grid-cols-4 xl:grid-cols-7"
          >
            {days.map((day) => (
              <li
                key={day.date}
                aria-current={day.date === result.today ? 'date' : undefined}
                className={cn(
                  'flex flex-col gap-3 rounded-xl border bg-muted/20 p-3',
                  monthly && monthStartColumns[parseISO(start).getDay()],
                  day.date === result.today && 'border-primary/40 bg-primary/5',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <time dateTime={day.date} className="text-xs font-medium">
                    {format(parseISO(day.date), 'EEE, d', { locale: ka })}
                  </time>
                  <AttendanceDayActions
                    date={day.date}
                    sessions={day.sessions}
                    onEdit={(id) => setEditing({ id, open: true })}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground',
                      day.sessions.length > 0
                        ? 'bg-badge-green text-badge-green-foreground'
                        : day.trip &&
                            'bg-badge-blue text-badge-blue-foreground',
                    )}
                  >
                    {day.open ? (
                      <IconClock className="size-4" aria-hidden="true" />
                    ) : day.sessions.length ? (
                      <IconCheck className="size-4" aria-hidden="true" />
                    ) : day.trip ? (
                      <IconLuggage className="size-4" aria-hidden="true" />
                    ) : day.absence ? (
                      <IconCalendarOff className="size-4" aria-hidden="true" />
                    ) : (
                      <IconMinus className="size-4" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-xs tabular-nums">
                    {day.sessions.length
                      ? formatWorkedTime(day.seconds)
                      : day.trip
                        ? businessTripDayLabel
                        : day.absence
                          ? kindLabels[day.absence.kind]
                          : 'ჩანაწერი არ არის'}
                  </span>
                </div>
                {day.trip ? (
                  // One line in narrow day cells; the full name is in the tooltip.
                  <Badge
                    variant="blue"
                    className="max-w-full justify-start"
                    title={day.trip.title}
                  >
                    <span className="truncate">
                      {day.sessions.length
                        ? `${businessTripDayLabel}: ${day.trip.title}`
                        : day.trip.title}
                    </span>
                  </Badge>
                ) : null}
                {day.gpsVisits.length > 0 ? (
                  <GpsZoneVisitsPopover
                    visits={day.gpsVisits}
                    serverNow={result.serverNow}
                    compact
                    className="h-5 px-1.5 text-[11px]"
                    footer={
                      gpsPayrollUserId ? (
                        <GpsPayrollReviewLink
                          userId={gpsPayrollUserId}
                          visits={day.gpsVisits}
                        />
                      ) : null
                    }
                  />
                ) : null}
                {day.open || day.late || day.needsReview ? (
                  <div className="flex flex-wrap gap-1">
                    {day.open ? (
                      <Badge variant="green">მიმდინარე</Badge>
                    ) : day.late ? (
                      <Badge variant="orange">გვიანი დაწყება</Badge>
                    ) : null}
                    {day.needsReview ? (
                      <Badge variant="yellow">გადასამოწმებელია</Badge>
                    ) : null}
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {day.sessions.length
                      ? 'დაფიქსირებულია'
                      : day.date === result.today
                        ? 'დღეს'
                        : ' '}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
      {editingSession ? (
        <AttendanceRecordSheet
          session={editingSession}
          open={editing?.open ?? false}
          onClose={() =>
            setEditing((current) => current && { ...current, open: false })
          }
        />
      ) : null}
    </div>
  )
}
