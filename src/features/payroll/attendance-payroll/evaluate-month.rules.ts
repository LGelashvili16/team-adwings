import { createDailyLedger, finalizeDailySummaries } from './daily-ledger.rules'
import { prorateMixedFixedSalary } from './fixed-proration.rules'
import { buildFixedSalaryItems } from './fixed-salary-items.rules'
import { buildGpsVisitItems, sortGpsVisits } from './gps-items.rules'
import { summarizeGpsVisits } from './gps-visit-summary.rules'
import { buildHourlyEarningItems } from './hourly-items.rules'
import {
  buildMonthBreakdown,
  resolveFixedMonthBase,
} from './month-breakdown.rules'
import { createMonthContext } from './month-context.rules'
import { findSplitSessions } from './split-sessions.rules'
import { accumulateItems } from './month-totals.rules'
import {
  addUnpricedSessionTime,
  countFulfilledShifts,
} from './unpriced-sessions.rules'
import type { AttendancePayrollItem } from '../attendance-payroll.types'
import type {
  EvaluateMonthInput,
  EvaluateMonthResult,
} from './evaluation.types'

/**
 * Pure, deterministic monthly attendance-based payroll evaluator covering fixed rest-day bonuses,
 * scheduled-day checks, hourly pay bands and GPS job visits, using the month's rate rules.
 *
 * Clock-in hours never stack premiums: rest-day hours first, then the evening, night and daytime
 * bands. GPS job visits are a second counter priced with the GPS rules. A GPS item is only a
 * reference until a reviewer approves it; then its zone interval is removed from the clock-in
 * sessions before they are priced, and the GPS item pays that time instead. Clock-in time outside
 * the visit is unchanged and GPS time outside any clock-in is added, so nothing is paid twice.
 */
export function evaluateAttendancePayrollMonth(
  input: EvaluateMonthInput,
): EvaluateMonthResult {
  const ctx = createMonthContext(input)
  const proration = prorateMixedFixedSalary(ctx)
  const items: AttendancePayrollItem[] = buildFixedSalaryItems(ctx)

  const sortedVisits = sortGpsVisits(input.gpsVisits ?? [])
  let gps: ReturnType<typeof buildGpsVisitItems> | null = null
  let hourly: ReturnType<typeof buildHourlyEarningItems> | null = null
  if (ctx.hasHourly && input.employmentConfirmed) {
    gps = buildGpsVisitItems(ctx, sortedVisits, ctx.validSessions)
    hourly = buildHourlyEarningItems(
      ctx,
      ctx.validSessions,
      gps.countedIntervals,
    )
    items.push(...gps.items, ...hourly.items)
  }

  const ledger = createDailyLedger(ctx)
  const { totals, hourlyEarningDates } = accumulateItems(items, ledger)
  const gpsVisits = summarizeGpsVisits(
    ctx,
    sortedVisits,
    gps?.itemByVisitId ?? new Map(),
    ledger,
  )
  const pricedDates = new Set([
    ...hourlyEarningDates,
    ...(hourly?.processedDates ?? []),
  ])
  addUnpricedSessionTime(ctx, pricedDates, totals, ledger)
  const shifts = countFulfilledShifts(ctx, ledger)

  return {
    scheduledWorkingDays: ctx.scheduledWorkingDays,
    hasMixedSalaryKinds: ctx.hasMixedSalaryKinds,
    ...proration,
    autoBonusMinor: totals.autoBonusMinor,
    hourlyCalculatedMinor: totals.hourlyCalculatedMinor,
    hourlyPayableSeconds: totals.hourlyPayableSeconds,
    firstHalfHourlyMinor:
      (hourly?.firstHalfMinor ?? 0) + (gps?.firstHalfMinor ?? 0),
    firstHalfHourlySeconds:
      (hourly?.firstHalfSeconds ?? 0) + (gps?.firstHalfSeconds ?? 0),
    fixedBase: resolveFixedMonthBase(ctx, proration),
    breakdown: buildMonthBreakdown(ctx, proration, totals, shifts),
    dailySummaries: finalizeDailySummaries(ledger),
    gpsVisits,
    splitSessions: findSplitSessions(ctx),
    salaryNeedsReviewCount: totals.salaryNeedsReviewCount,
    adjustmentsNeedsReviewCount: totals.adjustmentsNeedsReviewCount,
    items,
    rates: ctx.rates,
  }
}
