import '@tanstack/react-start/server-only'
import { endOfMonth, format, parseISO } from 'date-fns'
import { hasPermission } from '#/lib/authorization/permissions'
import {
  authorizeAttendanceWorkspace,
  canReviewOwnAttendance,
} from './attendance-review.policy.server'
import {
  activeClockBlock,
  activeNightLock,
  transactAttendance,
} from './attendance.repository.server'
import {
  clockBlockView,
  nightLockView,
  restPeriodWindowFor,
} from './attendance.service.server'
import { readWorkingPremiums } from './attendance-premium-time.server'
import {
  companyAttendanceListSchema,
  companyAttendanceUserSchema,
} from '../company-attendance.schemas'
import * as repository from './company-attendance.repository.server'
import { attendanceWeek } from '../attendance.rules'
import type { Actor } from '#/lib/authorization/actor'
import {
  getCompanyWorkday,
  getEmployeeWorkday,
  readRemoteWorkdayEmployeeIds,
} from '#/features/scheduling/server/scheduling.service.server'
import {
  readEmployeeGpsZoneVisits,
  readEmployeesInGpsZone,
} from '#/features/gps/server/gps-geofence-presence.service.server'
import type { EmployeeGpsZonePresence } from '#/features/gps/server/gps-geofence-presence.service.server'
import type { WorkingPremium } from './attendance-premium-time.server'
import { readAbsencesForAttendance } from '#/features/leave/server/leave.service.server'
import { readBusinessTripDays } from '#/features/business-trips/server/business-trip-presence.server'
import { tripRangeOn } from '#/features/business-trips/business-trips.rules'
import type { BusinessTripRange } from '#/features/business-trips/business-trips.types'

/** Minimal directory projection of a live GPS zone presence. */
function gpsZoneView(
  employeeId: string | null,
  zones: ReadonlyMap<string, EmployeeGpsZonePresence>,
) {
  const zone = employeeId ? zones.get(employeeId) : undefined
  return zone ? { jobTitle: zone.jobTitle, enteredAt: zone.enteredAt } : null
}

export async function listCompanyAttendanceUsers(
  actor: Actor | null,
  input: unknown,
) {
  const data = companyAttendanceListSchema.parse(input)
  return transactAttendance(
    async (tx) => {
      const access = await authorizeAttendanceWorkspace(tx, actor)
      const now = new Date()
      const todayWorkday = await getCompanyWorkday(now, tx)
      const selectedDate = data.date ?? todayWorkday.date
      const isToday = selectedDate === todayWorkday.date
      const selectedWorkday = isToday
        ? todayWorkday
        : await getCompanyWorkday(now, tx, selectedDate)
      const result = await repository.companyAttendanceUsers(
        tx,
        data,
        access.company ? undefined : access.actor.id,
        {
          date: selectedDate,
          isToday,
          now: now.toISOString(),
          canReadAttendance: access.canReadAttendance,
        },
      )
      const activeEmployeeIds = result.items.flatMap((item) =>
        item.employeeId && item.employmentStatus !== 'inactive'
          ? [item.employeeId]
          : [],
      )
      const remoteEmployees = access.canReadAttendance
        ? await readRemoteWorkdayEmployeeIds(
            selectedWorkday,
            activeEmployeeIds,
            tx,
          )
        : new Set<string>()
      // A trip day has no clock-in by design, so the list shows it as a trip, not a missing day
      // (business trips, decision 16).
      const businessTrips = access.canReadAttendance
        ? await readBusinessTripDays(
            tx,
            activeEmployeeIds,
            selectedDate,
            selectedDate,
          )
        : new Map<string, BusinessTripRange[]>()
      // GPS zone presence is a live, current fact, so it is shown only for today.
      const gpsZones =
        access.canReadAttendance && isToday
          ? await readEmployeesInGpsZone(tx, activeEmployeeIds)
          : new Map<string, EmployeeGpsZonePresence>()
      // Like GPS presence, the evening and night premium is a live fact shown only for today. Only
      // company-wide readers (HR, administrators and owners) see it, not team supervisors.
      const premiums =
        access.company && isToday
          ? await readWorkingPremiums(
              tx,
              now,
              todayWorkday,
              result.items.flatMap((item) =>
                item.employeeId &&
                item.hasOpenSession &&
                item.employmentStatus !== 'inactive'
                  ? [
                      {
                        employeeId: item.employeeId,
                        salaryKind: item.salaryKind,
                      },
                    ]
                  : [],
              ),
            )
          : new Map<string, WorkingPremium>()
      return {
        ...result,
        date: selectedDate,
        today: todayWorkday.date,
        companyTimezone: todayWorkday.timezone,
        items: result.items.map(
          ({
            employeeId,
            hasOpenSession,
            hasDaySession,
            hasAutoClosed,
            hasPendingAutoClosed,
            clockBlocked,
            needsCheck,
            dayCheckIn,
            dayCheckOut,
            dayWorkedSeconds,
            daySessionCount,
            employmentStatus,
            ...item
          }) => {
            const showDayAttendance =
              access.canReadAttendance && employmentStatus !== 'inactive'
            return {
              ...item,
              attendanceStatus: !access.canReadAttendance
                ? ('unavailable' as const)
                : employmentStatus === 'inactive'
                  ? ('former' as const)
                  : hasOpenSession
                    ? ('working' as const)
                    : hasDaySession
                      ? ('recorded' as const)
                      : ('not-recorded' as const),
              autoClosed: Boolean(showDayAttendance && hasAutoClosed),
              autoClosedPending: Boolean(
                showDayAttendance && hasPendingAutoClosed,
              ),
              clockBlocked: Boolean(showDayAttendance && clockBlocked),
              needsCheck: Boolean(showDayAttendance && needsCheck),
              remoteWorkday: Boolean(
                employeeId && remoteEmployees.has(employeeId),
              ),
              gpsZone: gpsZoneView(employeeId, gpsZones),
              businessTrip: employeeId
                ? tripRangeOn(businessTrips.get(employeeId), selectedDate)
                : null,
              premium:
                showDayAttendance && hasOpenSession && employeeId
                  ? (premiums.get(employeeId) ?? null)
                  : null,
              dayCheckIn:
                showDayAttendance && dayCheckIn
                  ? new Date(dayCheckIn).toISOString()
                  : null,
              dayCheckOut:
                showDayAttendance && dayCheckOut
                  ? new Date(dayCheckOut).toISOString()
                  : null,
              dayWorkedSeconds:
                showDayAttendance && dayWorkedSeconds !== null
                  ? Number(dayWorkedSeconds)
                  : null,
              daySessionCount: showDayAttendance ? Number(daySessionCount) : 0,
            }
          },
        ),
        scope: access.company ? ('company' as const) : ('assigned' as const),
        canReadAttendance: access.canReadAttendance,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}
export async function readCompanyAttendanceUser(
  actor: Actor | null,
  input: unknown,
) {
  const data = companyAttendanceUserSchema.parse(input)
  return transactAttendance(
    async (tx) => {
      const access = await authorizeAttendanceWorkspace(tx, actor)
      // Load assignment facts even for company readers so read access never implies mutation rights.
      const now = new Date()
      const workday = await getCompanyWorkday(now, tx)
      const selectedDate = data.date ?? workday.date
      const week = attendanceWeek(selectedDate)
      const date =
        data.period === 'month'
          ? `${selectedDate.slice(0, 7)}-01`
          : data.period === 'week'
            ? week.start
            : selectedDate
      const endDate =
        data.period === 'month'
          ? format(endOfMonth(parseISO(selectedDate)), 'yyyy-MM-dd')
          : data.period === 'week'
            ? week.end
            : selectedDate
      const result = await repository.companyAttendanceUser(
        tx,
        { ...data, date, endDate },
        access.company ? undefined : access.actor.id,
        access.canReadAttendance,
      )
      if (!result) return null
      const canReview =
        result.subject.userId === access.actor.id
          ? canReviewOwnAttendance(access.actor)
          : hasPermission(access.actor, 'attendance.review.team') &&
            (access.company ||
              (hasPermission(access.actor, 'attendance.read.team') &&
                result.subject.assigned))
      const serverNow = now.toISOString()
      const canCorrect =
        result.subject.userId === access.actor.id
          ? hasPermission(access.actor, 'attendance.correct.self')
          : (access.company &&
              hasPermission(access.actor, 'attendance.correct.all')) ||
            canReview
      // Read access shows the block; only company-wide correctors may lift it, never their own.
      const block =
        result.subject.employeeId && access.canReadAttendance
          ? await activeClockBlock(tx, result.subject.employeeId)
          : null
      const nightLock =
        result.subject.employeeId && access.canReadAttendance
          ? await activeNightLock(tx, result.subject.employeeId, now)
          : null
      // Today's evening rest period of this employee, so HR sees it and the manual entry form
      // explains up front why an open record cannot start inside it.
      const restWindow =
        result.subject.employeeId && access.canReadAttendance
          ? await restPeriodWindowFor(
              tx,
              result.subject.userId,
              await getEmployeeWorkday(now, result.subject.employeeId, tx),
            )
          : null
      const canUnblock =
        result.subject.userId !== access.actor.id &&
        access.company &&
        hasPermission(access.actor, 'attendance.correct.all')
      // Trip days of the period, shown in the day grid instead of "no record" (decision 16).
      const businessTrips =
        result.subject.employeeId && access.canReadAttendance
          ? ((
              await readBusinessTripDays(
                tx,
                [result.subject.employeeId],
                date,
                endDate,
              )
            ).get(result.subject.employeeId) ?? [])
          : []
      // Absence types can reveal sickness, so only leave reviewers and the person see them.
      const absences =
        access.canReadAttendance &&
        (result.subject.userId === access.actor.id ||
          (access.company && hasPermission(access.actor, 'leave.review')))
          ? await readAbsencesForAttendance(tx, result.subject.userId, {
              start: date,
              end: endDate,
            })
          : []
      const gpsVisits =
        result.subject.employeeId && access.canReadAttendance
          ? (
              await readEmployeeGpsZoneVisits(
                tx,
                [result.subject.employeeId],
                date,
                endDate,
              )
            ).map(({ employeeId: _employeeId, ...visit }) => visit)
          : []
      return {
        ...result,
        serverNow,
        date,
        endDate,
        today: workday.date,
        companyTimezone: workday.timezone,
        canReadAttendance: access.canReadAttendance,
        canReadTimesheets: access.canReadTimesheets,
        clockBlock: block ? clockBlockView(block) : null,
        nightLock: nightLock ? nightLockView(nightLock) : null,
        restPeriod: restWindow
          ? {
              startsAt: restWindow.startsAt.toISOString(),
              endsAt: restWindow.endsAt.toISOString(),
            }
          : null,
        canUnblock,
        gpsVisits,
        businessTrips,
        absences,
        sessions: result.sessions.map((session) => ({
          ...session,
          canReview,
          canCorrect,
          employeeName: result.subject.name,
          workDate: session.date,
          startedAt: session.startedAt.toISOString(),
          endedAt: session.endedAt?.toISOString() ?? null,
          expectedStartAt: session.expectedStartAt.toISOString(),
          expectedEndAt: session.expectedEndAt.toISOString(),
          originalStartedAt: session.originalStartedAt?.toISOString() ?? null,
          originalEndedAt: session.originalEndedAt?.toISOString() ?? null,
          autoClosedAt: session.autoClosedAt?.toISOString() ?? null,
          scheduleClosedAt: session.scheduleClosedAt?.toISOString() ?? null,
        })),
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}
