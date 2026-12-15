import { describe, expect, it } from 'vitest'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import { evaluateAttendancePayrollMonth } from './evaluate-month.rules'
import { localDateTimeToUtcMs } from './local-time.rules'
import type { EvaluateMonthInput } from './evaluation.types'
import type {
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
} from '../attendance-payroll.types'
import type { RateRules } from '../rates/payroll-rates.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from '../salary.types'

const TZ = 'Asia/Tbilisi'

/** November 2026: 21 weekdays scheduled 10:00-19:00, so 189 planned hours. */
function monthSchedule(): EmployeeScheduleDay[] {
  return Array.from({ length: 30 }, (_, index) => {
    const date = `2026-11-${String(index + 1).padStart(2, '0')}`
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7
    const off = weekday >= 6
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

function tbilisi(date: string, clock: string) {
  const [hours, minutes] = clock.split(':').map(Number)
  return new Date(localDateTimeToUtcMs(date, hours, minutes, 0, TZ))
}

function session(
  id: string,
  date: string,
  from: string,
  toDate: string,
  to: string,
) {
  return {
    id,
    workDate: date,
    timezone: TZ,
    startedAt: tbilisi(date, from),
    endedAt: tbilisi(toDate, to),
    autoClosedAt: null,
    reviewState: 'approved' as const,
  }
}

function term(kind: SalaryTerm['kind'], amountMinor: number): SalaryTerm {
  return {
    version: 1,
    effectiveFrom: '2026-01-01',
    kind,
    amountBasis: 'net',
    amountMinor,
    currency: 'GEL',
  }
}

// 1890 GEL over 189 planned hours is exactly 10 GEL (1000 tetri) per hour.
function fixedInput(
  overrides: Partial<EvaluateMonthInput> = {},
): EvaluateMonthInput {
  return {
    month: '2026-11',
    today: '2026-11-30',
    timezone: TZ,
    employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
    employmentConfirmed: true,
    salaryTerms: [term('monthly', 189000)],
    scheduleDays: monthSchedule(),
    approvedLeaves: [],
    restDayPolicyTimeline: [],
    sessions: [
      // Monday until 20:30: before the evening band, so no premium.
      session('before-21', '2026-11-16', '10:00', '2026-11-16', '20:30'),
      // Wednesday until 22:30: 1.5 hours in the evening band.
      session('evening', '2026-11-18', '10:00', '2026-11-18', '22:30'),
      // Thursday 20:00 to Friday 02:00: 3 evening hours on the 19th, 2 night hours on the 20th.
      session('overnight', '2026-11-19', '20:00', '2026-11-20', '02:00'),
      // Saturday is a day off: the rest-day bonus applies there, never the premium.
      session('rest-day', '2026-11-21', '21:00', '2026-11-21', '23:00'),
    ],
    decisionsByKey: new Map(),
    ...overrides,
  }
}

function premiumItems(items: readonly AttendancePayrollItem[]) {
  return new Map(
    items
      .filter((item) => item.itemKind === 'fixed_evening_premium')
      .map((item) => [item.date, item]),
  )
}

function approval(
  item: AttendancePayrollItem,
): AttendancePayrollDecisionRecord {
  return {
    version: 1,
    action: 'approved',
    sourceHash: item.sourceHash,
    calculatedSeconds: item.calculatedSeconds,
    overrideSeconds: null,
    calculatedAmountMinor: item.calculatedAmountMinor,
    overrideAmountMinor: null,
    note: '',
    reason: 'დადასტურებულია',
    actorName: 'HR',
    recordedAt: '2026-11-30T10:00:00.000Z',
  }
}

describe('fixed-salary evening and night premium', () => {
  it('proposes only the premium share for time in the evening and night bands of working days', () => {
    const premiums = premiumItems(
      evaluateAttendancePayrollMonth(fixedInput()).items,
    )
    expect([...premiums.keys()]).toEqual([
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
    ])

    // 1.5 h × 10 GEL × 10% = 1.50 GEL.
    const evening = premiums.get('2026-11-18')
    expect(evening?.calculatedSeconds).toBe(5400)
    expect(evening?.calculatedAmountMinor).toBe(150)
    expect(evening?.formula.segments).toEqual([
      expect.objectContaining({
        band: 'evening',
        multiplierPercent: 110,
        seconds: 5400,
        amountMinor: 150,
      }),
    ])
    // 3 h evening on the 19th; 2 h night on the 20th at 30%: 6 GEL.
    expect(premiums.get('2026-11-19')?.calculatedAmountMinor).toBe(300)
    expect(premiums.get('2026-11-20')?.formula.segments).toEqual([
      expect.objectContaining({ band: 'night', multiplierPercent: 130 }),
    ])
    expect(premiums.get('2026-11-20')?.calculatedAmountMinor).toBe(600)
  })

  it('keeps every premium as a suggestion that counts nothing, also after a decision', () => {
    const held = evaluateAttendancePayrollMonth(fixedInput())
    const heldPremiums = premiumItems(held.items)
    for (const item of heldPremiums.values()) {
      expect(item.reviewStatus).toBe('needs_review')
      expect(item.effectiveAmountMinor).toBe(0)
      expect(item.flags).toContain('overtime_needs_approval')
    }

    const evening = heldPremiums.get('2026-11-18')
    if (!evening) throw new Error('missing evening premium')
    const approved = evaluateAttendancePayrollMonth(
      fixedInput({
        decisionsByKey: new Map([[evening.itemKey, approval(evening)]]),
      }),
    )
    const legacy = premiumItems(approved.items).get('2026-11-18')
    expect(legacy?.reviewStatus).toBe('needs_review')
    expect(legacy?.flags).toContain('auto_approval_retired')
    expect(legacy?.effectiveAmountMinor).toBe(0)

    const converted = evaluateAttendancePayrollMonth(
      fixedInput({
        decisionsByKey: new Map([
          [
            evening.itemKey,
            {
              ...approval(evening),
              action: 'converted',
              overrideAmountMinor: 150,
            },
          ],
        ]),
      }),
    )
    const paidAsLine = premiumItems(converted.items).get('2026-11-18')
    expect(paidAsLine?.reviewStatus).toBe('resolved')
    expect(paidAsLine?.effectiveAmountMinor).toBe(0)
    expect(converted.breakdown.totalEarnedMinor).toBe(
      held.breakdown.totalEarnedMinor,
    )
  })

  it('follows moved band edges and skips bands without a premium', () => {
    const rates: RateRules = {
      ...DEFAULT_PAYROLL_RATE_RULES,
      bands: {
        daytimeStart: '10:00',
        eveningStart: '20:00',
        nightStart: '00:00',
      },
      eveningPercent: 120,
      nightPercent: 100,
    }
    const premiums = premiumItems(
      evaluateAttendancePayrollMonth(fixedInput({ rates })).items,
    )
    // From 20:00 the Monday session earns 0.5 h × 10 GEL × 20%; the night hours earn nothing.
    expect(premiums.get('2026-11-16')?.calculatedAmountMinor).toBe(100)
    expect(premiums.has('2026-11-20')).toBe(false)
  })

  it('pays no premium for an early arrival but keeps night work that started before 05:00', () => {
    const premiums = premiumItems(
      evaluateAttendancePayrollMonth(
        fixedInput({
          sessions: [
            // Tuesday 08:30 arrival: before 10:00, but an early start, not night work.
            session('early', '2026-11-17', '08:30', '2026-11-17', '19:00'),
            // Wednesday 02:00 after-hours start: night work until 10:00 counts (8 h at 30%).
            session('night', '2026-11-18', '02:00', '2026-11-18', '10:00'),
          ],
        }),
      ).items,
    )
    expect(premiums.has('2026-11-17')).toBe(false)
    expect(premiums.get('2026-11-18')?.calculatedSeconds).toBe(8 * 3600)
    expect(premiums.get('2026-11-18')?.calculatedAmountMinor).toBe(2400)
  })

  it('creates nothing without a premium or for hourly salaries', () => {
    const noPremium = evaluateAttendancePayrollMonth(
      fixedInput({
        rates: {
          ...DEFAULT_PAYROLL_RATE_RULES,
          eveningPercent: 100,
          nightPercent: 100,
        },
      }),
    )
    expect(premiumItems(noPremium.items).size).toBe(0)

    const hourly = evaluateAttendancePayrollMonth(
      fixedInput({ salaryTerms: [term('hourly', 1000)] }),
    )
    expect(premiumItems(hourly.items).size).toBe(0)
  })
})
