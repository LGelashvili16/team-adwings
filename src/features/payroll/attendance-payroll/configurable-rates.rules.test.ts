import { describe, expect, it } from 'vitest'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import { evaluateAttendancePayrollMonth } from './evaluate-month.rules'
import { localDateTimeToUtcMs } from './local-time.rules'
import type { EvaluateMonthInput } from './evaluation.types'
import type { AttendancePayrollDecisionRecord } from '../attendance-payroll.types'
import type { RateRules } from '../rates/payroll-rates.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from '../salary.types'

const TZ = 'Asia/Tbilisi'

function monthSchedule(month: string): EmployeeScheduleDay[] {
  const [year, value] = month.split('-').map(Number)
  const days = new Date(Date.UTC(year, value, 0)).getUTCDate()
  return Array.from({ length: days }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, '0')}`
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

function hourlyInput(rates?: RateRules): EvaluateMonthInput {
  return {
    month: '2026-11',
    today: '2026-11-25',
    timezone: TZ,
    employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
    employmentConfirmed: true,
    salaryTerms: [term('hourly', 2000)],
    scheduleDays: monthSchedule('2026-11'),
    approvedLeaves: [],
    restDayPolicyTimeline: [],
    sessions: [
      session('weekday', '2026-11-16', '10:00', '2026-11-16', '21:00'),
      session('overnight', '2026-11-18', '20:00', '2026-11-19', '01:00'),
      session('rest-day', '2026-11-21', '00:00', '2026-11-21', '02:00'),
    ],
    decisionsByKey: new Map(),
    ...(rates ? { rates } : {}),
  }
}

describe('configurable payroll rates', () => {
  it('keeps default calculations and review hashes identical when rules are stored explicitly', () => {
    const implicit = evaluateAttendancePayrollMonth(hourlyInput())
    const explicit = evaluateAttendancePayrollMonth(
      hourlyInput(DEFAULT_PAYROLL_RATE_RULES),
    )
    expect(explicit.items.map((item) => item.sourceHash)).toEqual(
      implicit.items.map((item) => item.sourceHash),
    )
    expect(explicit.hourlyCalculatedMinor).toBe(implicit.hourlyCalculatedMinor)
    expect(implicit.rates).toEqual(DEFAULT_PAYROLL_RATE_RULES)
  })

  it('prices hourly work with moved band edges and changed premiums', () => {
    const rates: RateRules = {
      ...DEFAULT_PAYROLL_RATE_RULES,
      bands: {
        daytimeStart: '07:00',
        eveningStart: '20:00',
        nightStart: '23:00',
      },
      eveningPercent: 115,
      nightPercent: 150,
      hourlyRestDayPercent: 140,
    }
    const result = evaluateAttendancePayrollMonth(hourlyInput(rates))
    const byDate = new Map(result.items.map((item) => [item.date, item]))
    // 10:00-20:00 daytime (200 GEL) + 20:00-21:00 evening at 115% (23 GEL).
    expect(byDate.get('2026-11-16')?.effectiveAmountMinor).toBe(22300)
    // 20:00-23:00 evening (69 GEL) + 23:00-00:00 night at 150% (30 GEL).
    expect(byDate.get('2026-11-18')?.effectiveAmountMinor).toBe(9900)
    expect(byDate.get('2026-11-19')?.effectiveAmountMinor).toBe(3000)
    // Rest-day hours use only the rest-day premium: 2h at 140%.
    expect(byDate.get('2026-11-21')?.effectiveAmountMinor).toBe(5600)
    expect(result.rates).toEqual(rates)
  })

  it('uses the stored fixed rest-day bonus percentage', () => {
    const input: EvaluateMonthInput = {
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [term('monthly', 210000)],
      scheduleDays: monthSchedule('2026-11'),
      approvedLeaves: [],
      restDayPolicyTimeline: [
        {
          version: 1,
          effectiveFrom: '2026-11-01',
          restDayClockInAllowed: true,
          autoRestDayBonusEnabled: true,
        },
      ],
      sessions: [session('rest', '2026-11-21', '10:00', '2026-11-21', '18:00')],
      decisionsByKey: new Map(),
    }
    const defaults = evaluateAttendancePayrollMonth(input)
    const changed = evaluateAttendancePayrollMonth({
      ...input,
      rates: { ...DEFAULT_PAYROLL_RATE_RULES, fixedRestDayBonusPercent: 150 },
    })
    const bonus = (result: typeof defaults) =>
      result.items.find((item) => item.itemKind === 'fixed_rest_day_bonus')
    // November 2026 has 21 working days: 2,100 / 21 = 100 GEL per day.
    expect(bonus(defaults)?.calculatedAmountMinor).toBe(13000)
    expect(bonus(changed)?.calculatedAmountMinor).toBe(15000)
    expect(bonus(changed)?.formula.multiplierPercent).toBe(150)
    // A changed rate is part of the source, so an earlier HR decision would be flagged as stale.
    expect(bonus(changed)?.sourceHash).not.toBe(bonus(defaults)?.sourceHash)
  })

  describe('hour-based fixed rest-day bonus', () => {
    const hourBasis: RateRules = {
      ...DEFAULT_PAYROLL_RATE_RULES,
      fixedRestDayBasis: 'hour',
    }
    function fixedInput(
      decisions: Map<string, AttendancePayrollDecisionRecord> = new Map(),
    ): EvaluateMonthInput {
      return {
        month: '2026-11',
        today: '2026-11-25',
        timezone: TZ,
        employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
        employmentConfirmed: true,
        salaryTerms: [term('monthly', 210000)],
        scheduleDays: monthSchedule('2026-11'),
        approvedLeaves: [],
        restDayPolicyTimeline: [
          {
            version: 1,
            effectiveFrom: '2026-11-01',
            restDayClockInAllowed: true,
            autoRestDayBonusEnabled: true,
          },
        ],
        sessions: [
          session('rest', '2026-11-21', '10:00', '2026-11-21', '13:00'),
        ],
        decisionsByKey: decisions,
        rates: hourBasis,
      }
    }
    const bonusOf = (input: EvaluateMonthInput) => {
      const result = evaluateAttendancePayrollMonth(input)
      const item = result.items.find(
        (entry) => entry.itemKind === 'fixed_rest_day_bonus',
      )
      if (!item) throw new Error('rest-day bonus item missing')
      return { result, item }
    }
    const decision = (
      sourceHash: string,
      overrides: Partial<AttendancePayrollDecisionRecord> = {},
    ): Map<string, AttendancePayrollDecisionRecord> =>
      new Map([
        [
          'fixed_rest_day_bonus:2026-11-21',
          {
            version: 1,
            action: 'approved',
            sourceHash,
            calculatedSeconds: 10800,
            overrideSeconds: null,
            calculatedAmountMinor: 4333,
            overrideAmountMinor: null,
            note: '',
            reason: 'შემოწმებულია',
            actorName: 'HR',
            recordedAt: '2026-11-25T10:00:00.000Z',
            ...overrides,
          },
        ],
      ])

    it('prices the hours worked and holds the amount until HR decides', () => {
      const { result, item } = bonusOf(fixedInput())
      // 21 working days x 9h = 189h; 2,100 / 189 = 11.11 GEL per hour.
      expect(item.formula).toMatchObject({
        restDayBasis: 'hour',
        scheduledMonthSeconds: 189 * 3600,
        hourlyRateMinor: 1111,
        multiplierPercent: 130,
      })
      // 3h x 11.11 x 1.30 = 43.33 GEL, proposed but not counted yet.
      expect(item.calculatedAmountMinor).toBe(4333)
      expect(item.reviewStatus).toBe('needs_review')
      expect(item.effectiveAmountMinor).toBe(0)
      // A short shift is already paid less, so it is not flagged as short.
      expect(item.flags).not.toContain('short_rest_day_session')
      expect(result.breakdown.restDayAmountMinor).toBe(0)
      expect(result.adjustmentsNeedsReviewCount).toBe(1)
    })

    it('never counts the bonus and asks HR to convert an earlier approval', () => {
      const { item: proposed } = bonusOf(fixedInput())
      const approved = bonusOf(fixedInput(decision(proposed.sourceHash)))
      expect(approved.item.reviewStatus).toBe('needs_review')
      expect(approved.item.flags).toContain('auto_approval_retired')
      expect(approved.item.effectiveAmountMinor).toBe(0)

      const adjusted = bonusOf(
        fixedInput(
          decision(proposed.sourceHash, {
            action: 'overridden',
            overrideAmountMinor: 5000,
          }),
        ),
      )
      expect(adjusted.item.effectiveAmountMinor).toBe(0)
      expect(adjusted.item.flags).toContain('auto_approval_retired')

      const converted = bonusOf(
        fixedInput(
          decision(proposed.sourceHash, {
            action: 'converted',
            overrideAmountMinor: 4333,
          }),
        ),
      )
      expect(converted.item.reviewStatus).toBe('resolved')
      expect(converted.item.flags).not.toContain('overtime_needs_approval')
      expect(converted.item.effectiveAmountMinor).toBe(0)
      expect(converted.result.adjustmentsNeedsReviewCount).toBe(0)
    })

    it('holds the bonus again when attendance changes after approval', () => {
      const { item: proposed } = bonusOf(fixedInput())
      const changed = fixedInput(decision(proposed.sourceHash))
      changed.sessions = [
        session('rest', '2026-11-21', '10:00', '2026-11-21', '15:00'),
      ]
      const { result, item } = bonusOf(changed)
      expect(item.flags).toContain('stale_override')
      expect(item.effectiveAmountMinor).toBe(0)
      expect(result.adjustmentsNeedsReviewCount).toBe(1)
    })

    it('splits overnight sessions at local midnight like hourly pay', () => {
      const input = fixedInput()
      input.sessions = [
        // Friday is a working day: only the hours after midnight are on the rest day.
        session('fri-night', '2026-11-20', '22:00', '2026-11-21', '03:00'),
        session('sat-night', '2026-11-21', '20:00', '2026-11-22', '01:00'),
        // Monday is a working day again: only the hours before midnight count.
        session('sun-night', '2026-11-22', '22:00', '2026-11-23', '06:00'),
      ]
      const items = evaluateAttendancePayrollMonth(input).items.filter(
        (item) => item.itemKind === 'fixed_rest_day_bonus',
      )
      const byDate = new Map(items.map((item) => [item.date, item]))
      // Saturday: 3h + 4h = 7h x 11.11 x 1.30 = 101.10 GEL.
      expect(byDate.get('2026-11-21')).toMatchObject({
        calculatedSeconds: 7 * 3600,
        calculatedAmountMinor: 10110,
      })
      expect(byDate.get('2026-11-21')?.formula.sessionIds).toEqual([
        'fri-night',
        'sat-night',
      ])
      // Sunday: 1h + 2h = 3h = 43.33 GEL.
      expect(byDate.get('2026-11-22')).toMatchObject({
        calculatedSeconds: 3 * 3600,
        calculatedAmountMinor: 4333,
      })
      expect(byDate.has('2026-11-20')).toBe(false)
    })

    it('holds a zero proposal for a session still open on the rest day', () => {
      const input = fixedInput()
      input.sessions = [
        {
          ...session('open', '2026-11-21', '10:00', '2026-11-21', '10:00'),
          endedAt: null,
        },
      ]
      const { item } = bonusOf(input)
      expect(item.calculatedAmountMinor).toBe(0)
      expect(item.flags).toContain('incomplete_attendance')
      expect(item.reviewStatus).toBe('needs_review')
    })

    it('flags the divisor when a scheduled day has no usable hours', () => {
      const input = fixedInput()
      input.scheduleDays = input.scheduleDays.map((day) =>
        day.date === '2026-11-02' ? { ...day, hours: null } : day,
      )
      expect(bonusOf(input).item.flags).toContain('divisor_needs_review')
    })
  })

  it('prices GPS visits by the stored GPS rules without changing clock-in pay', () => {
    const rates: RateRules = {
      ...DEFAULT_PAYROLL_RATE_RULES,
      gps: {
        bands: {
          daytimeStart: '08:00',
          eveningStart: '18:00',
          nightStart: '23:00',
        },
        eveningPercent: 120,
        nightPercent: 140,
        restDayPercent: 150,
        allowanceMinutes: 30,
      },
    }
    const withoutGps = evaluateAttendancePayrollMonth(hourlyInput(rates))
    const result = evaluateAttendancePayrollMonth({
      ...hourlyInput(rates),
      gpsVisits: [
        {
          visitId: 'v1',
          jobId: 'job-1',
          jobTitle: 'მონტაჟი',
          workDate: '2026-11-17',
          confirmedEntryAt: tbilisi('2026-11-17', '17:00'),
          confirmedExitAt: tbilisi('2026-11-17', '19:00'),
          onSiteSeconds: 7200,
          status: 'completed',
        },
        {
          visitId: 'v2',
          jobId: 'job-2',
          jobTitle: 'შაბათის მონტაჟი',
          workDate: '2026-11-28',
          confirmedEntryAt: tbilisi('2026-11-28', '12:00'),
          confirmedExitAt: tbilisi('2026-11-28', '13:00'),
          onSiteSeconds: 3600,
          status: 'completed',
        },
      ],
    })
    const gps = (visitId: string) =>
      result.items.find(
        (item) => item.itemKey === `gps_job_earning:${visitId}`,
      )!
    // 1h daytime + 1h evening at 120% + 30 min at the evening exit band.
    expect(gps('v1').effectiveAmountMinor).toBe(2000 + 2400 + 1200)
    expect(gps('v1').formula.allowanceMinutes).toBe(30)
    // A rest day uses the GPS rest-day percentage for the time and the allowance.
    expect(gps('v2').effectiveAmountMinor).toBe(3000 + 1500)
    expect(result.hourlyCalculatedMinor).toBe(withoutGps.hourlyCalculatedMinor)
    expect(result.breakdown.totalWorkedSeconds).toBe(
      withoutGps.breakdown.totalWorkedSeconds,
    )
  })
})
