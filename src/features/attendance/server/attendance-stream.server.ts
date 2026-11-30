import '@tanstack/react-start/server-only'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import type { Actor } from '#/lib/authorization/actor'
import type { RealtimeHandler } from '#/lib/realtime/events-response.server'
import { authorizeAttendanceWorkspace } from './attendance-review.policy.server'
import { transactAttendance } from './attendance.repository.server'
import { isAssignedReviewer } from './company-attendance.repository.server'

async function event(
  actor: Actor,
  changed: boolean,
  subjectEmployeeId?: string,
) {
  try {
    return await transactAttendance(async (tx) => {
      const access = await authorizeAttendanceWorkspace(tx, actor)
      if (!access.canReadAttendance) return null
      if (
        !access.company &&
        subjectEmployeeId &&
        !(await isAssignedReviewer(tx, access.actor.id, subjectEmployeeId))
      )
        return null
      return {
        event: 'attendance',
        data: { recipientId: access.actor.id, changed },
      }
    })
  } catch (error) {
    if (error instanceof AuthorizationError) return null
    throw error
  }
}

/** Identifier-only invalidation; directory and detail queries recheck workspace authorization. */
export const attendanceRealtimeHandler: RealtimeHandler = {
  topic: 'attendance',
  snapshot: (actor) => event(actor, false),
  changed: (actor, signal) =>
    signal.recipientId && signal.recipientId !== actor.id
      ? Promise.resolve(null)
      : event(actor, true, signal.subjectId),
}
