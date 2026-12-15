import '@tanstack/react-start/server-only'
import { eq } from 'drizzle-orm'
import { attendanceSession } from '#/db/schema'
import { deliverNotifications } from '#/features/notifications/server/notifications.service.server'
import { assertPermission } from '#/lib/authorization/access'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import type { Actor } from '#/lib/authorization/actor'
import { formatGeorgianDate } from '#/lib/date-format'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import {
  attendanceClockUnblockSchema,
  attendanceNightLockLiftSchema,
} from '../attendance.schemas'
import {
  formatAttendanceDateTime,
  formatAttendanceLocalInput,
  formatAttendanceTime,
} from '../attendance.rules'
import { AttendanceWorkflowError } from './attendance.service.server'
import {
  liftClockBlock,
  liftNightLock,
  lockActiveClockBlock,
  lockActiveNightLock,
  transactAttendance,
} from './attendance.repository.server'
import { authorizeAttendanceWorkspace } from './attendance-review.policy.server'
import * as reviewRepository from './attendance-review.repository.server'

/**
 * HR unblocks an employee's clock-in after checking the real end of the after-hours session the
 * server closed at the morning clock-out. In one transaction it corrects that session's end (the
 * session stays pending so the ordinary review still decides outside-schedule pay), lifts the
 * block, audits both changes and tells the employee.
 *
 * Only company-wide correctors (HR, administrators and owners with attendance.correct.all) may
 * unblock, and never for themselves: unblocking is a correction of someone else's hours.
 */
export async function unblockClockIn(actor: Actor | null, input: unknown) {
  const data = attendanceClockUnblockSchema.parse(input)
  return transactAttendance(async (tx) => {
    const access = await authorizeAttendanceWorkspace(tx, actor)
    if (!access.company) throw new AuthorizationError()
    const current = access.actor
    assertPermission(current, 'attendance.correct.all')
    // Locks the employee row first, the same order as clock-in, then the session. Returns null
    // for the actor's own attendance.
    const record = await reviewRepository.lockReviewSubject(
      tx,
      current.id,
      data.sessionId,
      'company',
    )
    if (!record) throw new AuthorizationError()
    const block = await lockActiveClockBlock(tx, data.blockId)
    if (
      !block ||
      block.sessionId !== record.id ||
      block.employeeId !== record.employeeId
    )
      throw new AttendanceWorkflowError(
        'შესვლა უკვე განბლოკილია ან ჩანაწერი შეიცვალა. განაახლეთ გვერდი.',
      )
    if (record.revision !== data.revision)
      throw new AttendanceWorkflowError(
        'ჩანაწერი შეიცვალა. განაახლეთ მონაცემები და სცადეთ ხელახლა.',
      )
    const automaticEnd = record.endedAt
    if (!automaticEnd)
      throw new AttendanceWorkflowError('ჩანაწერი ჯერ არ დასრულებულა.')
    // A minute-precision form must not silently round the unchanged automatic end.
    const end =
      data.end ===
      formatAttendanceLocalInput(automaticEnd.toISOString(), record.timezone)
        ? automaticEnd
        : await reviewRepository.localAttendanceInstant(
            tx,
            data.end,
            record.timezone,
          )
    if (!end || end <= record.startedAt || end > automaticEnd)
      throw new AttendanceWorkflowError(
        'გასვლის დრო უნდა იყოს სესიის დაწყებასა და ავტომატურ დასრულებას შორის.',
      )
    if (
      (
        await reviewRepository.hasOverlappingSession(
          tx,
          record.employeeId,
          record.id,
          record.startedAt,
          end,
        )
      ).length
    )
      throw new AttendanceWorkflowError('დროის შუალედი სხვა ჩანაწერს ემთხვევა.')
    const sessionState = (session: typeof record) => ({
      startedAt: session.startedAt.toISOString(),
      endedAt: session.endedAt?.toISOString() ?? null,
      workDate: session.workDate,
      revision: session.revision,
      reviewState: session.reviewState,
      approvedOutsideSeconds: session.approvedOutsideSeconds,
    })
    let revision = record.revision
    const corrected = end.getTime() !== automaticEnd.getTime()
    // The reason is optional; a default note keeps every audit row explained (5-500 characters).
    const reason =
      data.reason ||
      (corrected
        ? 'საათები გადამოწმდა, გასვლის დრო შესწორდა და შესვლა განიბლოკა'
        : 'საათები გადამოწმდა და შესვლა განიბლოკა')
    if (corrected) {
      const updated = (
        await tx
          .update(attendanceSession)
          .set({
            endedAt: end,
            reviewState: 'pending',
            approvedOutsideSeconds: 0,
            revision: record.revision + 1,
          })
          .where(eq(attendanceSession.id, record.id))
          .returning()
      ).at(0)
      if (!updated) throw new AttendanceWorkflowError('ჩანაწერი ვერ განახლდა.')
      revision = updated.revision
      await reviewRepository.recordAttendanceAudit(
        tx,
        current.id,
        record.id,
        'attendance.corrected',
        reason,
        sessionState(record),
        sessionState(updated),
      )
    }
    const liftedAt = new Date()
    const lifted = await liftClockBlock(tx, block.id, {
      liftedAt,
      liftedById: current.id,
      liftReason: reason,
    })
    if (lifted.length !== 1)
      throw new AttendanceWorkflowError(
        'შესვლა უკვე განბლოკილია. განაახლეთ გვერდი.',
      )
    // Audited against the session so the unblock appears in that record's history.
    await reviewRepository.recordAttendanceAudit(
      tx,
      current.id,
      record.id,
      'attendance.clock_unblocked',
      reason,
      { blockId: block.id, blockedAt: block.blockedAt.toISOString() },
      {
        blockId: block.id,
        liftedAt: liftedAt.toISOString(),
        endedAt: end.toISOString(),
      },
    )
    const recipientId = await reviewRepository.notificationSubject(
      tx,
      record.employeeId,
    )
    if (recipientId)
      await deliverNotifications(tx, {
        eventKey: `clock-unblock:${block.id}`,
        recipientIds: [recipientId],
        actorId: current.id,
        title: 'სამუშაოს დაწყება განბლოკილია',
        body: `სამუშაო დღე: ${formatGeorgianDate(record.workDate)}. HR-მა გადაამოწმა ნამუშევარი საათები, გასვლის დრო: ${formatAttendanceDateTime(end.toISOString(), record.timezone)}. შეგიძლიათ ხელახლა დაიწყოთ მუშაობა.`,
        destination: { kind: 'attendance_clock', workDate: record.workDate },
      })
    await signalRealtime(tx, {
      topic: 'attendance',
      subjectId: record.employeeId,
    })
    return { id: block.id, revision }
  })
}

/**
 * HR lifts an employee's night clock-out lock before it ends by itself, for example when the
 * employee is needed again at 02:00. In one transaction it lifts the lock, audits it against the
 * session that started it and tells the employee. Only company-wide correctors (HR,
 * administrators and owners with attendance.correct.all) may lift a lock, never their own.
 */
export async function liftNightClockLock(actor: Actor | null, input: unknown) {
  const data = attendanceNightLockLiftSchema.parse(input)
  return transactAttendance(async (tx) => {
    const access = await authorizeAttendanceWorkspace(tx, actor)
    if (!access.company) throw new AuthorizationError()
    const current = access.actor
    assertPermission(current, 'attendance.correct.all')
    // Locks the employee row first, the same order as clock-in. Returns null for the actor's own
    // attendance.
    const record = await reviewRepository.lockReviewSubject(
      tx,
      current.id,
      data.sessionId,
      'company',
    )
    if (!record) throw new AuthorizationError()
    const now = new Date()
    const lock = await lockActiveNightLock(tx, data.lockId, now)
    if (
      !lock ||
      lock.sessionId !== record.id ||
      lock.employeeId !== record.employeeId
    )
      throw new AttendanceWorkflowError(
        'შეზღუდვა უკვე მოხსნილია ან დასრულდა. განაახლეთ გვერდი.',
      )
    const reason = data.reason || 'ღამის შეზღუდვა ვადამდე მოიხსნა'
    const lifted = await liftNightLock(tx, lock.id, {
      liftedAt: now,
      liftedById: current.id,
      liftReason: reason,
    })
    if (lifted.length !== 1)
      throw new AttendanceWorkflowError(
        'შეზღუდვა უკვე მოხსნილია. განაახლეთ გვერდი.',
      )
    await reviewRepository.recordAttendanceAudit(
      tx,
      current.id,
      record.id,
      'attendance.night_lock_lifted',
      reason,
      { lockId: lock.id, endsAt: lock.endsAt.toISOString() },
      { lockId: lock.id, liftedAt: now.toISOString() },
    )
    const recipientId = await reviewRepository.notificationSubject(
      tx,
      record.employeeId,
    )
    if (recipientId)
      await deliverNotifications(tx, {
        eventKey: `night-lock-lift:${lock.id}`,
        recipientIds: [recipientId],
        actorId: current.id,
        title: 'სამუშაოს დაწყება ხელახლა შესაძლებელია',
        body: `HR-მა მოხსნა ღამით დასრულების შემდეგ მოქმედი შეზღუდვა, რომელიც ${formatAttendanceTime(lock.endsAt.toISOString(), record.timezone)}-მდე გაგრძელდებოდა. შეგიძლიათ ახლავე დაიწყოთ მუშაობა.`,
        destination: { kind: 'attendance_clock', workDate: record.workDate },
      })
    await signalRealtime(tx, {
      topic: 'attendance',
      subjectId: record.employeeId,
    })
    return { id: lock.id }
  })
}
