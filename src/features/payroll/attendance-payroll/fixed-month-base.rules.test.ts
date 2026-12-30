import { describe, expect, it } from 'vitest'
import { allowedDecisionActions } from './decision-actions.rules'
import { evaluateAttendancePayrollMonth } from './evaluate-month.rules'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from '../salary.types'
import type { EvaluateMonthInput } from './evaluation.types'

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
  approvedLeaves = [],
  sessions = [],
  rates,
}: {
  salaryTerms: SalaryTerm[]
  startDate?: string
  approvedLeaves?: EvaluateMonthInput['approvedLeaves']
  sessions?: EvaluateMonthInput['sessions']
  rates?: EvaluateMonthInput['rates']
}) {
  return evaluateAttendancePayrollMonth({
    month: '2026-12',
    today: '2026-12-31',
    timezone: TZ,
    employmentPeriods: [{ startDate, endDate: null }],
    employmentConfirmed: true,
    salaryTerms,
    scheduleDays: decemberSchedule(),
    approvedLeaves,
    restDayPolicyTimeline: [],
    sessions,
    rates,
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
      unpaidLeaveDays: 0,
    })
  })

  it('prorates a month that starts on Dec 9 by scheduled working days', () => {
    // Dec 9-31 holds 17 of 23 weekdays; Dec 9-15 holds 5 of them.
    expect(
      evaluate({
        salaryTerms: [fixed(230000, '2026-01-01')],
        startDate: '2026-12-09',
      }).fixedBase,
    ).toEqual({
      amountMinor: 170000,
      firstHalfMinor: 50000,
      prorated: true,
      unpaidLeaveDays: 0,
    })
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
      unpaidLeaveDays: 0,
    })
  })

  it('removes approved unpaid leave days from a fixed salary', () => {
    // Dec 21-22 are two of December's 23 weekdays; Dec 19-20 is a weekend and costs nothing.
    const result = evaluate({
      salaryTerms: [fixed(230000, '2026-01-01')],
      approvedLeaves: [
        {
          kind: 'unpaid_leave',
          startDate: '2026-12-19',
          endDate: '2026-12-22',
        },
        { kind: 'vacation', startDate: '2026-12-28', endDate: '2026-12-29' },
      ],
    })
    expect(result.fixedBase).toEqual({
      amountMinor: 210000,
      firstHalfMinor: 110000,
      prorated: true,
      unpaidLeaveDays: 2,
    })
    // An unpaid leave day is excused, so it is not a missing scheduled day.
    const missingDates = result.items
      .filter((item) => item.itemKind === 'missing_scheduled_day')
      .map((item) => item.date)
    expect(missingDates).not.toContain('2026-12-21')
    expect(missingDates).not.toContain('2026-12-22')
    expect(missingDates).toContain('2026-12-23')
  })

  it('takes one working day of a fixed salary for an unpaid day off and nothing for a paid one', () => {
    const month = (
      kind: 'day_off' | 'unpaid_day_off',
      date: string,
      amountMinor = 230000,
    ) =>
      evaluate({
        salaryTerms: [fixed(amountMinor, '2026-01-01')],
        approvedLeaves: [{ kind, startDate: date, endDate: date }],
      })
    // 2 300 GEL over 23 working days is 100 GEL a day; Dec 8 falls in the first half.
    const unpaid = month('unpaid_day_off', '2026-12-08')
    expect(unpaid.fixedBase).toEqual({
      amountMinor: 220000,
      firstHalfMinor: 100000,
      prorated: true,
      unpaidLeaveDays: 1,
    })
    expect(
      unpaid.items.some(
        (item) =>
          item.itemKind === 'missing_scheduled_day' &&
          item.date === '2026-12-08',
      ),
    ).toBe(false)
    // An amount that does not divide evenly loses exactly one day, rounded to the tetri.
    expect(
      month('unpaid_day_off', '2026-12-08', 200000).fixedBase?.amountMinor,
    ).toBe(Math.round((200000 * 22) / 23))
    // A Saturday is already a rest day, and an ordinary day off is paid.
    for (const paid of [
      month('unpaid_day_off', '2026-12-12'),
      month('day_off', '2026-12-08'),
    ])
      expect(paid.fixedBase).toEqual({
        amountMinor: 230000,
        firstHalfMinor: 115000,
        prorated: false,
        unpaidLeaveDays: 0,
      })
  })

  it('leaves hourly pay unchanged by an unpaid day off', () => {
    const hourly: SalaryTerm = {
      ...fixed(1000, '2026-01-01'),
      kind: 'hourly',
    }
    const sessions = [
      {
        id: 'worked',
        workDate: '2026-12-02',
        timezone: TZ,
        startedAt: new Date('2026-12-02T10:00:00+04:00'),
        endedAt: new Date('2026-12-02T19:00:00+04:00'),
        autoClosedAt: null,
        reviewState: 'approved',
      },
    ]
    const totals = (approvedLeaves: EvaluateMonthInput['approvedLeaves']) => {
      const result = evaluate({
        salaryTerms: [hourly],
        sessions,
        approvedLeaves,
      })
      return [result.hourlyCalculatedMinor, result.fixedBase]
    }
    const withUnpaid = totals([
      {
        kind: 'unpaid_day_off',
        startDate: '2026-12-08',
        endDate: '2026-12-08',
      },
    ])
    expect(withUnpaid).toEqual(totals([]))
    expect(withUnpaid[0]).toBeGreaterThan(0)
  })

  it('warns HR about a worked unpaid day without changing the deduction', () => {
    const session = (
      workDate: string,
      overrides: Partial<EvaluateMonthInput['sessions'][number]> = {},
    ) => ({
      id: 'worked',
      workDate,
      timezone: TZ,
      startedAt: new Date(`${workDate}T10:00:00+04:00`),
      endedAt: new Date(`${workDate}T14:00:00+04:00`),
      autoClosedAt: null,
      reviewState: 'approved',
      ...overrides,
    })
    const month = (
      sessions: EvaluateMonthInput['sessions'],
      kind: 'unpaid_day_off' | 'unpaid_leave' | 'day_off' = 'unpaid_day_off',
      term = fixed(230000, '2026-01-01'),
    ) => {
      const result = evaluate({
        salaryTerms: [term],
        sessions,
        approvedLeaves: [
          { kind, startDate: '2026-12-08', endDate: '2026-12-08' },
        ],
      })
      return {
        amount: result.fixedBase?.amountMinor,
        warnings: result.items.filter(
          (item) => item.itemKind === 'worked_unpaid_day',
        ),
        salaryWaiting: result.salaryNeedsReviewCount,
      }
    }
    for (const kind of ['unpaid_day_off', 'unpaid_leave'] as const) {
      const worked = month([session('2026-12-08')], kind)
      const idle = month([], kind)
      expect(worked.amount).toBe(220000)
      expect(idle.amount).toBe(220000)
      expect(idle.warnings).toEqual([])
      expect(worked.warnings).toHaveLength(1)
      expect(worked.warnings[0]).toMatchObject({
        date: '2026-12-08',
        reviewStatus: 'needs_review',
        flags: ['worked_on_unpaid_day'],
        calculatedSeconds: 4 * 3600,
        calculatedAmountMinor: 0,
        effectiveAmountMinor: 0,
      })
      expect(worked.salaryWaiting).toBe(idle.salaryWaiting + 1)
      expect(allowedDecisionActions(worked.warnings[0])).toEqual(['resolved'])
    }
    const silent = [
      // Another day, a rejected session, and a forgotten session that counts no time yet.
      month([session('2026-12-09')]),
      month([session('2026-12-08', { reviewState: 'rejected' })]),
      month([session('2026-12-08', { awaitingClockUnblock: true })]),
      // A paid day off, and hourly pay, where the worked time is paid anyway.
      month([session('2026-12-08')], 'day_off'),
      month([session('2026-12-08')], 'unpaid_day_off', {
        ...fixed(1000, '2026-01-01'),
        kind: 'hourly',
      }),
    ]
    for (const result of silent) expect(result.warnings).toEqual([])
  })

  it('proposes fixed-salary overtime only beyond 15 minutes and holds it for approval', () => {
    const session = (id: string, start: string, end: string) => ({
      id,
      workDate: '2026-12-02',
      timezone: TZ,
      startedAt: new Date(`2026-12-02T${start}:00+04:00`),
      endedAt: new Date(`2026-12-02T${end}:00+04:00`),
      autoClosedAt: null,
      reviewState: 'pending',
    })
    // 10:00-19:00 schedule. 19:15 is within the tolerance; 20:30 is 90 minutes over.
    const within = evaluate({
      salaryTerms: [fixed(230000, '2026-01-01')],
      sessions: [session('a', '10:00', '19:15')],
    })
    expect(
      within.items.some((item) => item.itemKind === 'fixed_overtime'),
    ).toBe(false)
    const over = evaluate({
      salaryTerms: [fixed(230000, '2026-01-01')],
      sessions: [session('b', '10:00', '20:30')],
    })
    const overtime = over.items.find(
      (item) => item.itemKind === 'fixed_overtime',
    )
    // 230 000 tetri over 23 days of 9 hours is 1 111 tetri an hour; 1.5 hours is 1 667.
    expect(overtime).toMatchObject({
      calculatedSeconds: 5400,
      calculatedAmountMinor: 1667,
      effectiveAmountMinor: 0,
      reviewStatus: 'needs_review',
    })
    expect(overtime?.flags).toContain('overtime_needs_approval')
    // A configured 150% premium prices the same 1.5 hours at 2 500 tetri.
    const premium = evaluate({
      salaryTerms: [fixed(230000, '2026-01-01')],
      sessions: [session('b', '10:00', '20:30')],
      rates: { ...DEFAULT_PAYROLL_RATE_RULES, fixedOvertimePercent: 150 },
    })
    expect(
      premium.items.find((item) => item.itemKind === 'fixed_overtime')
        ?.calculatedAmountMinor,
    ).toBe(2500)
  })

  it('prorates an agreement that starts after the 1st and asks HR to check its start date', () => {
    // Employed all year, but the first salary starts on Tuesday 8 December: 5 of 23 weekdays
    // (1-4 and 7 December) have no agreement, so 18 are paid.
    const result = evaluate({ salaryTerms: [fixed(230000, '2026-12-08')] })
    expect(result.fixedBase).toMatchObject({
      amountMinor: 180000,
      prorated: true,
    })
    const check = result.items.find(
      (item) => item.itemKind === 'salary_start_check',
    )
    expect(check).toMatchObject({
      date: '2026-12-08',
      reviewStatus: 'needs_review',
      calculatedAmountMinor: 0,
      flags: ['salary_starts_mid_month'],
    })
    // An agreement covering the whole month needs no check.
    expect(
      evaluate({ salaryTerms: [fixed(230000, '2026-01-01')] }).items.some(
        (item) => item.itemKind === 'salary_start_check',
      ),
    ).toBe(false)
  })
})
