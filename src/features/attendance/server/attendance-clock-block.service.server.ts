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
import { getEmployeeWorkday } from '#/features/scheduling/server/scheduling.service.server'
import {
  AttendanceWorkflowError,
  scheduledSessionValues,
} from './attendance.service.server'
import {
  insertSession,
  liftClockBlock,
  liftNightLock,
  lockActiveClockBlock,
  lockActiveNightLock,
  transactAttendance,
} from './attendance.repository.server'
import type { AttendanceTransaction } from './attendance.repository.server'
import { sessionSettingSnapshot } from './attendance-session-settings.server'
import { authorizeAttendanceWorkspace } from './attendance-review.policy.server'
import * as reviewRepository from './attendance-review.repository.server'

/**
 * HR unblocks an employee's clock-in after checking the real end of the after-hours session the
 * server closed at the morning clock-out. Until then that session counts 0 hours; lifting the block
 * makes it count again with the end HR kept or corrected. In one transaction it corrects that
 * session's end (the session stays pending so the ordinary review still decides outside-schedule
 * pay), lifts the block, optionally records the employee's real arrival that morning as an open
 * session, audits the changes and tells the employee.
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
    const recipientId = await reviewRepository.notificationSubject(
      tx,
      record.employeeId,
    )
    const arrival = data.includeArrival
      ? await recordMorningArrival(tx, {
          actorId: current.id,
          employeeId: record.employeeId,
          subjectUserId: recipientId ?? null,
          blockId: block.id,
          arrivedAt: data.arrivedAt,
          timezone: record.timezone,
          after: end,
          now: liftedAt,
          reason,
        })
      : null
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
        ...(arrival
          ? {
              arrivalSessionId: arrival.id,
              arrivedAt: arrival.startedAt.toISOString(),
            }
          : {}),
      },
    )
    if (recipientId)
      await deliverNotifications(tx, {
        eventKey: `clock-unblock:${block.id}`,
        recipientIds: [recipientId],
        actorId: current.id,
        title: 'სამუშაოს დაწყება განბლოკილია',
        body: arrival
          ? `სამუშაო დღე: ${formatGeorgianDate(record.workDate)}. HR-მა გადაამოწმა ნამუშევარი საათები, გასვლის დრო: ${formatAttendanceDateTime(end.toISOString(), record.timezone)}. დღევანდელი მოსვლა ${formatAttendanceDateTime(arrival.startedAt.toISOString(), record.timezone)}-დან აღირიცხა და სამუშაო მიმდინარეა.`
          : `სამუშაო დღე: ${formatGeorgianDate(record.workDate)}. HR-მა გადაამოწმა ნამუშევარი საათები, გასვლის დრო: ${formatAttendanceDateTime(end.toISOString(), record.timezone)}. შეგიძლიათ ხელახლა დაიწყოთ მუშაობა.`,
        destination: { kind: 'attendance_clock', workDate: record.workDate },
      })
    await signalRealtime(tx, {
      topic: 'attendance',
      subjectId: record.employeeId,
    })
    return { id: block.id, revision, arrivalSessionId: arrival?.id ?? null }
  })
}

/**
 * Records the morning the block cost the employee: an open session from the arrival time HR
 * confirmed, as if the employee had clocked in then. It gets the day's schedule and automatic
 * clock-out like a normal clock-in, is audited as HR-created (so it shows as "ხელით აღრიცხული"
 * and is reviewable) and uses the block's id as its request id, so it can exist only once.
 */
async function recordMorningArrival(
  tx: AttendanceTransaction,
  input: {
    actorId: string
    employeeId: string
    subjectUserId: string | null
    blockId: string
    arrivedAt: string
    timezone: string
    /** End of the forgotten session after HR's check; the arrival cannot be earlier. */
    after: Date
    now: Date
    reason: string
  },
) {
  const arrival = await reviewRepository.localAttendanceInstant(
    tx,
    input.arrivedAt,
    input.timezone,
  )
  if (!arrival || arrival < input.after || arrival > input.now)
    throw new AttendanceWorkflowError(
      'მოსვლის დრო უნდა იყოს დავიწყებული სესიის დასრულებასა და ახლანდელ დროს შორის.',
    )
  const snapshot = await sessionSettingSnapshot(tx)
  if (
    input.now.getTime() - arrival.getTime() >
    snapshot.maxOpenHours * 3_600_000
  )
    throw new AttendanceWorkflowError(
      `მოსვლის დრო ${snapshot.maxOpenHours} საათზე ადრე ვერ იქნება. უფრო ადრინდელი სამუშაო ხელით აღრიცხეთ.`,
    )
  // The new session stays open until the employee clocks out, so it must not touch any session
  // that ends after the arrival, including the corrected forgotten one.
  if (
    await reviewRepository.sessionOverlappingOpenInterval(
      tx,
      input.employeeId,
      arrival,
    )
  )
    throw new AttendanceWorkflowError('დროის შუალედი სხვა ჩანაწერს ემთხვევა.')
  if (!input.subjectUserId) throw new AuthorizationError()
  const workday = await getEmployeeWorkday(arrival, input.employeeId, tx)
  const created = await insertSession(tx, {
    employeeId: input.employeeId,
    requestId: input.blockId,
    ...(await scheduledSessionValues(
      tx,
      input.subjectUserId,
      workday,
      arrival,
    )),
    startedAt: arrival,
    originalStartedAt: arrival,
    ...snapshot,
  })
  if (!created)
    throw new AttendanceWorkflowError(
      'მოსვლის დრო ვერ შეინახა. სცადეთ ხელახლა.',
    )
  await reviewRepository.recordAttendanceAudit(
    tx,
    input.actorId,
    created.id,
    'attendance.created',
    input.reason,
    {},
    { startedAt: arrival.toISOString(), endedAt: null },
  )
  return { id: created.id, startedAt: arrival }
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
