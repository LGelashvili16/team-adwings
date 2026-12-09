import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { companyAttendanceUserQuery } from '#/features/attendance/company-attendance.queries'
import { AttendanceDayActions } from '#/features/attendance/components/attendance-day-actions'
import { AttendanceRecordSheet } from '#/features/attendance/components/attendance-record-sheet'
import { attendancePayrollKey } from '#/features/payroll/attendance-payroll.queries'
import type { SplitAttendanceSession } from '#/features/payroll/attendance-payroll.types'
import { monthlyKey } from '#/features/payroll/monthly.queries'
import type { ReviewDecisionTarget } from './use-attendance-payroll-decision'

/**
 * Lets a payroll reviewer fix a day's actual clock-in and clock-out without leaving the review
 * sheet. It loads the employee's attendance month through the attendance feature, whose server
 * check decides `canCorrect` per session, and opens the same record sheet as the attendance page.
 * A correction changes the attendance record itself, so payroll recalculates and asks for a fresh
 * decision; the hours override in the decision form stays for pay-only changes.
 */
export function useAttendanceTimeCorrections({
  target,
  enabled,
  splitSessionsByDate,
}: {
  target: ReviewDecisionTarget
  /** Client hint from the actor's permissions; the server still decides per session. */
  enabled: boolean
  splitSessionsByDate: ReadonlyMap<string, readonly SplitAttendanceSession[]>
}) {
  const client = useQueryClient()
  const query = useQuery({
    ...companyAttendanceUserQuery(target.actorId, {
      userId: target.userId,
      date: `${target.month}-01`,
      period: 'month',
    }),
    enabled,
    // The review sheet is not live; refresh only after a correction or on demand.
    refetchInterval: false,
  })
  const sessions = (query.data?.sessions ?? []).filter(
    (session) => session.canCorrect,
  )
  // The sheet stays mounted, closed, so its first opening slides in like later ones.
  const [editing, setEditing] = useState<{ id: string; open: boolean } | null>(
    null,
  )
  const editingSession =
    sessions.find((session) => session.id === editing?.id) ?? sessions.at(0)

  /** Sessions of a payroll day: those starting that day and overnight ones reaching into it. */
  const sessionsOn = (date: string) => {
    const crossing = new Set(
      (splitSessionsByDate.get(date) ?? []).map((session) => session.id),
    )
    return sessions.filter(
      (session) => session.workDate === date || crossing.has(session.id),
    )
  }

  const renderDayActions = (date: string) => {
    const daySessions = sessionsOn(date)
    if (daySessions.length === 0) return null
    return (
      <AttendanceDayActions
        date={date}
        sessions={daySessions}
        label="დროის შესწორება"
        onEdit={(id) => setEditing({ id, open: true })}
      />
    )
  }

  const recordSheet = editingSession ? (
    <AttendanceRecordSheet
      session={editingSession}
      open={editing?.open ?? false}
      onClose={() =>
        setEditing((current) => current && { ...current, open: false })
      }
      onSaved={() => {
        void Promise.all([
          client.invalidateQueries({
            queryKey: attendancePayrollKey(target.actorId),
          }),
          client.invalidateQueries({ queryKey: monthlyKey(target.actorId) }),
        ])
      }}
    />
  ) : null

  return { renderDayActions, recordSheet }
}
