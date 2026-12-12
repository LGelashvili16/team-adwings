import { calculateProratedFixedMinor } from './pay-amounts.rules'
import type { FixedProrationSegment } from '../attendance-payroll.types'
import type { MonthContext } from './month-context.rules'

export type FixedProration = {
  fixedProrationComplete: boolean
  proratedFixedMinor: number
  firstHalfProratedFixedMinor: number
  fixedProrationSegments: FixedProrationSegment[]
}

type OpenSegment = {
  version: number
  startDate: string
  endDate: string
  monthlySalaryMinor: number
  coveredWorkingDays: number
  firstHalfCoveredWorkingDays: number
  unpaidLeaveDays: number
}

/**
 * Prorates fixed salary by scheduled working days when a month mixes fixed and hourly terms.
 * Each contiguous run of one fixed agreement becomes one segment.
 */
export function prorateMixedFixedSalary(ctx: MonthContext): FixedProration {
  if (!ctx.hasMixedSalaryKinds) return emptyProration()
  return prorateFixedSalary(ctx)
}

function emptyProration(): FixedProration {
  return {
    fixedProrationComplete: false,
    proratedFixedMinor: 0,
    firstHalfProratedFixedMinor: 0,
    fixedProrationSegments: [],
  }
}

/**
 * Fixed base for a month without hourly terms, so the live payroll never waits for a manual base.
 * One net agreement covering the whole confirmed month pays its agreed amount, split evenly
 * between the halves (the first half rounds down to the tetri). A partial month, a mid-month
 * rate change or approved unpaid leave is prorated by scheduled working days, exactly like a mixed
 * month: each agreement earns its monthly amount times the paid working days it covers over the
 * month's working days. Unpaid leave days are not paid working days.
 * Null means it cannot be calculated safely (no confirmed employment, gross terms or schedule gaps).
 */
export function resolveFixedOnlyBase(ctx: MonthContext): {
  amountMinor: number
  firstHalfMinor: number
  prorated: boolean
  unpaidLeaveDays: number
} | null {
  if (
    ctx.hasMixedSalaryKinds ||
    !ctx.hasFixed ||
    !ctx.input.employmentConfirmed
  )
    return null
  const terms = ctx.resolvedDailyTerms.map(({ term }) => term)
  const allNet = terms.every((term) => term.amountBasis === 'net')
  if (!allNet) return null
  const singleRate = terms.every(
    (term) => term.amountMinor === terms[0].amountMinor,
  )
  // The full agreed amount needs one rate on every day of the month. An agreement that starts
  // after the 1st covers fewer days, so it is prorated even without unpaid leave; otherwise the
  // amount would change depending on whether something else forced proration.
  const agreementCoversMonth =
    ctx.resolvedDailyTerms.length === ctx.input.scheduleDays.length
  if (
    ctx.fullMonthEmployed &&
    singleRate &&
    agreementCoversMonth &&
    ctx.unpaidLeaveDates.size === 0
  ) {
    const amountMinor = terms[0].amountMinor
    return {
      amountMinor,
      firstHalfMinor: Math.floor(amountMinor / 2),
      prorated: false,
      unpaidLeaveDays: 0,
    }
  }
  const proration = prorateFixedSalary(ctx)
  if (!proration.fixedProrationComplete) return null
  return {
    amountMinor: proration.proratedFixedMinor,
    firstHalfMinor: proration.firstHalfProratedFixedMinor,
    prorated: true,
    unpaidLeaveDays: proration.fixedProrationSegments.reduce(
      (sum, segment) => sum + segment.unpaidLeaveDays,
      0,
    ),
  }
}

/** Shared working-day proration over every fixed agreement active on an employed day of the month. */
function prorateFixedSalary(ctx: MonthContext): FixedProration {
  const result = emptyProration()

  const { scheduledWorkingDays } = ctx
  const allTermsNet = ctx.resolvedDailyTerms.every(
    ({ term }) => term.amountBasis === 'net',
  )
  const complete =
    allTermsNet && scheduledWorkingDays > 0 && !ctx.scheduleHasGaps
  result.fixedProrationComplete = complete

  let current: OpenSegment | null = null
  const flushSegment = () => {
    if (!current) return
    const amountMinor = complete
      ? calculateProratedFixedMinor(
          current.monthlySalaryMinor,
          current.coveredWorkingDays,
          scheduledWorkingDays,
        )
      : 0
    const firstHalfAmountMinor = complete
      ? Math.min(
          amountMinor,
          calculateProratedFixedMinor(
            current.monthlySalaryMinor,
            current.firstHalfCoveredWorkingDays,
            scheduledWorkingDays,
          ),
        )
      : 0
    result.fixedProrationSegments.push({
      ...current,
      totalWorkingDays: scheduledWorkingDays,
      amountMinor,
      firstHalfAmountMinor,
    })
    result.proratedFixedMinor += amountMinor
    result.firstHalfProratedFixedMinor += firstHalfAmountMinor
    current = null
  }

  for (const { day, term } of ctx.resolvedDailyTerms) {
    if (term.kind !== 'monthly') {
      flushSegment()
      continue
    }
    if (!current || current.version !== term.version) {
      flushSegment()
      current = {
        version: term.version,
        startDate: day.date,
        endDate: day.date,
        monthlySalaryMinor: term.amountMinor,
        coveredWorkingDays: 0,
        firstHalfCoveredWorkingDays: 0,
        unpaidLeaveDays: 0,
      }
    } else {
      current.endDate = day.date
    }
    if (day.kind === 'scheduled' && ctx.unpaidLeaveDates.has(day.date)) {
      current.unpaidLeaveDays += 1
    } else if (day.kind === 'scheduled') {
      current.coveredWorkingDays += 1
      if (day.date <= ctx.firstHalfCutoff) {
        current.firstHalfCoveredWorkingDays += 1
      }
    }
  }
  flushSegment()
  return result
}
