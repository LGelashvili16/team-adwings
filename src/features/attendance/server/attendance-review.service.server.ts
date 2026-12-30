import {
  deliverNotifications,
  settleNotifications,
} from '#/features/notifications/server/notifications.service.server'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import '@tanstack/react-start/server-only'
import { formatGeorgianDate } from '#/lib/date-format'
import { and, or, eq, sql } from 'drizzle-orm'
import { attendanceAudit, attendanceSession, employee, user } from '#/db/schema'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { hasPermission } from '#/lib/authorization/permissions'
import { assertPermission } from '#/lib/authorization/access'
import type { Actor } from '#/lib/authorization/actor'
import {
  attendanceCorrectionSchema,
  attendanceHistorySchema,
  attendanceListSchema,
  attendanceReviewSchema,
} from '../attendance.schemas'
import {
  automaticCheckoutCutoff,
  formatAttendanceDateTime,
  formatAttendanceLocalInput,
  sessionMetrics,
} from '../attendance.rules'
import type { ReviewSession } from '../attendance.types'
import { companyLocalDate } from '#/features/scheduling/scheduling.rules'
import { AttendanceWorkflowError } from './attendance.service.server'
import { transactAttendance } from './attendance.repository.server'
import {
  authorizeAttendance,
  authorizeAttendanceWorkspace,
  canReviewOwnAttendance,
} from './attendance-review.policy.server'
import * as repository from './attendance-review.repository.server'
import { automaticCheckoutTimes } from './attendance-session-settings.server'

export async function listAttendanceForReview(
  actor: Actor | null,
  input: unknown,
  scope: 'team' | 'company' = 'team',
) {
  const { page, exceptionsOnly, userId } = attendanceListSchema.parse(input)
  return transactAttendance(async (tx) => {
    const current = await authorizeAttendance(
      tx,
      actor,
      scope === 'company' ? 'attendance.read.all' : 'attendance.read.team',
    )
    if (scope === 'company') assertPermission(current, 'manage.access')
    const now = new Date()
    const rows = await repository.reviewRows(
      tx,
      current.id,
      page,
      exceptionsOnly,
      now,
      userId,
      scope,
    )
    const items: Array<ReviewSession> = rows
      .slice(0, 50)
      .map(
        ({
          session,
          employeeName,
          subjectUserId,
          isFirstOfDay,
          isLastOfDay,
        }) => ({
          isFirstOfDay,
          isLastOfDay,
          id: session.id,
          employeeId: session.employeeId,
          employeeName,
          workDate: session.workDate,
          timezone: session.timezone,
          startedAt: session.startedAt.toISOString(),
          endedAt: session.endedAt?.toISOString() ?? null,
          expectedStartAt: session.expectedStartAt.toISOString(),
          expectedEndAt: session.expectedEndAt.toISOString(),
          originalStartedAt: session.originalStartedAt?.toISOString() ?? null,
          originalEndedAt: session.originalEndedAt?.toISOString() ?? null,
          autoClosedAt: session.autoClosedAt?.toISOString() ?? null,
          scheduleClosedAt: session.scheduleClosedAt?.toISOString() ?? null,
          reviewState: session.reviewState,
          revision: session.revision,
          approvedOutsideSeconds: session.approvedOutsideSeconds,
          maxOpenHours: session.maxOpenHours,
          lateStartGraceMinutes: session.lateStartGraceMinutes,
          earlyStartGraceMinutes: session.earlyStartGraceMinutes,
          canReview:
            subjectUserId === current.id
              ? canReviewOwnAttendance(current)
              : hasPermission(current, 'attendance.review.team'),
          canCorrect:
            subjectUserId === current.id
              ? hasPermission(current, 'attendance.correct.self')
              : hasPermission(current, 'attendance.correct.all') ||
                (scope === 'team' &&
                  hasPermission(current, 'attendance.review.team')),
        }),
      )
    return { items, hasMore: rows.length > 50, serverNow: now.toISOString() }
  })
}

export async function attendanceReviewHistory(
  actor: Actor | null,
  input: unknown,
) {
  const { sessionId } = attendanceHistorySchema.parse(input)
  return transactAttendance(async (tx) => {
    const access = await authorizeAttendanceWorkspace(tx, actor)
    const current = access.actor
    const companyCorrection =
      access.company && hasPermission(current, 'attendance.correct.all')
    // Whoever may correct or decide on their own record sees what happened to it.
    const ownHistory =
      hasPermission(current, 'attendance.correct.self') ||
      canReviewOwnAttendance(current)
    if (!companyCorrection && !ownHistory)
      assertPermission(current, 'attendance.read.team')
    const records = await tx
      .select({ id: attendanceSession.id })
      .from(attendanceSession)
      .innerJoin(employee, eq(employee.id, attendanceSession.employeeId))
      .where(
        and(
          eq(attendanceSession.id, sessionId),
          companyCorrection
            ? undefined
            : or(
                ownHistory ? eq(employee.userId, current.id) : undefined,
                hasPermission(current, 'attendance.read.team')
                  ? repository.reviewerScope(current.id)
                  : undefined,
              ),
          ownHistory ? undefined : sql`${employee.userId} <> ${current.id}`,
        ),
      )
      .limit(1)
    const record = records.at(0)
    if (!record) throw new AuthorizationError()
    const items = await tx
      .select({
        id: attendanceAudit.id,
        actorName: user.name,
        action: attendanceAudit.action,
        reason: attendanceAudit.reason,
        createdAt: attendanceAudit.createdAt,
      })
      .from(attendanceAudit)
      .innerJoin(user, eq(user.id, attendanceAudit.actorId))
      .where(eq(attendanceAudit.targetId, sessionId))
      .orderBy(
        sql`${attendanceAudit.createdAt} desc`,
        sql`${attendanceAudit.id} desc`,
      )
      .limit(21)
    return {
      items: items
        .slice(0, 20)
        .map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
      hasMore: items.length > 20,
    }
  })
}

function checkVersion(
  record: typeof attendanceSession.$inferSelect,
  revision: number,
) {
  if (record.revision !== revision)
    throw new AttendanceWorkflowError(
      'ჩანაწერი შეიცვალა. განაახლეთ მონაცემები და სცადეთ ხელახლა.',
    )
}
function auditState(record: typeof attendanceSession.$inferSelect) {
  return {
    startedAt: record.startedAt.toISOString(),
    endedAt: record.endedAt?.toISOString() ?? null,
    workDate: record.workDate,
    revision: record.revision,
    reviewState: record.reviewState,
    approvedOutsideSeconds: record.approvedOutsideSeconds,
  }
}

export async function reviewAttendance(actor: Actor | null, input: unknown) {
  const data = attendanceReviewSchema.parse(input)
  return transactAttendance(async (tx) => {
    const current = await authorizeAttendance(
      tx,
      actor,
      'attendance.review.team',
    )
    const companyReviewer =
      hasPermission(current, 'manage.access') &&
      hasPermission(current, 'attendance.read.all')
    // One's own record is reachable only through the explicit grant: the other scopes exclude it.
    const own = canReviewOwnAttendance(current)
      ? await repository.lockReviewSubject(
          tx,
          current.id,
          data.sessionId,
          'self',
        )
      : null
    const record =
      own ??
      (await repository.lockReviewSubject(
        tx,
        current.id,
        data.sessionId,
        companyReviewer ? 'company' : 'team',
      ))
    if (!record) throw new AuthorizationError()
    checkVersion(record, data.revision)
    if (!record.endedAt || record.reviewState !== 'pending')
      throw new AttendanceWorkflowError(
        'გადახედვა შესაძლებელია მხოლოდ დასრულებულ, განსახილველ ჩანაწერზე.',
      )
    const metrics = sessionMetrics(
      record.startedAt.toISOString(),
      record.endedAt.toISOString(),
      record.expectedStartAt.toISOString(),
      record.expectedEndAt.toISOString(),
      new Date().toISOString(),
      record,
    )
    const reviewState = data.decision === 'approve' ? 'approved' : 'rejected'
    const approvedOutsideSeconds =
      data.decision === 'approve' && data.approveOutside
        ? metrics.outsideSeconds
        : 0
    const updates = await tx
      .update(attendanceSession)
      .set({
        reviewState,
        approvedOutsideSeconds,
        revision: record.revision + 1,
      })
      .where(eq(attendanceSession.id, record.id))
      .returning()
    const updated = updates.at(0)
    if (!updated) throw new AttendanceWorkflowError('ჩანაწერი ვერ განახლდა.')
    await repository.recordAttendanceAudit(
      tx,
      current.id,
      record.id,
      `attendance.${reviewState}`,
      data.reason,
      auditState(record),
      auditState(updated),
    )
    // Once the employee's day has nothing left to decide, its review digests are handled for
    // every reviewer, not only for the one who decided.
    if (
      !(await repository.hasPendingSessionsOn(
        tx,
        record.employeeId,
        record.workDate,
      ))
    )
      await settleNotifications(
        tx,
        `review-digest:${record.employeeId}:${record.workDate}:`,
      )
    const recipientId = await repository.notificationSubject(
      tx,
      record.employeeId,
    )
    // A plain approval of an ordinary day changes nothing for the employee, and nearly every
    // session is approved, so it sends no notice. A rejection, a decision on outside-schedule time
    // or a reviewer's note is something the employee needs to know.
    const decidedOutside =
      data.decision === 'approve' && metrics.outsideSeconds > 0
    const worthNotifying =
      reviewState === 'rejected' || decidedOutside || Boolean(data.reason)
    if (recipientId && worthNotifying)
      await deliverNotifications(tx, {
        eventKey: `attendance:${record.id}:${updated.revision}`,
        recipientIds: [recipientId],
        actorId: current.id,
        title:
          reviewState === 'rejected'
            ? 'დასწრების ჩანაწერი უარყოფილია'
            : 'დასწრების ჩანაწერი დამტკიცდა',
        body: [
          `სამუშაო დღე: ${formatGeorgianDate(record.workDate)}.`,
          reviewState === 'approved'
            ? 'ჩანაწერი დამტკიცდა.'
            : 'ჩანაწერი უარყოფილია.',
          decidedOutside
            ? data.approveOutside
              ? 'არასამუშაო საათები დამტკიცდა.'
              : 'არასამუშაო საათები არ დამტკიცდა.'
            : '',
          data.reason,
        ]
          .filter(Boolean)
          .join(' '),
        destination: {
          kind: 'attendance',
          userId: recipientId,
          workDate: record.workDate,
        },
      })
    return { id: record.id }
  })
}

/**
 * Automatic clock-out of a running session whose start moves to `start`. Kept as captured at
 * clock-in unless the new start turns an after-hours session into a working one or the reverse:
 * the old cutoff would then close it hours too late or too early.
 */
async function correctedCutoff(
  tx: Parameters<typeof automaticCheckoutTimes>[0],
  record: typeof attendanceSession.$inferSelect,
  start: Date,
  now: Date,
) {
  const current = {
    scheduleCutoffAt: record.scheduleCutoffAt,
    cutoffKind: record.cutoffKind,
  }
  // Manual entries have no automatic clock-out, and a new start does not give them one.
  if (!record.scheduleCutoffAt) return current
  const { eveningTime, morningTime, allowanceMinutes } =
    await automaticCheckoutTimes(tx)
  // Equal expected endpoints mean a day without scheduled hours.
  const scheduled =
    record.expectedStartAt.getTime() !== record.expectedEndAt.getTime()
  const cutoff = automaticCheckoutCutoff({
    startedAt: start,
    timezone: record.timezone,
    scheduledStart: scheduled ? record.expectedStartAt : null,
    scheduledEnd: scheduled ? record.expectedEndAt : null,
    eveningTime,
    allowanceMinutes,
    morningTime,
    earlyStartGraceMinutes: record.earlyStartGraceMinutes,
  })
  if (cutoff.kind === record.cutoffKind) return current
  // Never let the scheduled task end a running session at a moment already in the past.
  if (cutoff.at <= now)
    throw new AttendanceWorkflowError(
      'ამ დაწყების დროით სესია უკვე ავტომატურად დასრულდებოდა. მიუთითეთ დასრულების დროც.',
    )
  return { scheduleCutoffAt: cutoff.at, cutoffKind: cutoff.kind }
}

export async function correctAttendance(actor: Actor | null, input: unknown) {
  const data = attendanceCorrectionSchema.parse(input)
  return transactAttendance(async (tx) => {
    const access = await authorizeAttendanceWorkspace(tx, actor)
    const companyCorrection =
      access.company && hasPermission(access.actor, 'attendance.correct.all')
    const current = access.actor
    // Self-correction is an explicit grant, separate from deciding on one's own record.
    let record = hasPermission(current, 'attendance.correct.self')
      ? await repository.lockReviewSubject(
          tx,
          current.id,
          data.sessionId,
          'self',
        )
      : null
    if (!record) {
      if (companyCorrection) {
        record = await repository.lockReviewSubject(
          tx,
          current.id,
          data.sessionId,
          'company',
        )
      } else {
        assertPermission(current, 'attendance.review.team')
        record = await repository.lockReviewSubject(
          tx,
          current.id,
          data.sessionId,
          'team',
        )
      }
    }
    if (!record) throw new AuthorizationError()
    checkVersion(record, data.revision)
    // A minute-precision form must not silently round unchanged original punches.
    const start =
      data.start ===
      formatAttendanceLocalInput(
        record.startedAt.toISOString(),
        record.timezone,
      )
        ? record.startedAt
        : await repository.localAttendanceInstant(
            tx,
            data.start,
            record.timezone,
          )
    const now = new Date()
    // Only a session that is still running may stay without an end.
    const running = data.end === ''
    if (running && record.endedAt)
      throw new AttendanceWorkflowError('მიუთითეთ დასრულების დრო.')
    const end = running
      ? null
      : record.endedAt &&
          data.end ===
            formatAttendanceLocalInput(
              record.endedAt.toISOString(),
              record.timezone,
            )
        ? record.endedAt
        : await repository.localAttendanceInstant(tx, data.end, record.timezone)
    if (
      !start ||
      start > now ||
      (!running && (!end || end <= start || end > now))
    )
      throw new AttendanceWorkflowError(
        'დროის შუალედი არასწორია ან მომავალშია.',
      )
    // Keep the original workday and schedule immutable. Moving attendance to another day needs a separate reviewed workflow.
    if (companyLocalDate(start, record.timezone) !== record.workDate)
      throw new AttendanceWorkflowError(
        'დაწყება უნდა დარჩეს ჩანაწერის სამუშაო თარიღზე.',
      )
    if (
      (
        await repository.hasOverlappingSession(
          tx,
          record.employeeId,
          record.id,
          start,
          // No session starts in the future, so a running one can only overlap up to now.
          end ?? now,
        )
      ).length
    )
      throw new AttendanceWorkflowError('დროის შუალედი სხვა ჩანაწერს ემთხვევა.')
    if (
      start.getTime() === record.startedAt.getTime() &&
      end?.getTime() === record.endedAt?.getTime()
    )
      return { id: record.id }
    const cutoff = running
      ? await correctedCutoff(tx, record, start, now)
      : null
    const updates = await tx
      .update(attendanceSession)
      .set({
        startedAt: start,
        endedAt: end,
        ...cutoff,
        reviewState: 'pending',
        approvedOutsideSeconds: 0,
        revision: record.revision + 1,
      })
      .where(eq(attendanceSession.id, record.id))
      .returning()
    const updated = updates.at(0)
    if (!updated) throw new AttendanceWorkflowError('ჩანაწერი ვერ განახლდა.')
    await repository.recordAttendanceAudit(
      tx,
      current.id,
      record.id,
      'attendance.corrected',
      data.reason,
      auditState(record),
      auditState(updated),
    )
    const recipientId = await repository.notificationSubject(
      tx,
      record.employeeId,
    )
    if (recipientId)
      await deliverNotifications(tx, {
        eventKey: `attendance:${record.id}:${updated.revision}`,
        recipientIds: [recipientId],
        actorId: current.id,
        title: 'დასწრების ჩანაწერი შესწორდა',
        body: `შესვლა: ${formatAttendanceDateTime(record.startedAt.toISOString(), record.timezone)} → ${formatAttendanceDateTime(start.toISOString(), record.timezone)}. ${end ? `გასვლა: ${record.endedAt ? formatAttendanceDateTime(record.endedAt.toISOString(), record.timezone) : 'არ იყო აღრიცხული'} → ${formatAttendanceDateTime(end.toISOString(), record.timezone)}.` : 'სესია გრძელდება.'} ${data.reason}`,
        destination: {
          kind: 'attendance',
          userId: recipientId,
          workDate: record.workDate,
        },
      })
    await signalRealtime(tx, {
      topic: 'attendance',
      subjectId: record.employeeId,
    })
    return { id: record.id }
  })
}

export {
  readAttendanceConfiguration,
  saveAttendanceAutoCheckout,
  saveAttendanceStartGrace,
} from './attendance-configuration.service.server'
