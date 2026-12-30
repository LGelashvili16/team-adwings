import '@tanstack/react-start/server-only'
import { endOfMonth, format, parseISO } from 'date-fns'
import { assertPermission } from '#/lib/authorization/access'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  currentAuthorization,
  hasPermission,
} from '#/lib/authorization/permissions'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import { readAbsencesForAttendance } from '#/features/leave/server/leave.service.server'
import { readEmployeeGpsZoneVisits } from '#/features/gps/server/gps-geofence-presence.service.server'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import { timesheetRequestSchema } from '../timesheets.schemas'
import { timesheetMonthBounds } from '../timesheets.rules'
import * as repository from './timesheets.repository.server'
import type { Actor } from '#/lib/authorization/actor'

export async function readTimesheets(
  actor: Actor | null,
  input: unknown,
  scope: 'self' | 'team' | 'company',
) {
  if (!actor) throw new AuthorizationError()
  const data = timesheetRequestSchema.parse(input)
  if (scope === 'self' && data.userId && data.userId !== actor.id)
    throw new AuthorizationError()
  return repository.transactTimesheets(
    async (tx) => {
      let effectiveScope = scope
      const identity = await repository.currentTimesheetActor(tx, actor.id)
      if (
        !identity ||
        identity.state !== 'active' ||
        (identity.employmentStatus !== 'active' &&
          !(scope === 'company' && identity.employmentStatus === null))
      )
        throw new AuthorizationError()
      if (scope === 'team') {
        const current = { ...actor, ...currentAuthorization(identity) }
        assertPermission(current, 'manage.access')
        assertPermission(current, 'timesheets.review.team')
      }
      if (scope === 'company') {
        const current = { ...actor, ...currentAuthorization(identity) }
        assertPermission(current, 'manage.access')
        if (!hasPermission(current, 'attendance.read.all')) {
          assertPermission(current, 'timesheets.review.team')
          if (identity.employmentStatus !== 'active')
            throw new AuthorizationError()
          effectiveScope = 'team'
        }
      }
      const now = new Date()
      const month =
        data.month ?? (await getCompanyWorkday(now, tx)).date.slice(0, 7)
      const { start, end } = timesheetMonthBounds(month)
      const result = await repository.readPeriod(
        tx,
        actor.id,
        effectiveScope,
        start,
        end,
        data,
        now,
      )
      const pageRows = result.rows.slice(0, 50)
      const inclusiveEnd = format(endOfMonth(parseISO(start)), 'yyyy-MM-dd')
      const gpsRows = await readEmployeeGpsZoneVisits(
        tx,
        pageRows.map((row) => row.employeeId),
        start,
        inclusiveEnd,
      )
      const gpsByEmployeeDate = new Map<string, EmployeeGpsZoneVisit[]>()
      for (const { employeeId: empId, ...visit } of gpsRows) {
        const key = `${empId}:${visit.workDate}`
        const list = gpsByEmployeeDate.get(key) ?? []
        list.push(visit)
        gpsByEmployeeDate.set(key, list)
      }
      // Only the employee's own history lists absences: reviewers of hours need no leave access.
      // Requests have no session status, so a status filter hides them like any other mismatch.
      const absences =
        scope === 'self' && data.page === 0 && (data.status ?? 'all') === 'all'
          ? await readAbsencesForAttendance(tx, actor.id, {
              start,
              end: inclusiveEnd,
            })
          : []
      return {
        month,
        absences,
        total: result.totals.records,
        pageSize: 50,
        totals: result.totals,
        hasMore: result.rows.length > 50,
        rows: pageRows.map((row) => ({
          ...row,
          firstIn: row.firstIn.toISOString(),
          lastOut: row.open > 0 ? null : (row.lastOut?.toISOString() ?? null),
          gpsVisits:
            gpsByEmployeeDate.get(`${row.employeeId}:${row.date}`) ?? [],
        })),
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}
