import { describe, expect, it } from 'vitest'
import type { AttendancePayrollDailySummary } from '#/features/payroll/attendance-payroll.types'
import type { SalaryTerm } from '#/features/payroll/salary.types'
import {
  buildDayBreakdown,
  describeEarnedTotal,
  describeSalary,
  formatCompactHoursMinutes,
} from './review-sheet.summary'

function buildDay(
  overrides: Partial<AttendancePayrollDailySummary> = {},
): AttendancePayrollDailySummary {
  return {
    date: '2026-11-02',
    scheduleKind: 'scheduled',
    employed: true,
    scheduledSeconds: 28800,
    fulfilledShift: true,
    standardSeconds: 28800,
    standardAmountMinor: 0,
    eveningSeconds: 0,
    eveningAmountMinor: 0,
    nightSeconds: 0,
    nightAmountMinor: 0,
    restDaySeconds: 0,
    restDayAmountMinor: 0,
    gpsSeconds: 0,
    gpsAmountMinor: 0,
    pendingGpsSeconds: 0,
    pendingGpsAmountMinor: 0,
    gpsWaitingCount: 0,
    totalWorkedSeconds: 28800,
    earnedMinor: 0,
    autoBonusMinor: 0,
    hourlyEarnedMinor: 0,
    needsReviewCount: 0,
    itemCount: 0,
    hasMissingAttendance: false,
    hasGps: false,
    ...overrides,
  }
}

const monthlySalary = {
  version: 1,
  effectiveFrom: '2026-01-01',
  kind: 'monthly',
  amountBasis: 'net',
  amountMinor: 150000,
  currency: 'GEL',
} as SalaryTerm

describe('buildDayBreakdown', () => {
  it('shows a fixed-salary day without an amount and counts its fulfilled shift', () => {
    const breakdown = buildDayBreakdown(buildDay(), 'monthly')
    expect(breakdown.standardAmountMinor).toBeNull()
    expect(breakdown.totalEarnedMinor).toBeNull()
    expect(breakdown.fulfilledShiftDays).toBe(1)
    expect(breakdown.scheduledShiftDays).toBe(1)
  })

  it('reports zero earnings for an hourly day with no pay yet', () => {
    const breakdown = buildDayBreakdown(
      buildDay({ salaryKind: 'hourly' }),
      null,
    )
    expect(breakdown.standardAmountMinor).toBe(0)
    expect(breakdown.totalEarnedMinor).toBe(0)
  })

  it('does not count a day off as a scheduled shift', () => {
    const breakdown = buildDayBreakdown(
      buildDay({ scheduleKind: 'day_off', fulfilledShift: false }),
      'hourly',
    )
    expect(breakdown.scheduledShiftDays).toBe(0)
  })
})

describe('summary descriptions', () => {
  it('includes the salary amount only when the term covers the whole scope', () => {
    expect(
      describeSalary({
        salary: monthlySalary,
        activeKind: 'monthly',
        scopeHasMixedKinds: false,
        monthHasMixedKinds: false,
      }),
    ).toBe('ყოველთვიური · 1 500,00 ₾')
    expect(
      describeSalary({
        salary: monthlySalary,
        activeKind: 'monthly',
        scopeHasMixedKinds: false,
        monthHasMixedKinds: true,
      }),
    ).toBe('ყოველთვიური')
    expect(
      describeSalary({
        salary: null,
        activeKind: null,
        scopeHasMixedKinds: false,
        monthHasMixedKinds: false,
      }),
    ).toBe('ტარიფი განსაზღვრული არ არის')
  })

  it('labels partial fixed-salary scopes as the fixed rate', () => {
    const breakdown = buildDayBreakdown(buildDay(), 'monthly')
    expect(
      describeEarnedTotal({
        breakdown,
        isPartialScope: true,
        activeKind: 'monthly',
      }),
    ).toBe('ფიქს. ტარიფი')
    expect(
      describeEarnedTotal({
        breakdown,
        isPartialScope: false,
        activeKind: 'monthly',
      }),
    ).toBe('-')
  })

  it('formats compact hours and minutes', () => {
    expect(formatCompactHoursMinutes(8 * 3600 + 5 * 60 + 59)).toBe('08:05')
    expect(formatCompactHoursMinutes(-10)).toBe('00:00')
  })
})
