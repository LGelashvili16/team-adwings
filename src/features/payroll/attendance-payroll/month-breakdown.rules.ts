import { resolveFixedOnlyBase } from './fixed-proration.rules'
import type {
  AttendancePayrollBreakdown,
  FixedMonthBase,
} from '../attendance-payroll.types'
import type { FixedProration } from './fixed-proration.rules'
import type { MonthContext } from './month-context.rules'
import type { MonthTotals } from './month-totals.rules'

/**
 * Fixed base for the month and its first-half share. Mixed months use the prorated amount.
 * Fixed-only months use the agreed amount for one net rate over the whole confirmed month and
 * otherwise prorate by scheduled working days. Null amounts mean the base cannot be calculated
 * safely (gross terms or schedule gaps) and needs review.
 */
export function resolveFixedMonthBase(
  ctx: MonthContext,
  proration: FixedProration,
): FixedMonthBase | null {
  if (ctx.hasMixedSalaryKinds) {
    return proration.fixedProrationComplete
      ? {
          amountMinor: proration.proratedFixedMinor,
          firstHalfMinor: proration.firstHalfProratedFixedMinor,
          prorated: true,
          unpaidLeaveDays: proration.fixedProrationSegments.reduce(
            (sum, segment) => sum + segment.unpaidLeaveDays,
            0,
          ),
        }
      : null
  }
  return resolveFixedOnlyBase(ctx)
}

function resolveFixedBase(ctx: MonthContext, proration: FixedProration) {
  const fixedBase = resolveFixedMonthBase(ctx, proration)
  if (
    !ctx.hasMixedSalaryKinds &&
    (!ctx.hasFixed || !ctx.input.employmentConfirmed)
  ) {
    return { fixedBaseMinor: null, fixedBaseNeedsConfirmation: false }
  }
  return {
    fixedBaseMinor: fixedBase?.amountMinor ?? null,
    fixedBaseNeedsConfirmation: fixedBase === null,
  }
}

export function buildMonthBreakdown(
  ctx: MonthContext,
  proration: FixedProration,
  totals: MonthTotals,
  shifts: {
    fulfilledShiftDays: number
    scheduledShiftDays: number
    scheduledShiftSeconds: number
  },
): AttendancePayrollBreakdown {
  const { fixedBaseMinor, fixedBaseNeedsConfirmation } = resolveFixedBase(
    ctx,
    proration,
  )
  const confirmed = ctx.input.employmentConfirmed
  const fixedOnly = !ctx.hasMixedSalaryKinds && ctx.hasFixed && confirmed
  const hourlyOnly =
    !ctx.hasMixedSalaryKinds && !ctx.hasFixed && ctx.hasHourly && confirmed

  let standardAmountMinor: number | null = null
  let totalEarnedMinor: number | null = null
  if (ctx.hasMixedSalaryKinds) {
    standardAmountMinor =
      fixedBaseMinor !== null
        ? fixedBaseMinor + totals.hourlyStandardMinor
        : null
    totalEarnedMinor =
      (fixedBaseMinor ?? 0) +
      totals.hourlyCalculatedMinor +
      totals.autoBonusMinor
  } else if (fixedOnly) {
    standardAmountMinor = fixedBaseMinor
    totalEarnedMinor =
      fixedBaseMinor !== null
        ? fixedBaseMinor + totals.autoBonusMinor
        : totals.autoBonusMinor > 0
          ? totals.autoBonusMinor
          : null
  } else if (hourlyOnly) {
    standardAmountMinor = totals.hourlyStandardMinor
    totalEarnedMinor = totals.hourlyCalculatedMinor
  }

  return {
    standardSeconds: totals.standardSeconds,
    standardAmountMinor,
    fulfilledShiftDays: shifts.fulfilledShiftDays,
    scheduledShiftDays: shifts.scheduledShiftDays,
    scheduledShiftSeconds: shifts.scheduledShiftSeconds,
    eveningSeconds: totals.eveningSeconds,
    eveningAmountMinor: totals.eveningAmountMinor,
    nightSeconds: totals.nightSeconds,
    nightAmountMinor: totals.nightAmountMinor,
    restDaySeconds: totals.restDaySeconds,
    // Overtime is part of the attendance bonus but not rest-day pay.
    restDayAmountMinor:
      totals.autoBonusMinor -
      totals.fixedOvertimeMinor +
      totals.hourlyRestDayMinor,
    gpsSeconds: totals.gpsSeconds,
    gpsAmountMinor: totals.gpsAmountMinor,
    pendingGpsSeconds: totals.pendingGpsSeconds,
    pendingGpsAmountMinor: totals.pendingGpsAmountMinor,
    gpsWaitingCount: totals.gpsWaitingCount,
    // Approved GPS time is worked time; the clock-in seconds it replaced were already removed.
    totalWorkedSeconds:
      totals.standardSeconds +
      totals.eveningSeconds +
      totals.nightSeconds +
      totals.restDaySeconds +
      totals.gpsSeconds,
    totalEarnedMinor,
    fixedBaseNeedsConfirmation,
  }
}
