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
}

/**
 * Prorates fixed salary by scheduled working days when a month mixes fixed and hourly terms.
 * Each contiguous run of one fixed agreement becomes one segment.
 */
export function prorateMixedFixedSalary(ctx: MonthContext): FixedProration {
  const result: FixedProration = {
    fixedProrationComplete: false,
    proratedFixedMinor: 0,
    firstHalfProratedFixedMinor: 0,
    fixedProrationSegments: [],
  }
  if (!ctx.hasMixedSalaryKinds) return result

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
      }
    } else {
      current.endDate = day.date
    }
    if (day.kind === 'scheduled') {
      current.coveredWorkingDays += 1
      if (day.date <= ctx.firstHalfCutoff) {
        current.firstHalfCoveredWorkingDays += 1
      }
    }
  }
  flushSegment()
  return result
}
