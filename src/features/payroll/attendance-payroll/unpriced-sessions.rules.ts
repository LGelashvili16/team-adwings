import {
  isDateWithinEmployment,
  scheduledDurationSeconds,
} from './effective-terms.rules'
import { splitIntervalByLocalBands } from './hourly-bands.rules'
import type { DailyLedger } from './daily-ledger.rules'
import type { MonthContext } from './month-context.rules'
import type { MonthTotals } from './month-totals.rules'

/**
 * Counts worked time on dates no hourly item priced (fixed salary or unconfigured terms), so
 * hours and shift fulfilment stay visible without inventing an amount.
 */
export function addUnpricedSessionTime(
  ctx: MonthContext,
  pricedDates: ReadonlySet<string>,
  gpsOwnedSessionIds: ReadonlySet<string>,
  totals: MonthTotals,
  ledger: DailyLedger,
) {
  const { input } = ctx
  for (const session of ctx.validSessions) {
    if (session.endedAt === null) continue
    if (gpsOwnedSessionIds.has(session.id)) continue
    const slices = splitIntervalByLocalBands(
      session.startedAt.getTime(),
      session.endedAt.getTime(),
      ctx.monthStartMs,
      ctx.nextMonthStartMs,
      input.timezone,
      ctx.rates.bands,
    )
    for (const slice of slices) {
      if (pricedDates.has(slice.date)) continue
      if (
        input.employmentConfirmed &&
        !isDateWithinEmployment(input.employmentPeriods, slice.date)
      ) {
        continue
      }
      ledger.addWorked(slice.date, slice.seconds)
      const dayEntry = ledger.inMonth(slice.date)
      if (ctx.scheduleByDate.get(slice.date)?.kind === 'day_off') {
        totals.restDaySeconds += slice.seconds
        if (dayEntry) dayEntry.restDaySeconds += slice.seconds
      } else if (slice.band === 'daytime') {
        totals.standardSeconds += slice.seconds
        if (dayEntry) dayEntry.standardSeconds += slice.seconds
      } else if (slice.band === 'evening') {
        totals.eveningSeconds += slice.seconds
        if (dayEntry) dayEntry.eveningSeconds += slice.seconds
      } else {
        totals.nightSeconds += slice.seconds
        if (dayEntry) dayEntry.nightSeconds += slice.seconds
      }
    }
  }
}

/** Scheduled shifts in the employed period and how many reached their planned length. */
export function countFulfilledShifts(ctx: MonthContext, ledger: DailyLedger) {
  const { input } = ctx
  let fulfilledShiftDays = 0
  let scheduledShiftDays = 0
  let scheduledShiftSeconds = 0
  for (const day of input.scheduleDays) {
    if (
      input.employmentConfirmed &&
      !isDateWithinEmployment(input.employmentPeriods, day.date)
    ) {
      continue
    }
    if (day.kind !== 'scheduled') continue
    const expected = scheduledDurationSeconds(day)
    if (expected <= 0) continue
    scheduledShiftDays += 1
    scheduledShiftSeconds += expected
    if ((ledger.workedByDate.get(day.date) ?? 0) >= expected) {
      fulfilledShiftDays += 1
      const entry = ledger.entries.get(day.date)
      if (entry) entry.fulfilledShift = true
    }
  }
  return { fulfilledShiftDays, scheduledShiftDays, scheduledShiftSeconds }
}
