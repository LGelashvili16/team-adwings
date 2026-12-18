import '@tanstack/react-start/server-only'
import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm'
import { companyNonWorkingDay, user } from '#/db/schema'
import type { ScheduleTransaction } from './scheduling.repository.server'

/** Active non-working dates of one calendar year with the name of the account that marked them. */
export function listActiveInYear(tx: ScheduleTransaction, year: number) {
  return tx
    .select({
      id: companyNonWorkingDay.id,
      date: companyNonWorkingDay.date,
      name: companyNonWorkingDay.name,
      addedByName: user.name,
    })
    .from(companyNonWorkingDay)
    .innerJoin(user, eq(user.id, companyNonWorkingDay.addedBy))
    .where(
      and(
        isNull(companyNonWorkingDay.removedAt),
        gte(companyNonWorkingDay.date, `${year}-01-01`),
        lte(companyNonWorkingDay.date, `${year}-12-31`),
      ),
    )
    .orderBy(asc(companyNonWorkingDay.date))
}

/** Which of the given dates are already marked. */
export async function activeDates(tx: ScheduleTransaction, dates: string[]) {
  if (!dates.length) return []
  const rows = await tx
    .select({ date: companyNonWorkingDay.date })
    .from(companyNonWorkingDay)
    .where(
      and(
        isNull(companyNonWorkingDay.removedAt),
        inArray(companyNonWorkingDay.date, dates),
      ),
    )
  return rows.map((row) => row.date)
}

export async function insertDays(
  tx: ScheduleTransaction,
  days: Array<{ date: string; name: string }>,
  actorId: string,
) {
  return tx
    .insert(companyNonWorkingDay)
    .values(days.map((day) => ({ ...day, addedBy: actorId })))
    .returning({ id: companyNonWorkingDay.id })
}

export async function findActive(tx: ScheduleTransaction, id: string) {
  return (
    await tx
      .select({
        id: companyNonWorkingDay.id,
        date: companyNonWorkingDay.date,
        name: companyNonWorkingDay.name,
      })
      .from(companyNonWorkingDay)
      .where(
        and(
          eq(companyNonWorkingDay.id, id),
          isNull(companyNonWorkingDay.removedAt),
        ),
      )
      .limit(1)
  ).at(0)
}

/** Unmarks a date while keeping the row, so who marked and unmarked it stays on record. */
export async function markRemoved(
  tx: ScheduleTransaction,
  id: string,
  actorId: string,
) {
  await tx
    .update(companyNonWorkingDay)
    .set({ removedAt: new Date(), removedBy: actorId })
    .where(
      and(
        eq(companyNonWorkingDay.id, id),
        isNull(companyNonWorkingDay.removedAt),
      ),
    )
}
