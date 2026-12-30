import '@tanstack/react-start/server-only'
import { assertPermission } from '#/lib/authorization/access'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import type { Actor } from '#/lib/authorization/actor'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import {
  ATTENTION_PREVIEW_LIMIT,
  attentionMonthStart,
} from '../attendance.rules'
import type { AttendanceAttention } from '../attendance.types'
import {
  authorizeAttendanceWorkspace,
  canReviewOwnAttendance,
} from './attendance-review.policy.server'
import { transactAttendance } from './attendance.repository.server'
import {
  blockedEmployees,
  employeesAwaitingReview,
} from './attendance-attention.repository.server'

/**
 * Company-wide attendance items waiting for HR: every employee blocked from clocking in, and
 * employees with this month's sessions awaiting review. Only actors
 * who read everyone's attendance and may correct and unblock it get the summary; the dashboard
 * hides the cards for others, and this check is the authority.
 */
export async function readAttendanceAttention(
  actor: Actor | null,
): Promise<AttendanceAttention> {
  return transactAttendance(
    async (tx) => {
      const access = await authorizeAttendanceWorkspace(tx, actor)
      if (!access.company) throw new AuthorizationError()
      assertPermission(access.actor, 'attendance.correct.all')
      const now = new Date()
      const today = await getCompanyWorkday(now, tx)
      const since = attentionMonthStart(today.date)
      const blocked = await blockedEmployees(tx, ATTENTION_PREVIEW_LIMIT)
      const review = await employeesAwaitingReview(tx, {
        since,
        now,
        // One's own records are listed only for someone who may decide on them.
        excludeUserId: canReviewOwnAttendance(access.actor)
          ? null
          : access.actor.id,
        limit: ATTENTION_PREVIEW_LIMIT,
      })
      return { since, blocked, review }
    },
    // Both cards read one snapshot, so a block lifted between the reads is counted exactly once.
    { isolationLevel: 'repeatable read' },
  )
}
