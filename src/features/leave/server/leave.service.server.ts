import {
  deliverNotifications,
  settleNotifications,
} from '#/features/notifications/server/notifications.service.server'
import { preferDedicatedRecipients } from '#/features/notifications/notification-recipients'
import { getCompanyWorkday } from '#/features/scheduling/server/scheduling.service.server'
import '@tanstack/react-start/server-only'
import { businessTripTitleInRange } from '#/features/business-trips/server/business-trip-presence.server'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import type { RealtimeSignal } from '#/lib/realtime/realtime.schemas'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { formatGeorgianDate } from '#/lib/date-format'
import { leaveNotificationTitle } from '../leave.presentation'
import type { LeaveNotificationAction } from '../leave.presentation'
import {
  currentAuthorization,
  hasPermission,
} from '#/lib/authorization/permissions'
import type { Actor } from '#/lib/authorization/actor'
import {
  createLeaveSchema,
  leaveSearchSchema,
  reviewLeaveSchema,
  hasValidDayOffDates,
  singleDayError,
  cancelApprovedLeaveSchema,
  cancelLeaveSchema,
  correctLeaveSchema,
  closeSickLeaveSchema,
  hasValidLeaveRange,
  acknowledgeLeaveSchema,
} from '../leave.schemas'
import { isCancellableApprovedLeave } from '../leave.rules'
import * as repository from './leave.repository.server'
import type {
  AbsenceHistoryItem,
  ApprovedLeave,
  LeaveKind,
} from '../leave.types'
import { applyApprovedEarlyLeave } from '#/features/attendance/server/attendance-early-leave.server'
import {
  prepareDayOffAllowance,
  consumeDayOff,
  consumePaidVacation,
  correctPaidVacation,
  returnCancelledLeave,
} from './day-off-allowance.service.server'

/** Internal attendance read. The caller establishes an active employee and supplies their trusted account and company-local work date. */
export async function readApprovedLeaveForAttendance(
  tx: repository.LeaveTransaction,
  requesterId: string,
  date: string,
  lock = false,
): Promise<ApprovedLeave | null> {
  // Clock-in holds this through insertion so a concurrent vacation decision cannot bypass confirmation.
  if (lock) await repository.lockRequester(tx, requesterId)
  return repository.approvedForDate(tx, requesterId, date)
}

/** Company-local HH:MM of the requester's approved early leave on that date, or null. */
export async function readApprovedEarlyLeaveTime(
  tx: repository.LeaveTransaction,
  requesterId: string,
  date: string,
) {
  return repository.approvedEarlyLeaveTime(tx, requesterId, date)
}

/**
 * Whole-day absences, pending or approved, shown between attendance records. The caller has
 * already authorized reading this account's absences; notes and review details stay out.
 */
export async function readAbsencesForAttendance(
  tx: repository.LeaveTransaction,
  requesterId: string,
  range: { start?: string; end: string },
  limit = 31,
): Promise<AbsenceHistoryItem[]> {
  return repository.absencesInRange(tx, requesterId, range, limit)
}

export class LeaveWorkflowError extends Error {}
async function authorize(
  tx: repository.LeaveTransaction,
  actor: Actor | null,
  review = false,
  lock = false,
) {
  if (!actor) throw new AuthorizationError()
  const account = await repository.currentAccount(tx, actor.id, lock)
  if (
    !account ||
    account.state !== 'active' ||
    (account.employment && account.employment !== 'active')
  )
    throw new AuthorizationError()
  if (review && !hasPermission(currentAuthorization(account), 'leave.review'))
    throw new AuthorizationError()
  return actor
}
export async function listLeave(
  actor: Actor | null,
  input: unknown,
  review = false,
) {
  const search = leaveSearchSchema.parse(input)
  return repository.transact(
    async (tx) => {
      const current = await authorize(tx, actor, review)
      return repository.list(
        tx,
        review ? null : current.id,
        search,
        current.id,
        review && (await canCorrectOwnLeave(tx, current.id)),
      )
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}
/** Administrators and owners, who may already set their own limits, may shorten their own leave. */
async function canCorrectOwnLeave(
  tx: repository.LeaveTransaction,
  actorId: string,
) {
  const account = await repository.currentAccount(tx, actorId)
  return (
    !!account &&
    hasPermission(currentAuthorization(account), 'leave.allowance.manage.self')
  )
}
/**
 * Refuses dates taken by another request or a business trip (business trip decision 12: a trip
 * day cannot also be an absence). The caller holds the requester lock, the one a trip save takes
 * too, so the two never pass each other's check.
 */
async function assertDatesAvailable(
  tx: repository.LeaveTransaction,
  request: { id: string; requesterId: string; kind: LeaveKind },
  dates: { startDate: string; endDate: string | null },
) {
  if (
    await repository.overlaps(
      tx,
      request.requesterId,
      dates.startDate,
      dates.endDate,
      request.id,
    )
  )
    throw new LeaveWorkflowError(
      'თარიღები ემთხვევა თანამშრომლის სხვა მომლოდინე ან დამტკიცებულ მოთხოვნას.',
    )
  if (request.kind === 'early_leave') return
  const tripTitle = await businessTripTitleInRange(
    tx,
    request.requesterId,
    dates.startDate,
    dates.endDate,
  )
  if (tripTitle)
    throw new LeaveWorkflowError(
      `თანამშრომელი ამ დღეებში მივლინებაშია (${tripTitle}). ჯერ შეცვალეთ მივლინება.`,
    )
}
function facts(value: {
  kind: string
  startDate: string
  endDate: string | null
  leaveTime: string | null
  status: string
  revision: number
  chargedVacationDays: number
}) {
  return {
    kind: value.kind,
    startDate: value.startDate,
    endDate: value.endDate,
    leaveTime: value.leaveTime,
    status: value.status,
    revision: value.revision,
    chargedVacationDays: value.chargedVacationDays,
  }
}
export async function createLeave(actor: Actor | null, input: unknown) {
  const data = createLeaveSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, false, true)
    await repository.lockRequester(tx, current.id)
    // Recheck employment after obtaining the serialization lock.
    await authorize(tx, actor)
    if (await repository.overlaps(tx, current.id, data.startDate, data.endDate))
      throw new LeaveWorkflowError(
        'ამ თარიღებში უკვე გაქვთ მომლოდინე ან დამტკიცებული მოთხოვნა.',
      )
    const saved = await repository.insert(tx, {
      ...data,
      requesterId: current.id,
    })
    await repository.audit(tx, {
      requestId: saved.id,
      actorId: current.id,
      action: 'created',
      reason: 'მოთხოვნის გაგზავნა',
      before: null,
      after: facts(saved),
    })
    await notifyLeave(tx, saved, current.id, 'created', true)
    return { id: saved.id }
  })
}
export async function reviewLeave(actor: Actor | null, input: unknown) {
  const data = reviewLeaveSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, true, true)
    const found = await repository.requestById(tx, data.id)
    if (!found) throw new LeaveWorkflowError('მოთხოვნა ვერ მოიძებნა.')
    if (found.requesterId === current.id)
      throw new LeaveWorkflowError('საკუთარი მოთხოვნის განხილვა შეუძლებელია.')
    // Only Day off and paid vacation draw on an allowance.
    const allowance =
      data.action === 'approved' &&
      (found.kind === 'day_off' || found.kind === 'vacation')
        ? await prepareDayOffAllowance(tx)
        : null
    await repository.lockRequester(tx, found.requesterId)
    await authorize(tx, actor, true)
    const request = await repository.requestById(tx, data.id)
    if (
      !request ||
      request.status !== 'pending' ||
      request.revision !== data.revision
    )
      throw new LeaveWorkflowError(
        'მოთხოვნა უკვე შეიცვალა ან განხილულია. განაახლეთ სია და სცადეთ ხელახლა.',
      )
    // The reviewer may change an early leave's time; every other kind keeps none.
    const leaveTime =
      request.kind === 'early_leave'
        ? (data.leaveTime ?? request.leaveTime?.slice(0, 5) ?? null)
        : null
    if (request.kind === 'early_leave' && !leaveTime)
      throw new LeaveWorkflowError('მიუთითეთ წასვლის დრო.')
    if (
      data.action === 'modified' &&
      data.startDate === request.startDate &&
      data.endDate === request.endDate &&
      leaveTime === (request.leaveTime?.slice(0, 5) ?? null)
    )
      throw new LeaveWorkflowError('შეცვალეთ თარიღები შენახვამდე.')
    // Request type comes from persistence, never from reviewer-controlled input.
    if (request.kind !== 'sick_leave' && data.endDate === null)
      throw new LeaveWorkflowError('მიუთითეთ დასრულების თარიღი.')
    if (!hasValidLeaveRange({ ...data, kind: request.kind }))
      throw new LeaveWorkflowError('გადაამოწმეთ თარიღების პერიოდი.')
    if (!hasValidDayOffDates({ ...data, kind: request.kind }))
      throw new LeaveWorkflowError(singleDayError)
    if (data.action !== 'rejected')
      await assertDatesAvailable(tx, request, data)
    if (allowance && request.kind === 'day_off')
      await consumeDayOff(
        tx,
        allowance,
        request.requesterId,
        current.id,
        request.id,
      )
    const chargedVacationDays =
      allowance && request.kind === 'vacation' && data.endDate !== null
        ? await consumePaidVacation(
            tx,
            allowance,
            request.requesterId,
            current.id,
            request.id,
            data.startDate,
            data.endDate,
          )
        : 0
    const saved = await repository.update(tx, request.id, data.revision, {
      chargedVacationDays,
      startDate: data.startDate,
      endDate: data.endDate,
      leaveTime,
      status: data.action === 'modified' ? 'pending' : data.action,
      reviewerId: current.id,
      reviewReason: data.reason,
      reviewedAt: new Date(),
    })
    if (!saved)
      throw new LeaveWorkflowError('მოთხოვნა შეიცვალა. განაახლეთ სია.')
    // An approved early leave becomes that day's scheduled end in attendance, atomically.
    if (
      saved.status === 'approved' &&
      saved.kind === 'early_leave' &&
      leaveTime
    )
      await applyApprovedEarlyLeave(tx, {
        userId: saved.requesterId,
        date: saved.startDate,
        leaveTime,
      })
    await repository.audit(tx, {
      requestId: saved.id,
      actorId: current.id,
      action: data.action,
      reason: data.reason,
      before: facts(request),
      after: facts(saved),
    })
    await notifyLeave(tx, saved, current.id, data.action, false, data.reason)
    return { id: saved.id }
  })
}

/**
 * Changes the dates of an approved request, for example when the last day was entered one day too
 * late. The approval itself stands. A vacation is recounted for the new dates and the difference
 * is returned to or taken from the balance in the same transaction; attendance and live payroll
 * read the approved dates, so they follow. An early leave is excluded because its approval already
 * changed that day's attendance session.
 */
export async function correctLeave(actor: Actor | null, input: unknown) {
  const data = correctLeaveSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, true, true)
    const found = await repository.requestById(tx, data.id)
    if (!found) throw new LeaveWorkflowError('მოთხოვნა ვერ მოიძებნა.')
    // Same lock order as a review: the company allowance policy first, then the requester.
    const allowance =
      found.kind === 'vacation' ? await prepareDayOffAllowance(tx) : null
    await repository.lockRequester(tx, found.requesterId)
    await authorize(tx, actor, true)
    const request = await repository.requestById(tx, data.id)
    if (
      !request ||
      request.status !== 'approved' ||
      request.revision !== data.revision
    )
      throw new LeaveWorkflowError(
        'მოთხოვნა უკვე შეიცვალა. განაახლეთ სია და სცადეთ ხელახლა.',
      )
    if (request.kind === 'early_leave')
      throw new LeaveWorkflowError(
        'დამტკიცებული ადრე წასვლა აქედან არ იცვლება. საჭიროების შემთხვევაში შეასწორეთ დასწრების ჩანაწერი.',
      )
    if (
      data.startDate === request.startDate &&
      data.endDate === request.endDate
    )
      throw new LeaveWorkflowError('შეცვალეთ თარიღები შენახვამდე.')
    if (request.kind !== 'sick_leave' && data.endDate === null)
      throw new LeaveWorkflowError('მიუთითეთ დასრულების თარიღი.')
    if (!hasValidLeaveRange({ ...data, kind: request.kind }))
      throw new LeaveWorkflowError('გადაამოწმეთ თარიღების პერიოდი.')
    if (!hasValidDayOffDates({ ...data, kind: request.kind }))
      throw new LeaveWorkflowError(singleDayError)
    const own = request.requesterId === current.id
    if (own) {
      if (!(await canCorrectOwnLeave(tx, current.id)))
        throw new LeaveWorkflowError(
          'საკუთარი შვებულების შესწორება შეუძლებელია. მიმართეთ სხვა განმხილველს.',
        )
      // Days nobody else approved would be self-approval, so one's own leave only gets shorter.
      if (
        data.startDate < request.startDate ||
        (request.endDate !== null &&
          (data.endDate === null || data.endDate > request.endDate))
      )
        throw new LeaveWorkflowError(
          'საკუთარი შვებულების მხოლოდ შემცირება შეგიძლიათ. დამატებითი დღეებისთვის გააგზავნეთ ახალი მოთხოვნა.',
        )
    }
    await assertDatesAvailable(tx, request, data)
    const chargedVacationDays =
      allowance && data.endDate !== null
        ? await correctPaidVacation(
            tx,
            allowance,
            request.requesterId,
            current.id,
            request.id,
            data.startDate,
            data.endDate,
            request.chargedVacationDays,
          )
        : request.chargedVacationDays
    const saved = await repository.correct(
      tx,
      request.id,
      data.revision,
      {
        startDate: data.startDate,
        endDate: data.endDate,
        chargedVacationDays,
      },
      own,
    )
    if (!saved)
      throw new LeaveWorkflowError('მოთხოვნა შეიცვალა. განაახლეთ სია.')
    await repository.audit(tx, {
      requestId: saved.id,
      actorId: current.id,
      action: 'corrected',
      reason: data.reason || 'დამტკიცებული თარიღების შესწორება',
      before: facts(request),
      after: facts(saved),
    })
    // The employee hears about their corrected dates; a change to one's own leave goes to reviewers.
    await notifyLeave(tx, saved, current.id, 'modified', own, data.reason)
    return { id: saved.id }
  })
}

/**
 * Cancels an approved one-day request, for example a day off the employee worked after all. The
 * day becomes an ordinary day again: attendance and live payroll read approved requests only, so
 * an unpaid day stops reducing the salary, and a used Day off or vacation day returns to the
 * balance in the same transaction.
 */
export async function cancelApprovedLeave(actor: Actor | null, input: unknown) {
  const data = cancelApprovedLeaveSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, true, true)
    const found = await repository.requestById(tx, data.id)
    if (!found) throw new LeaveWorkflowError('მოთხოვნა ვერ მოიძებნა.')
    // Same lock order as a review: the company allowance policy first, then the requester.
    const allowance =
      found.kind === 'day_off' || found.kind === 'vacation'
        ? await prepareDayOffAllowance(tx)
        : null
    await repository.lockRequester(tx, found.requesterId)
    await authorize(tx, actor, true)
    const request = await repository.requestById(tx, data.id)
    if (
      !request ||
      request.status !== 'approved' ||
      request.revision !== data.revision
    )
      throw new LeaveWorkflowError(
        'მოთხოვნა უკვე შეიცვალა. განაახლეთ სია და სცადეთ ხელახლა.',
      )
    if (request.kind === 'early_leave')
      throw new LeaveWorkflowError(
        'დამტკიცებული ადრე წასვლა აქედან არ უქმდება. საჭიროების შემთხვევაში შეასწორეთ დასწრების ჩანაწერი.',
      )
    if (!isCancellableApprovedLeave(request))
      throw new LeaveWorkflowError(
        'მხოლოდ ერთდღიანი დამტკიცებული მოთხოვნის გაუქმება შეგიძლიათ. უფრო გრძელი პერიოდი შეამცირეთ თარიღების შესწორებით.',
      )
    const own = request.requesterId === current.id
    if (own && !(await canCorrectOwnLeave(tx, current.id)))
      throw new LeaveWorkflowError(
        'საკუთარი დამტკიცებული მოთხოვნის გაუქმება შეუძლებელია. მიმართეთ სხვა განმხილველს.',
      )
    const { kind } = request
    if (allowance && (kind === 'day_off' || kind === 'vacation'))
      await returnCancelledLeave(
        tx,
        allowance,
        { ...request, kind },
        current.id,
      )
    const saved = await repository.cancelApproved(
      tx,
      request.id,
      data.revision,
      { actorId: current.id, reason: data.reason, seenByRequester: own },
    )
    if (!saved)
      throw new LeaveWorkflowError('მოთხოვნა შეიცვალა. განაახლეთ სია.')
    await repository.audit(tx, {
      requestId: saved.id,
      actorId: current.id,
      action: 'cancelled',
      reason: data.reason || 'დამტკიცებული მოთხოვნის გაუქმება',
      before: facts(request),
      after: facts(saved),
    })
    await notifyLeave(tx, saved, current.id, 'cancelled', own, data.reason)
    return { id: saved.id }
  })
}

export async function cancelLeave(actor: Actor | null, input: unknown) {
  const data = cancelLeaveSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, false, true)
    // The same lock as submission/review makes cancellation and review mutually exclusive.
    await repository.lockRequester(tx, current.id)
    const request = await repository.requestById(tx, data.id)
    if (!request || request.requesterId !== current.id)
      throw new AuthorizationError()
    if (
      request.status !== 'pending' ||
      request.reviewedAt !== null ||
      request.revision !== data.revision
    )
      throw new LeaveWorkflowError(
        'გაუქმება შეუძლებელია: მოთხოვნა უკვე შეიცვალა ან განხილულია. განაახლეთ სია.',
      )
    const saved = await repository.cancel(
      tx,
      request.id,
      current.id,
      data.revision,
    )
    if (!saved)
      throw new LeaveWorkflowError('მოთხოვნა შეიცვალა. განაახლეთ სია.')
    await repository.audit(tx, {
      requestId: saved.id,
      actorId: current.id,
      action: 'cancelled',
      reason: 'მოთხოვნა გაუქმებულია თანამშრომლის მიერ',
      before: facts(request),
      after: facts(saved),
    })
    await notifyLeave(tx, saved, current.id, 'cancelled', true)
    return { id: saved.id }
  })
}

/** The requester reports their return date; HR may close on their behalf. This cannot extend a previously approved finite absence. */
export async function closeSickLeave(actor: Actor | null, input: unknown) {
  const data = closeSickLeaveSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor, false, true)
    const found = await repository.requestById(tx, data.id)
    if (!found) throw new LeaveWorkflowError('ბიულეტენი ვერ მოიძებნა.')
    if (found.requesterId !== current.id) await authorize(tx, actor, true, true)
    await repository.lockRequester(tx, found.requesterId)
    const request = await repository.requestById(tx, data.id)
    if (
      !request ||
      request.kind !== 'sick_leave' ||
      request.endDate !== null ||
      !['pending', 'approved'].includes(request.status) ||
      request.revision !== data.revision
    )
      throw new LeaveWorkflowError(
        'ბიულეტენი უკვე შეიცვალა ან დახურულია. განაახლეთ სია.',
      )
    const today = (await getCompanyWorkday(new Date(), tx)).date
    if (data.endDate < request.startDate || data.endDate > today)
      throw new LeaveWorkflowError(
        'დასრულება უნდა იყოს დაწყების თარიღსა და დღევანდელ თარიღს შორის.',
      )
    const saved = await repository.closeSick(
      tx,
      request.id,
      data.revision,
      data.endDate,
      request.requesterId === current.id,
    )
    if (!saved)
      throw new LeaveWorkflowError('ბიულეტენი შეიცვალა. განაახლეთ სია.')
    await repository.audit(tx, {
      requestId: saved.id,
      actorId: current.id,
      action: 'closed',
      reason: 'ბიულეტენის დასრულების თარიღის დაფიქსირება',
      before: facts(request),
      after: facts(saved),
    })
    await notifyLeave(
      tx,
      saved,
      current.id,
      'closed',
      saved.requesterId === current.id,
    )
    return { id: saved.id }
  })
}

/** Reviewer indicators follow the same grants as the review notifications and sidebar link. */
function canReviewLeave(
  account: NonNullable<Awaited<ReturnType<typeof repository.currentAccount>>>,
) {
  const authorization = currentAuthorization(account)
  return (
    hasPermission(authorization, 'leave.review') &&
    hasPermission(authorization, 'manage.access')
  )
}

/**
 * Indicator flags for one account, recomputed from current grants on every event. A change to
 * someone else's request yields nothing for an account that may not review it, so streams
 * never learn about requests outside their scope.
 */
export async function leaveRealtimeState(
  actor: Actor,
  signal?: RealtimeSignal,
) {
  return repository.transact(
    async (tx) => {
      const account = await repository.currentAccount(tx, actor.id)
      if (
        !account ||
        account.state !== 'active' ||
        (account.employment && account.employment !== 'active')
      )
        return null
      const reviewer = canReviewLeave(account)
      let changed = false
      if (signal?.subjectId) {
        const requesterId = await repository.requesterOf(tx, signal.subjectId)
        if (!requesterId || (!reviewer && requesterId !== actor.id)) return null
        changed = true
      }
      return {
        changed,
        hasPendingLeaveRequests:
          reviewer && (await repository.hasPendingReview(tx, actor.id)),
        hasUnreadOwnLeave: await repository.hasUnreadOwn(tx, actor.id),
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

/** Records the revisions the requester's own list displayed; idempotent and owner-scoped. */
export async function acknowledgeOwnLeave(actor: Actor | null, input: unknown) {
  const data = acknowledgeLeaveSchema.parse(input)
  return repository.transact(async (tx) => {
    const current = await authorize(tx, actor)
    const changed = await repository.acknowledgeOwn(tx, current.id, data.items)
    // Only this account's streams need to clear their dot; no subject means no list refresh.
    if (changed)
      await signalRealtime(tx, { topic: 'leave', recipientId: current.id })
    return { changed }
  })
}

async function notifyLeave(
  tx: repository.LeaveTransaction,
  saved: {
    id: string
    kind: LeaveKind
    revision: number
    requesterId: string
    startDate: string
    endDate: string | null
    leaveTime: string | null
  },
  actorId: string,
  action: LeaveNotificationAction,
  review: boolean,
  reason = '',
) {
  // Every connected account recomputes its own indicator state once this transaction commits.
  await signalRealtime(tx, { topic: 'leave', subjectId: saved.id })
  // Earlier reviewer copies (the submission, a cancellation) are handled by this change, so they
  // no longer wait unread for every other reviewer. The requester's own entries stay as they are.
  await settleNotifications(tx, `leave:${saved.id}:`, saved.requesterId)
  const input = {
    eventKey: `leave:${saved.id}:${saved.revision}:${action}`,
    actorId,
    title: leaveNotificationTitle(saved.kind, action),
    body: `${formatGeorgianDate(saved.startDate)}${
      saved.leaveTime
        ? `, ${saved.leaveTime.slice(0, 5)}-დან`
        : saved.endDate
          ? ` - ${formatGeorgianDate(saved.endDate)}`
          : ''
    }.${reason ? ` ${reason}` : ''}`,
    destination: { kind: 'leave' as const, requestId: saved.id, review },
    // Reviewers see whose request it is; the requester's own copy carries no subject.
    subjectUserId: saved.requesterId,
  }
  if (review) {
    // Reviewers are a handful of accounts, so collect them to prefer HR over administrators.
    // The actor and requester are left out first, so HR's own request falls back to others.
    const reviewers = []
    for await (const page of repository.notificationReviewerPages(tx))
      reviewers.push(
        ...page.filter(
          (account) =>
            account.id !== actorId && account.id !== saved.requesterId,
        ),
      )
    await deliverNotifications(tx, {
      ...input,
      recipientIds: preferDedicatedRecipients(reviewers, 'leave.review').map(
        (account) => account.id,
      ),
    })
  } else
    await deliverNotifications(tx, {
      ...input,
      recipientIds: [saved.requesterId],
    })
}
