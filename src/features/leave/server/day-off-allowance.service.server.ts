import {
  availableVacationDays,
  chargeableVacationDays,
} from '../vacation-allowance.rules'
import {
  combinedLeaveBalance,
  creditDayOff,
  debitDayOff,
  debitVacation,
} from '../leave-balance.rules'
import type { StoredLeaveBalance } from '../leave-balance.rules'
import '@tanstack/react-start/server-only'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  currentAuthorization,
  hasPermission,
} from '#/lib/authorization/permissions'
import {
  getCompanyWorkday,
  getVacationWorkingDates,
} from '#/features/scheduling/server/scheduling.service.server'
import type { Actor } from '#/lib/authorization/actor'
import type { Permission } from '#/lib/authorization/permissions'
import {
  adjustDayOffBalanceSchema,
  allowanceTargetSchema,
  saveDayOffSettingSchema,
  dayOffDaysSchema,
} from '../day-off-allowance.schemas'
import type { DayOffBalanceView } from '../day-off-allowance.schemas'
import * as leaveRepository from './leave.repository.server'
import * as repository from './day-off-allowance.repository.server'

type Tx = leaveRepository.LeaveTransaction
export class DayOffAllowanceError extends Error {}

async function authorize(tx: Tx, actor: Actor | null, permission?: Permission) {
  if (!actor) throw new AuthorizationError()
  const account = await leaveRepository.currentAccount(tx, actor.id, true)
  const authorization = account ? currentAuthorization(account) : null
  if (
    !account ||
    !authorization ||
    account.state !== 'active' ||
    account.employment === 'inactive' ||
    (permission && !hasPermission(authorization, permission))
  )
    throw new AuthorizationError()
  return { actor, authorization }
}
/** Acquire the company policy before requester locks in every writer; settings changes take its exclusive lock. */
export async function prepareDayOffAllowance(tx: Tx, write = true) {
  const policy = await repository.settings(tx, write ? 'share' : false)
  if (!policy) throw new DayOffAllowanceError('Day off წესი ვერ მოიძებნა.')
  const workday = await getCompanyWorkday(new Date(), tx)
  return {
    policy,
    year: Number(workday.date.slice(0, 4)),
    timezone: workday.timezone,
  }
}
type Context = Awaited<ReturnType<typeof prepareDayOffAllowance>>
function effective(
  row: { annualDays: number; remainingDays: number; periodYear: number },
  context: Context,
) {
  return context.policy.resetYearly && row.periodYear < context.year
    ? row.annualDays
    : row.remainingDays
}
async function snapshot(
  tx: Tx,
  userId: string,
  context: Context,
  lock = false,
) {
  const row = await repository.balance(tx, userId, lock)
  if (row) return row
  const used = await repository.approvedCount(
    tx,
    userId,
    context.year,
    context.timezone,
    context.policy.resetYearly,
  )
  // The combined vacation pool also pays for this year's approved day offs.
  const dayOffsThisYear = context.policy.resetYearly
    ? used
    : await repository.approvedCount(
        tx,
        userId,
        context.year,
        context.timezone,
        true,
      )
  return {
    userId,
    annualDays: context.policy.defaultDays,
    remainingDays: Math.max(0, context.policy.defaultDays - used),
    periodYear: context.year,
    vacationAnnualDays: context.policy.defaultVacationDays,
    vacationRemainingDays: Math.max(
      0,
      context.policy.defaultVacationDays -
        dayOffsThisYear -
        (await repository.approvedVacationDays(
          tx,
          userId,
          context.year,
          context.timezone,
        )),
    ),
    vacationPeriodYear: context.year,
    revision: 0,
  }
}
type BalanceRow = Awaited<ReturnType<typeof snapshot>>
/** Effective stored balances after due resets and credits, before the combined cap. */
function stored(row: BalanceRow, context: Context): StoredLeaveBalance {
  return {
    dayOffAnnualDays: row.annualDays,
    dayOffRemainingDays: effective(row, context),
    vacationAnnualDays: row.vacationAnnualDays,
    vacationRemainingDays: availableVacationDays(row, context.year),
  }
}
/** Every reader (dashboard, /leave, employee profiles, audits) gets the same combined projection. */
function view(row: BalanceRow, context: Context): DayOffBalanceView {
  const combined = combinedLeaveBalance(stored(row, context))
  return {
    annualDays: row.annualDays,
    remainingDays: combined.dayOffRemainingDays,
    revision: row.revision,
    year: context.year,
    resetYearly: context.policy.resetYearly,
    vacationAnnualDays: row.vacationAnnualDays,
    vacationRemainingDays: combined.vacationRemainingDays,
    includedDayOffDays: combined.includedDayOffDays,
  }
}
const dayOffAllowanceMessage =
  'Day off-ის წლიური ლიმიტი შვებულების წლიურ ლიმიტს ვერ აღემატება, რადგან შვებულების დღეები Day off-ებსაც მოიცავს.'
async function auditDueCredits(
  tx: Tx,
  row: BalanceRow,
  context: Context,
  after: DayOffBalanceView,
) {
  if (context.policy.resetYearly && row.periodYear < context.year)
    await repository.audit(tx, {
      actorId: null,
      targetUserId: row.userId,
      action: 'reset',
      reason: 'ბალანსის წლიური განახლება',
      before: { remainingDays: row.remainingDays, year: row.periodYear },
      after,
    })
  if (row.vacationPeriodYear < context.year)
    await repository.audit(tx, {
      actorId: null,
      targetUserId: row.userId,
      action: 'vacation_credited',
      reason: 'შვებულების წლიური ლიმიტის დამატება',
      before: {
        vacationRemainingDays: row.vacationRemainingDays,
        year: row.vacationPeriodYear,
      },
      after,
    })
}
/** Provisioning already authorizes the account transaction, including operator-only bootstrap. */
export async function initializeEmployeeDayOffBalance(
  tx: Tx,
  userId: string,
  initialDays: number | null,
  actorId: string | null,
) {
  const context = await prepareDayOffAllowance(tx)
  const days =
    initialDays === null
      ? context.policy.defaultDays
      : dayOffDaysSchema.parse(initialDays)
  const row = await repository.initialize(tx, {
    userId,
    annualDays: days,
    remainingDays: days,
    periodYear: context.year,
    vacationAnnualDays: context.policy.defaultVacationDays,
    vacationRemainingDays: context.policy.defaultVacationDays,
    vacationPeriodYear: context.year,
  })
  await repository.audit(tx, {
    actorId,
    targetUserId: userId,
    action: 'initialized',
    reason: 'Day off საწყისი ლიმიტი',
    before: null,
    after: view(row, context),
  })
}
/** Vacation approval owns the transaction and requester advisory lock. Consume exactly once with the pending-to-approved transition. */
export async function consumeDayOff(
  tx: Tx,
  context: Context,
  userId: string,
  actorId: string,
  requestId: string,
) {
  let row = await repository.balance(tx, userId, true)
  if (!row)
    row = await repository.initialize(tx, await snapshot(tx, userId, context))
  const before = view(row, context)
  const debit = debitDayOff(stored(row, context))
  if (!debit.ok)
    throw new DayOffAllowanceError(
      debit.reason === 'day_off_exhausted'
        ? 'თანამშრომლის Day off ბალანსი ამოწურულია.'
        : 'Day off-ის დამტკიცება შეუძლებელია: შვებულების საერთო ბალანსი, რომელიც Day off-ებსაც მოიცავს, ამოწურულია.',
    )
  await auditDueCredits(tx, row, context, before)
  // Both balances change in one revisioned write so the combined pool cannot drift.
  const saved = await repository.saveBalance(tx, userId, row.revision, {
    annualDays: row.annualDays,
    remainingDays: debit.dayOffRemainingDays,
    periodYear: context.year,
    vacationAnnualDays: row.vacationAnnualDays,
    vacationRemainingDays: debit.vacationRemainingDays,
    vacationPeriodYear: context.year,
  })
  if (!saved)
    throw new DayOffAllowanceError('ბალანსი შეიცვალა. განაახლეთ მონაცემები.')
  await repository.audit(tx, {
    actorId,
    targetUserId: userId,
    action: 'consumed',
    reason: 'Day off მოთხოვნის დამტკიცება',
    before,
    after: { ...view(saved, context), requestId },
  })
}
export async function readDayOffSettings(actor: Actor | null) {
  return leaveRepository.transact(async (tx) => {
    await authorize(tx, actor)
    const context = await prepareDayOffAllowance(tx, false)
    return { ...context.policy, year: context.year }
  })
}
export async function readOwnDayOffBalance(actor: Actor | null) {
  return leaveRepository.transact(async (tx) => {
    const { actor: current } = await authorize(tx, actor)
    const context = await prepareDayOffAllowance(tx, false)
    return view(await snapshot(tx, current.id, context), context)
  })
}
export async function readEmployeeDayOffBalance(
  actor: Actor | null,
  input: unknown,
) {
  const data = allowanceTargetSchema.parse(input)
  return leaveRepository.transact(async (tx) => {
    await authorize(tx, actor, 'employees.manage')
    if (!(await leaveRepository.currentAccount(tx, data.userId)))
      throw new DayOffAllowanceError('თანამშრომელი ვერ მოიძებნა.')
    const context = await prepareDayOffAllowance(tx, false)
    return view(await snapshot(tx, data.userId, context), context)
  })
}
export async function adjustEmployeeDayOffBalance(
  actor: Actor | null,
  input: unknown,
) {
  const data = adjustDayOffBalanceSchema.parse(input)
  return leaveRepository.transact(async (tx) => {
    const { actor: current, authorization } = await authorize(
      tx,
      actor,
      'employees.manage',
    )
    if (
      current.id === data.userId &&
      !hasPermission(authorization, 'leave.allowance.manage.self')
    )
      throw new DayOffAllowanceError('საკუთარი ლიმიტების შეცვლა შეუძლებელია.')
    const context = await prepareDayOffAllowance(tx)
    await leaveRepository.lockRequester(tx, data.userId)
    if (!(await leaveRepository.currentAccount(tx, data.userId)))
      throw new DayOffAllowanceError('თანამშრომელი ვერ მოიძებნა.')
    let row = await repository.balance(tx, data.userId, true)
    if (!row)
      row = await repository.initialize(
        tx,
        await snapshot(tx, data.userId, context),
      )
    if (row.revision !== data.revision || data.year !== context.year)
      throw new DayOffAllowanceError('ბალანსი შეიცვალა. განაახლეთ მონაცემები.')
    const before = view(row, context)
    const vacationAnnualDays = data.vacationAnnualDays ?? row.vacationAnnualDays
    if (data.annualDays > vacationAnnualDays)
      throw new DayOffAllowanceError(dayOffAllowanceMessage)
    // HR sets both stored balances explicitly; reads still cap day offs by the combined pool.
    const saved = await repository.saveBalance(tx, data.userId, data.revision, {
      annualDays: data.annualDays,
      remainingDays: data.remainingDays,
      periodYear: context.year,
      vacationAnnualDays,
      vacationRemainingDays:
        data.vacationRemainingDays ?? availableVacationDays(row, context.year),
      vacationPeriodYear: context.year,
    })
    if (!saved)
      throw new DayOffAllowanceError('ბალანსი შეიცვალა. განაახლეთ მონაცემები.')
    await repository.audit(tx, {
      actorId: current.id,
      targetUserId: data.userId,
      action: 'adjusted',
      reason: data.reason || 'Day off-ისა და შვებულების ლიმიტების განახლება',
      before,
      after: view(saved, context),
    })
    return view(saved, context)
  })
}
export async function saveDayOffSettings(actor: Actor | null, input: unknown) {
  const data = saveDayOffSettingSchema.parse(input)
  return leaveRepository.transact(async (tx) => {
    const { actor: current } = await authorize(tx, actor, 'leave.configure')
    const policy = await repository.settings(tx, 'update')
    if (!policy || policy.revision !== data.revision)
      throw new DayOffAllowanceError('წესი შეიცვალა. განაახლეთ მონაცემები.')
    if (
      data.defaultDays >
      (data.defaultVacationDays ?? policy.defaultVacationDays)
    )
      throw new DayOffAllowanceError(dayOffAllowanceMessage)
    const workday = await getCompanyWorkday(new Date(), tx)
    const year = Number(workday.date.slice(0, 4))
    if (policy.resetYearly !== data.resetYearly) {
      // Preserve each effective balance before changing how future years are interpreted.
      await repository.materializePolicyTransition(tx, policy.resetYearly, year)
    }
    const saved = await repository.saveSettings(
      tx,
      data.revision,
      data.defaultDays,
      data.resetYearly,
      data.defaultVacationDays ?? policy.defaultVacationDays,
    )
    if (!saved)
      throw new DayOffAllowanceError('წესი შეიცვალა. განაახლეთ მონაცემები.')
    await repository.audit(tx, {
      actorId: current.id,
      targetUserId: null,
      action: 'configured',
      reason: 'Day off-ისა და შვებულების ლიმიტების ცვლილება',
      before: policy,
      after: saved,
    })
    return { ...saved, year }
  })
}

/** Approval serializes with adjustments and stores a permanent charge based on the employee schedule and statutory holidays. */
export async function consumePaidVacation(
  tx: Tx,
  context: Context,
  userId: string,
  actorId: string,
  requestId: string,
  startDate: string,
  endDate: string,
) {
  return chargePaidVacation(
    tx,
    context,
    { userId, actorId, requestId, startDate, endDate },
    null,
  )
}

/**
 * Recounts an approved vacation for its corrected dates and moves only the difference: fewer days
 * return to the combined pool, more days are taken from it. Returns the new total charge.
 */
export async function correctPaidVacation(
  tx: Tx,
  context: Context,
  userId: string,
  actorId: string,
  requestId: string,
  startDate: string,
  endDate: string,
  chargedDays: number,
) {
  return chargePaidVacation(
    tx,
    context,
    { userId, actorId, requestId, startDate, endDate },
    chargedDays,
  )
}

/**
 * Gives back what an approved request used when a reviewer cancels it, in the cancelling
 * transaction. Called while the request is still approved, so a balance created here for an old
 * account first counts the day as used. Other kinds use no balance and must not call this.
 */
export async function returnCancelledLeave(
  tx: Tx,
  context: Context,
  request: {
    id: string
    requesterId: string
    kind: 'day_off' | 'vacation'
    reviewedAt: Date | null
    chargedVacationDays: number
  },
  actorId: string,
) {
  if (request.kind === 'vacation' && request.chargedVacationDays === 0) return
  const userId = request.requesterId
  const approvedYear = request.reviewedAt
    ? Number((await getCompanyWorkday(request.reviewedAt, tx)).date.slice(0, 4))
    : context.year
  let row = await repository.balance(tx, userId, true)
  if (!row)
    row = await repository.initialize(tx, await snapshot(tx, userId, context))
  const before = view(row, context)
  const balance = stored(row, context)
  const credit =
    request.kind === 'day_off'
      ? creditDayOff(
          balance,
          !context.policy.resetYearly || approvedYear === context.year,
        )
      : {
          dayOffRemainingDays: balance.dayOffRemainingDays,
          vacationRemainingDays:
            balance.vacationRemainingDays + request.chargedVacationDays,
        }
  await auditDueCredits(tx, row, context, before)
  const saved = await repository.saveBalance(tx, userId, row.revision, {
    annualDays: row.annualDays,
    remainingDays: credit.dayOffRemainingDays,
    periodYear: context.year,
    vacationAnnualDays: row.vacationAnnualDays,
    vacationRemainingDays: credit.vacationRemainingDays,
    vacationPeriodYear: context.year,
  })
  if (!saved)
    throw new DayOffAllowanceError('ბალანსი შეიცვალა. განაახლეთ მონაცემები.')
  await repository.audit(tx, {
    actorId,
    targetUserId: userId,
    action: 'returned',
    reason: 'დამტკიცებული მოთხოვნის გაუქმება',
    before,
    after: { ...view(saved, context), requestId: request.id },
  })
}

/** `previousCharge` is null for a first approval and the days already debited for a correction. */
async function chargePaidVacation(
  tx: Tx,
  context: Context,
  {
    userId,
    actorId,
    requestId,
    startDate,
    endDate,
  }: {
    userId: string
    actorId: string
    requestId: string
    startDate: string
    endDate: string
  },
  previousCharge: number | null,
) {
  await leaveRepository.currentAccount(tx, userId, true)
  const dates = await getVacationWorkingDates(tx, userId, startDate, endDate)
  if (dates.some((day) => !day.configured))
    throw new DayOffAllowanceError(
      'შვებულების დასათვლელად ჯერ განსაზღვრეთ თანამშრომლის სამუშაო განრიგი.',
    )
  const days = chargeableVacationDays(dates)
  if (days === previousCharge) return days
  let row = await repository.balance(tx, userId, true)
  if (!row)
    row = await repository.initialize(tx, await snapshot(tx, userId, context))
  const before = view(row, context)
  const debit = debitVacation(
    stored(row, context),
    days - (previousCharge ?? 0),
  )
  if (!debit.ok)
    throw new DayOffAllowanceError(
      'შვებულების ბალანსი არასაკმარისია მოთხოვნილი კალენდარული დღეებისთვის. ბალანსი Day off-ებსაც მოიცავს.',
    )
  await auditDueCredits(tx, row, context, before)
  const saved = await repository.saveBalance(tx, userId, row.revision, {
    annualDays: row.annualDays,
    remainingDays: debit.dayOffRemainingDays,
    periodYear: context.year,
    vacationRemainingDays: debit.vacationRemainingDays,
    vacationAnnualDays: row.vacationAnnualDays,
    vacationPeriodYear: context.year,
  })
  if (!saved)
    throw new DayOffAllowanceError('ბალანსი შეიცვალა. განაახლეთ მონაცემები.')
  await repository.audit(tx, {
    actorId,
    targetUserId: userId,
    action:
      previousCharge === null ? 'vacation_consumed' : 'vacation_corrected',
    reason:
      previousCharge === null
        ? 'ანაზღაურებადი შვებულების დამტკიცება'
        : 'დამტკიცებული შვებულების თარიღების შესწორება',
    before,
    after: { ...view(saved, context), requestId, chargedDays: days },
  })
  return days
}
