import '@tanstack/react-start/server-only'
import { eq, max } from 'drizzle-orm'
import { db } from '#/db'
import {
  job,
  jobTravelDistance,
  payrollMonthlyEntry,
  payrollPayment,
} from '#/db/schema'
import { assertPermissions } from '#/lib/authorization/access'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { currentAuthorization } from '#/lib/authorization/permissions'
import { currentAccount } from '#/features/payroll/server/payroll-settings.repository.server'
import { nextMonth } from '#/features/payroll/rates/payroll-rates.rules'
import { jobTravelDistanceSchema } from '../gps-travel.schemas'
import type { Actor } from '#/lib/authorization/actor'

type DistanceTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * The month after the last paid one: the latest month with a published payment (payouts were
 * recorded until 2026-12-09) or a monthly statement finalized in the old format. With neither,
 * every month is unpaid, so the distance applies to all trips.
 */
async function firstUnpaidMonth(tx: DistanceTransaction) {
  const [paid] = await tx
    .select({ month: max(payrollPayment.month) })
    .from(payrollPayment)
  const [finalized] = await tx
    .select({ month: max(payrollMonthlyEntry.month) })
    .from(payrollMonthlyEntry)
    .where(eq(payrollMonthlyEntry.status, 'finalized'))
  const last = [paid.month, finalized.month]
    .filter((month): month is string => Boolean(month))
    .map((month) => month.slice(0, 7))
    .sort()
    .at(-1)
  return last ? nextMonth(last) : '2000-01'
}

/** A refused distance change with a safe Georgian message. */
export class GpsTravelDistanceError extends Error {}

/** Default note when the reviewer leaves the reason empty (the audit needs 5 to 500 characters). */
const DEFAULT_REASON = 'GPS გზის მანძილი შეიცვალა'

/**
 * A GPS payroll reviewer sets the road distance between the office and a job, used to plan paid
 * travel instead of the road route or the straight line (docs/gps/gps-travel-pay-tasks.md). The
 * revision applies to every month after the last paid one (decision 10), so trips in months not
 * paid yet are repriced while a paid month keeps the distance it was paid with. Every save is
 * an append-only revision with the reviewer and the reason; `distanceKm: null` returns the job to
 * the computed distance. Rechecked from the stored account inside the transaction.
 */
export async function saveJobTravelDistance(
  actor: Actor | null,
  input: unknown,
) {
  const data = jobTravelDistanceSchema.parse(input)
  return db.transaction(async (tx) => {
    if (!actor) throw new AuthorizationError()
    const { account, person } = await currentAccount(tx, actor.id)
    if (!account || account.state !== 'active' || person?.status === 'inactive')
      throw new AuthorizationError()
    assertPermissions({ ...actor, ...currentAuthorization(account) }, [
      'manage.access',
      'payroll.gps.review',
    ])
    const target = (
      await tx
        .select({ id: job.id })
        .from(job)
        .where(eq(job.id, data.jobId))
        .for('share')
    ).at(0)
    if (!target) throw new GpsTravelDistanceError('სამუშაო ვერ მოიძებნა.')

    const effectiveMonth = await firstUnpaidMonth(tx)
    const distanceMeters =
      data.distanceKm === null ? null : Math.round(data.distanceKm * 1000)
    await tx.insert(jobTravelDistance).values({
      jobId: target.id,
      distanceMeters,
      effectiveMonth,
      actorId: actor.id,
      reason: data.reason || DEFAULT_REASON,
    })
    return { effectiveMonth, distanceMeters }
  })
}
