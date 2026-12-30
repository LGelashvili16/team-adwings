import '@tanstack/react-start/server-only'
import { formatGeorgianDate } from '#/lib/date-format'
import { and, eq, sql } from 'drizzle-orm'
import { attendanceSession, employee, user } from '#/db/schema'
import { assertPermission } from '#/lib/authorization/access'
import { hasPermission } from '#/lib/authorization/permissions'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { effectiveEmploymentStatus } from '#/features/employees/server/employment-status.server'
import type { Actor } from '#/lib/authorization/actor'
import {
  getCompanyWorkday,
  getEmployeeWorkday,
} from '#/features/scheduling/server/scheduling.service.server'
import { deliverNotifications } from '#/features/notifications/server/notifications.service.server'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import { manualAttendanceSchema } from '../attendance.schemas'
import {
  authorizeAttendanceWorkspace,
  canReviewOwnAttendance,
} from './attendance-review.policy.server'
import { transactAttendance } from './attendance.repository.server'
import { sessionSettingSnapshot } from './attendance-session-settings.server'
import {
  localAttendanceInstant,
  recordAttendanceAudit,
} from './attendance-review.repository.server'
import { AttendanceWorkflowError } from './attendance.service.server'
import { sessionMetrics } from '../attendance.rules'

/** Administrative entry is audited separately from device-verified employee punches. */
export async function createManualAttendance(
  actor: Actor | null,
  input: unknown,
) {
  const data = manualAttendanceSchema.parse(input)
  return transactAttendance(async (tx) => {
    const access = await authorizeAttendanceWorkspace(tx, actor)
    assertPermission(access.actor, 'attendance.record.manage')
    if (
      !access.company ||
      (data.userId === access.actor.id &&
        !hasPermission(access.actor, 'attendance.correct.self'))
    )
      throw new AuthorizationError()
    // Approving on save is the review decision, so it needs the reviewer's authority, as on HR's
    // employee page (canReview): this entry already requires company access, and
    // one's own record needs the explicit self-review grant.
    if (
      data.approve &&
      !(data.userId === access.actor.id
        ? canReviewOwnAttendance(access.actor)
        : hasPermission(access.actor, 'attendance.review.team'))
    )
      throw new AuthorizationError()
    const person = (
      await tx
        .select({ id: employee.id })
        .from(employee)
        .innerJoin(user, eq(user.id, employee.userId))
        .where(
          and(
            eq(employee.userId, data.userId),
            eq(effectiveEmploymentStatus, 'active'),
            eq(user.accessState, 'active'),
          ),
        )
        .for('update')
        .limit(1)
    ).at(0)
    if (!person) throw new AuthorizationError()
    const now = new Date()
    const company = await getCompanyWorkday(now, tx)
    const start = await localAttendanceInstant(tx, data.start, company.timezone)
    const end = data.includeEnd
      ? await localAttendanceInstant(tx, data.end, company.timezone)
      : null
    if (
      !start ||
      start > now ||
      (data.includeEnd && (!end || end <= start || end > now))
    )
      throw new AttendanceWorkflowError(
        'დროის შუალედი არასწორია ან მომავალშია.',
      )
    const existing = (
      await tx
        .select()
        .from(attendanceSession)
        .where(
          and(
            eq(attendanceSession.employeeId, person.id),
            eq(attendanceSession.requestId, data.requestId),
          ),
        )
        .limit(1)
    ).at(0)
    if (existing) {
      if (
        existing.startedAt.getTime() !== start.getTime() ||
        (existing.endedAt?.getTime() ?? null) !== (end?.getTime() ?? null)
      )
        throw new AttendanceWorkflowError(
          'მოთხოვნა უკვე გამოყენებულია. განაახლეთ გვერდი.',
        )
      return { id: existing.id }
    }
    const workday = await getEmployeeWorkday(start, person.id, tx)
    if (
      workday.kind === 'unconfigured' ||
      !workday.effectiveFrom ||
      (workday.kind !== 'day_off' && (!workday.startsAt || !workday.endsAt))
    )
      throw new AttendanceWorkflowError(
        'არჩეული თარიღისთვის სამუშაო განრიგი არ არის განსაზღვრული.',
      )
    const overlap = (
      await tx
        .select({ id: attendanceSession.id })
        .from(attendanceSession)
        .where(
          and(
            eq(attendanceSession.employeeId, person.id),
            sql`${attendanceSession.startedAt} < ${end?.toISOString() ?? 'infinity'}::timestamptz and coalesce(${attendanceSession.endedAt}, 'infinity'::timestamptz) > ${start.toISOString()}::timestamptz`,
          ),
        )
        .limit(1)
    ).at(0)
    if (overlap)
      throw new AttendanceWorkflowError('დროის შუალედი სხვა ჩანაწერს ემთხვევა.')
    const snapshot = await sessionSettingSnapshot(tx)
    const hours = snapshot.maxOpenHours
    if (((end ?? now).getTime() - start.getTime()) / 1000 > hours * 3600)
      throw new AttendanceWorkflowError(
        `ერთი სამუშაო სესიის უწყვეტი ხანგრძლივობა ვერ გადააჭარბებს ${hours} საათს.`,
      )
    const expectedStartAt = workday.startsAt
      ? new Date(workday.startsAt)
      : start
    const expectedEndAt = workday.endsAt ? new Date(workday.endsAt) : start
    // The schema allows approve only with an end; the time outside the schedule is measured as
    // the review form measures it, from the schedule copied onto this record.
    const approved = data.approve && end !== null
    const approvedOutsideSeconds =
      approved && data.approveOutside
        ? sessionMetrics(
            start.toISOString(),
            end.toISOString(),
            expectedStartAt.toISOString(),
            expectedEndAt.toISOString(),
            end.toISOString(),
            snapshot,
          ).outsideSeconds
        : 0
    const createdRows = await tx
      .insert(attendanceSession)
      .values({
        employeeId: person.id,
        requestId: data.requestId,
        workDate: workday.date,
        timezone: workday.timezone,
        scheduleEffectiveFrom: workday.effectiveFrom,
        expectedStartAt,
        expectedEndAt,
        startedAt: start,
        endedAt: end,
        originalStartedAt: start,
        originalEndedAt: end,
        ...snapshot,
        reviewState: approved ? 'approved' : 'pending',
        approvedOutsideSeconds,
      })
      .returning({ id: attendanceSession.id })
    const created = createdRows.at(0)
    if (!created)
      throw new AttendanceWorkflowError('დასწრება ვერ შეინახა. სცადეთ ხელახლა.')
    await recordAttendanceAudit(
      tx,
      access.actor.id,
      created.id,
      'attendance.created',
      data.reason,
      {},
      { startedAt: start.toISOString(), endedAt: end?.toISOString() ?? null },
    )
    // A separate entry keeps the decision visible in the history, like a review would.
    if (approved)
      await recordAttendanceAudit(
        tx,
        access.actor.id,
        created.id,
        'attendance.approved',
        data.reason,
        { reviewState: 'pending', approvedOutsideSeconds: 0 },
        { reviewState: 'approved', approvedOutsideSeconds },
      )
    await deliverNotifications(tx, {
      eventKey: `attendance:manual:${created.id}`,
      recipientIds: [data.userId],
      actorId: access.actor.id,
      title: 'დასწრება ხელით აღირიცხა',
      body: approved
        ? `თქვენს დასწრების ისტორიას ${formatGeorgianDate(workday.date)} სამუშაო დღის დადასტურებული ჩანაწერი დაემატა.`
        : `თქვენს დასწრების ისტორიას ${formatGeorgianDate(workday.date)} სამუშაო დღის ჩანაწერი დაემატა.`,
      destination: {
        kind: 'attendance',
        userId: data.userId,
        workDate: workday.date,
      },
    })
    await signalRealtime(tx, { topic: 'attendance', subjectId: person.id })
    return created
  })
}
