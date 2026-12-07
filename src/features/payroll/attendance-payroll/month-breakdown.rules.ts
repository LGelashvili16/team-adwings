import type { AttendancePayrollBreakdown } from '../attendance-payroll.types'
import type { FixedProration } from './fixed-proration.rules'
import type { MonthContext } from './month-context.rules'
import type { MonthTotals } from './month-totals.rules'

/**
 * Fixed base for the month. Mixed months use the prorated amount; whole fixed months use the
 * agreed amount only when one net rate covers the full confirmed employment, otherwise HR confirms it.
 */
function resolveFixedBase(ctx: MonthContext, proration: FixedProration) {
  if (ctx.hasMixedSalaryKinds) {
    return {
      fixedBaseMinor: proration.fixedProrationComplete
        ? proration.proratedFixedMinor
        : null,
      fixedBaseNeedsConfirmation: !proration.fixedProrationComplete,
    }
  }
  if (!ctx.hasFixed || !ctx.input.employmentConfirmed) {
    return { fixedBaseMinor: null, fixedBaseNeedsConfirmation: false }
  }
  const fixedTerms = ctx.resolvedDailyTerms
    .map(({ term }) => term)
    .filter((term) => term.kind === 'monthly')
  const singleRate =
    fixedTerms.length > 0 &&
    fixedTerms.every((term) => term.amountMinor === fixedTerms[0].amountMinor)
  const allNet =
    fixedTerms.length > 0 &&
    fixedTerms.every((term) => term.amountBasis === 'net')
  const fixedBaseMinor =
    ctx.fullMonthEmployed && singleRate && allNet
      ? fixedTerms[0].amountMinor
      : null
  return { fixedBaseMinor, fixedBaseNeedsConfirmation: fixedBaseMinor === null }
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
    restDayAmountMinor: totals.autoBonusMinor + totals.hourlyRestDayMinor,
    gpsSeconds: totals.gpsSeconds,
    gpsAmountMinor: totals.gpsAmountMinor,
    pendingGpsSeconds: totals.pendingGpsSeconds,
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
