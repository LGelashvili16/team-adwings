import { describe, expect, it } from 'vitest'
import { evaluateAttendancePayrollMonth } from './evaluate-month.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from '../salary.types'

const TZ = 'Asia/Tbilisi'

/** December 2026 has 23 weekdays; weekends are days off. */
function decemberSchedule(): EmployeeScheduleDay[] {
  return Array.from({ length: 31 }, (_, index) => {
    const date = `2026-12-${String(index + 1).padStart(2, '0')}`
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay()
    const off = weekday === 0 || weekday === 6
    return {
      date,
      kind: off ? 'day_off' : 'scheduled',
      source: 'company',
      employeeVersion: 1,
      companyEffectiveFrom: '2026-01-01',
      timezone: TZ,
      hours: off ? null : { start: '10:00', end: '19:00' },
    }
  })
}

function fixed(
  amountMinor: number,
  effectiveFrom: string,
  version = 1,
): SalaryTerm {
  return {
    version,
    effectiveFrom,
    kind: 'monthly',
    amountBasis: 'net',
    amountMinor,
    currency: 'GEL',
  }
}

function evaluate({
  salaryTerms,
  startDate = '2026-01-01',
}: {
  salaryTerms: SalaryTerm[]
  startDate?: string
}) {
  return evaluateAttendancePayrollMonth({
    month: '2026-12',
    today: '2026-12-31',
    timezone: TZ,
    employmentPeriods: [{ startDate, endDate: null }],
    employmentConfirmed: true,
    salaryTerms,
    scheduleDays: decemberSchedule(),
    approvedLeaves: [],
    restDayPolicyTimeline: [],
    sessions: [],
    decisionsByKey: new Map(),
  })
}

describe('fixed month base', () => {
  it('keeps the agreed amount for a full month at one rate and splits it in half', () => {
    expect(
      evaluate({ salaryTerms: [fixed(230001, '2026-01-01')] }).fixedBase,
    ).toEqual({
      amountMinor: 230001,
      firstHalfMinor: 115000,
      prorated: false,
    })
  })

  it('prorates a month that starts on Dec 9 by scheduled working days', () => {
    // Dec 9-31 holds 17 of 23 weekdays; Dec 9-15 holds 5 of them.
    expect(
      evaluate({
        salaryTerms: [fixed(230000, '2026-01-01')],
        startDate: '2026-12-09',
      }).fixedBase,
    ).toEqual({ amountMinor: 170000, firstHalfMinor: 50000, prorated: true })
  })

  it('prorates a mid-month raise across both rates', () => {
    // Dec 1-8: 6 weekdays at 2 300; Dec 9-31: 17 weekdays at 4 600.
    const result = evaluate({
      salaryTerms: [
        fixed(230000, '2026-01-01'),
        fixed(460000, '2026-12-09', 2),
      ],
    })
    expect(result.fixedBase).toEqual({
      amountMinor: 60000 + 340000,
      firstHalfMinor: 60000 + 100000,
      prorated: true,
    })
  })
})
