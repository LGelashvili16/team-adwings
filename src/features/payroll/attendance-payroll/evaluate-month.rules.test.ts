import { describe, expect, it } from 'vitest'
import { evaluateAttendancePayrollMonth } from './evaluate-month.rules'
import { resolveRestDayPolicy } from './effective-terms.rules'
import { subtractIntervals } from './intervals.rules'
import { localDateTimeToUtcMs } from './local-time.rules'
import {
  calculateFixedRestDayBonusMinor,
  calculateHourlySegmentMinor,
  calculateProratedFixedMinor,
} from './pay-amounts.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from '../salary.types'

const TZ = 'Asia/Tbilisi'

function buildMonthSchedule(
  month: string,
  hours: { start: string; end: string } = { start: '10:00', end: '19:00' },
  offWeekdays: number[] = [6, 7],
): EmployeeScheduleDay[] {
  const [year, m] = month.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate()
  const result: EmployeeScheduleDay[] = []
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7
    const isOff = offWeekdays.includes(weekday)
    result.push({
      date,
      kind: isOff ? 'day_off' : 'scheduled',
      source: 'company',
      employeeVersion: 1,
      companyEffectiveFrom: '2026-01-01',
      timezone: TZ,
      hours: isOff ? null : hours,
    })
  }
  return result
}

function tbilisi(date: string, clock: string) {
  const [h, m, s = 0] = clock.split(':').map(Number)
  return new Date(localDateTimeToUtcMs(date, h, m, s, TZ))
}

const monthly2200: SalaryTerm = {
  version: 1,
  effectiveFrom: '2026-01-01',
  kind: 'monthly',
  amountBasis: 'net',
  amountMinor: 220000,
  currency: 'GEL',
}

const hourly20: SalaryTerm = {
  version: 1,
  effectiveFrom: '2026-01-01',
  kind: 'hourly',
  amountBasis: 'net',
  amountMinor: 2000,
  currency: 'GEL',
}

describe('attendance-payroll pure calculation rules', () => {
  it('computes exact fixed rest-day bonus (2,200 GEL / 22 days * 1.30 = 130.00 GEL)', () => {
    expect(calculateFixedRestDayBonusMinor(220000, 22)).toBe(13000)
    // Half-up rounding check: 100000 / 21 * 1.30 = 6190.476 -> 6190
    expect(calculateFixedRestDayBonusMinor(100000, 21)).toBe(6190)
  })

  it('computes exact hourly segments including 2h GPS visit + 20m at 20 GEL/h * 1.30 = 60.67 GEL', () => {
    expect(calculateHourlySegmentMinor(2000, 3600, 100)).toBe(2000)
    expect(calculateHourlySegmentMinor(2000, 3 * 3600, 110)).toBe(6600)
    expect(calculateHourlySegmentMinor(2000, 3600, 130)).toBe(2600)
    expect(calculateHourlySegmentMinor(2000, 2 * 3600 + 20 * 60, 130)).toBe(
      6067,
    )
  })

  it('defaults rest-day policy to clock-in ON and auto bonus OFF when no history exists', () => {
    expect(resolveRestDayPolicy([], '2026-11-21')).toEqual({
      restDayClockInAllowed: true,
      autoRestDayBonusEnabled: false,
    })
  })

  it('generates no fixed rest-day bonus when auto switch is OFF, and one 130 GEL bonus when ON even with two sessions on the same rest date', () => {
    // November 2026 has 21 weekdays; use a custom schedule with 22 scheduled working days to match the 2,200 / 22 = 100 -> 130 GEL example.
    const schedule = buildMonthSchedule('2026-11')
    // Turn Saturday 2026-11-07 into scheduled so total working days = 22, leaving 2026-11-21 (Saturday) as rest day.
    const idx = schedule.findIndex((d) => d.date === '2026-11-07')
    schedule[idx] = {
      ...schedule[idx],
      kind: 'scheduled',
      hours: { start: '10:00', end: '19:00' },
    }

    const baseInput = {
      month: '2026-11',
      today: '2026-11-22',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [monthly2200],
      scheduleDays: schedule,
      approvedLeaves: [],
      sessions: [
        {
          id: 's1',
          workDate: '2026-11-21',
          timezone: TZ,
          startedAt: tbilisi('2026-11-21', '10:00'),
          endedAt: tbilisi('2026-11-21', '14:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        {
          id: 's2',
          workDate: '2026-11-21',
          timezone: TZ,
          startedAt: tbilisi('2026-11-21', '15:00'),
          endedAt: tbilisi('2026-11-21', '19:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    }

    const disabled = evaluateAttendancePayrollMonth({
      ...baseInput,
      restDayPolicyTimeline: [],
    })
    expect(disabled.autoBonusMinor).toBe(0)
    expect(
      disabled.items.filter((i) => i.itemKind === 'fixed_rest_day_bonus'),
    ).toHaveLength(0)

    const enabled = evaluateAttendancePayrollMonth({
      ...baseInput,
      restDayPolicyTimeline: [
        {
          version: 1,
          effectiveFrom: '2026-11-20',
          restDayClockInAllowed: true,
          autoRestDayBonusEnabled: true,
        },
      ],
    })
    const bonuses = enabled.items.filter(
      (i) => i.itemKind === 'fixed_rest_day_bonus',
    )
    expect(bonuses).toHaveLength(1)
    expect(bonuses[0].effectiveAmountMinor).toBe(13000)
    expect(bonuses[0].reviewStatus).toBe('ready')
    expect(bonuses[0].note).toBe('დასვენების დღეს მუშაობის ბონუსი (2026-11-21)')
    expect(enabled.autoBonusMinor).toBe(13000)
  })

  it('applies Option 1A for short fixed rest-day shift (<4h): full 130% bonus + needs_review warning', () => {
    const schedule = buildMonthSchedule('2026-11')
    const result = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-22',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [monthly2200],
      scheduleDays: schedule,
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
        {
          id: 'short-1',
          workDate: '2026-11-21',
          timezone: TZ,
          startedAt: tbilisi('2026-11-21', '10:00'),
          endedAt: tbilisi('2026-11-21', '12:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    const bonus = result.items.find(
      (i) => i.itemKind === 'fixed_rest_day_bonus',
    )!
    expect(bonus.flags).toContain('short_rest_day_session')
    expect(bonus.reviewStatus).toBe('needs_review')
    expect(bonus.calculatedAmountMinor).toBe(
      calculateFixedRestDayBonusMinor(220000, result.scheduledWorkingDays),
    )
    expect(result.adjustmentsNeedsReviewCount).toBe(1)
  })

  it('flags missing scheduled days without approved leave and skips days with approved leave', () => {
    const schedule = buildMonthSchedule('2026-11')
    const result = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-04', // Past scheduled days in Nov 2026: 2026-11-02 (Mon) and 2026-11-03 (Tue)
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [monthly2200],
      scheduleDays: schedule,
      approvedLeaves: [
        { kind: 'vacation', startDate: '2026-11-03', endDate: '2026-11-03' },
      ],
      restDayPolicyTimeline: [],
      sessions: [],
      decisionsByKey: new Map(),
    })

    const missing = result.items.filter(
      (i) => i.itemKind === 'missing_scheduled_day',
    )
    expect(missing.map((m) => m.date)).toEqual(['2026-11-02'])
    expect(missing[0].effectiveAmountMinor).toBe(0)
    expect(result.salaryNeedsReviewCount).toBe(1)
  })

  it('evaluates hourly 10:00-21:00 (220 GEL), overnight 20:00-01:00 (112 GEL), and non-stacking rest-day 2h (52 GEL)', () => {
    const schedule = buildMonthSchedule('2026-11', {
      start: '10:00',
      end: '19:00',
    })
    const result = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        // 2026-11-16 (Mon): 10:00-21:00 = 11h @ 20 GEL = 220 GEL
        {
          id: 'h1',
          workDate: '2026-11-16',
          timezone: TZ,
          startedAt: tbilisi('2026-11-16', '10:00'),
          endedAt: tbilisi('2026-11-16', '21:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        // 2026-11-18 20:00 -> 2026-11-19 01:00: 1h@1.0 + 3h@1.1 + 1h@1.3 = 20 + 66 + 26 = 112 GEL
        {
          id: 'h2',
          workDate: '2026-11-18',
          timezone: TZ,
          startedAt: tbilisi('2026-11-18', '20:00'),
          endedAt: tbilisi('2026-11-19', '01:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        // 2026-11-21 (Sat rest day): 00:00-02:00 = 2h @ 1.30x non-stacking = 52 GEL
        {
          id: 'h3',
          workDate: '2026-11-21',
          timezone: TZ,
          startedAt: tbilisi('2026-11-21', '00:00'),
          endedAt: tbilisi('2026-11-21', '02:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    const byDate = new Map(result.items.map((i) => [i.date, i]))
    expect(byDate.get('2026-11-16')?.effectiveAmountMinor).toBe(22000)
    expect(byDate.get('2026-11-16')?.reviewStatus).toBe('ready')
    // 2026-11-18 has 20:00-21:00 (20 GEL) + 21:00-00:00 (66 GEL) = 86 GEL
    expect(byDate.get('2026-11-18')?.effectiveAmountMinor).toBe(8600)
    // 2026-11-19 has 00:00-01:00 (26 GEL)
    expect(byDate.get('2026-11-19')?.effectiveAmountMinor).toBe(2600)
    // Rest day 00:00-02:00 = 52 GEL (single 30%, no stacking)
    expect(byDate.get('2026-11-21')?.effectiveAmountMinor).toBe(5200)
    expect(result.hourlyCalculatedMinor).toBe(22000 + 8600 + 2600 + 5200)
    expect(result.salaryNeedsReviewCount).toBe(0)
  })

  it('flags daytime hours beyond scheduled + 2h for HR review while pricing at 1.00x', () => {
    const schedule = buildMonthSchedule('2026-11', {
      start: '10:00',
      end: '18:00', // 8h schedule -> allowance is 10h
    })
    const result = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-20',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'long-day',
          workDate: '2026-11-16',
          timezone: TZ,
          startedAt: tbilisi('2026-11-16', '10:00'),
          endedAt: tbilisi('2026-11-16', '21:00'), // 11h daytime -> 1h excess
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    const item = result.items[0]
    expect(item.flags).toContain('excess_daytime_hours')
    expect(item.reviewStatus).toBe('needs_review')
    expect(item.calculatedAmountMinor).toBe(22000)
  })

  it('prices GPS job visits once with +20 min once per job per day and excludes linked GPS sessions from double counting', () => {
    const schedule = buildMonthSchedule('2026-11')
    const result = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'gps-s1',
          workDate: '2026-11-17',
          timezone: TZ,
          startedAt: tbilisi('2026-11-17', '11:00'),
          endedAt: tbilisi('2026-11-17', '13:00'),
          autoClosedAt: null,
          reviewState: 'approved',
          gpsVisitId: 'v1',
        },
      ],
      gpsVisits: [
        {
          visitId: 'v1',
          jobId: 'job-1',
          jobTitle: 'ბანერის მონტაჟი',
          workDate: '2026-11-17',
          confirmedEntryAt: tbilisi('2026-11-17', '11:00'),
          confirmedExitAt: tbilisi('2026-11-17', '13:00'),
          onSiteSeconds: 7200,
          status: 'completed',
          attendanceSessionId: 'gps-s1',
        },
        // Same job, same day second visit: no duplicate +20 min allowance!
        {
          visitId: 'v2',
          jobId: 'job-1',
          jobTitle: 'ბანერის მონტაჟი',
          workDate: '2026-11-17',
          confirmedEntryAt: tbilisi('2026-11-17', '15:00'),
          confirmedExitAt: tbilisi('2026-11-17', '16:00'),
          onSiteSeconds: 3600,
          status: 'completed',
        },
      ],
      decisionsByKey: new Map(),
    })

    expect(result.items).toHaveLength(2)
    expect(result.items[0].effectiveAmountMinor).toBe(6067) // 2h20m * 20 * 1.30
    expect(result.items[0].formula.allowanceMinutes).toBe(20)
    expect(result.items[1].effectiveAmountMinor).toBe(2600) // 1h00m * 20 * 1.30 (no second +20m)
    expect(result.items[1].formula.allowanceMinutes).toBe(0)
    expect(result.hourlyCalculatedMinor).toBe(6067 + 2600)
  })

  it('detects stale HR overrides when underlying attendance changes', () => {
    const schedule = buildMonthSchedule('2026-11')
    const first = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-22',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [monthly2200],
      scheduleDays: schedule,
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
        {
          id: 's1',
          workDate: '2026-11-21',
          timezone: TZ,
          startedAt: tbilisi('2026-11-21', '10:00'),
          endedAt: tbilisi('2026-11-21', '12:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })
    const bonus = first.items.find(
      (i) => i.itemKind === 'fixed_rest_day_bonus',
    )!

    // Valid override matches sourceHash -> ready/overridden with 90 GEL
    const overridden = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-22',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [monthly2200],
      scheduleDays: schedule,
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
        {
          id: 's1',
          workDate: '2026-11-21',
          timezone: TZ,
          startedAt: tbilisi('2026-11-21', '10:00'),
          endedAt: tbilisi('2026-11-21', '12:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map([
        [
          bonus.itemKey,
          {
            version: 1,
            action: 'overridden',
            sourceHash: bonus.sourceHash,
            calculatedSeconds: 7200,
            overrideSeconds: 7200,
            calculatedAmountMinor: bonus.calculatedAmountMinor,
            overrideAmountMinor: 9000,
            note: '',
            reason: 'შემცირდა 2-საათიანი ვიზიტის გამო',
            actorName: 'HR მენეჯერი',
            recordedAt: '2026-11-22T10:00:00.000Z',
          },
        ],
      ]),
    })
    expect(overridden.autoBonusMinor).toBe(9000)
    expect(overridden.adjustmentsNeedsReviewCount).toBe(0)

    // Session later edited to 16:00 -> sourceHash changes -> flagged stale_override!
    const stale = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-22',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [monthly2200],
      scheduleDays: schedule,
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
        {
          id: 's1',
          workDate: '2026-11-21',
          timezone: TZ,
          startedAt: tbilisi('2026-11-21', '10:00'),
          endedAt: tbilisi('2026-11-21', '16:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map([
        [
          bonus.itemKey,
          {
            version: 1,
            action: 'overridden',
            sourceHash: bonus.sourceHash,
            calculatedSeconds: 7200,
            overrideSeconds: 7200,
            calculatedAmountMinor: bonus.calculatedAmountMinor,
            overrideAmountMinor: 9000,
            note: '',
            reason: 'შემცირდა 2-საათიანი ვიზიტის გამო',
            actorName: 'HR მენეჯერი',
            recordedAt: '2026-11-22T10:00:00.000Z',
          },
        ],
      ]),
    })
    const staleItem = stale.items.find(
      (i) => i.itemKind === 'fixed_rest_day_bonus',
    )!
    expect(staleItem.flags).toContain('stale_override')
    expect(staleItem.reviewStatus).toBe('needs_review')
    expect(stale.adjustmentsNeedsReviewCount).toBe(1)
  })

  it('prorates Fixed -> Hourly mid-month transitions on Dec 9 by scheduled working days and splits first/second half cleanly', () => {
    // December 2026 has 23 weekdays: Dec 1-8 has 6 weekdays, Dec 9-31 has 17 weekdays.
    expect(calculateProratedFixedMinor(230000, 6, 23)).toBe(60000)
    expect(calculateProratedFixedMinor(230000, 17, 23)).toBe(170000)

    const schedule = buildMonthSchedule('2026-12')
    const fixed2300: SalaryTerm = {
      version: 1,
      effectiveFrom: '2026-01-01',
      kind: 'monthly',
      amountBasis: 'net',
      amountMinor: 230000,
      currency: 'GEL',
    }
    const hourlyDec9: SalaryTerm = {
      version: 2,
      effectiveFrom: '2026-12-09',
      kind: 'hourly',
      amountBasis: 'net',
      amountMinor: 2000,
      currency: 'GEL',
    }

    // Attended all 6 fixed scheduled days (Dec 1-4, 7-8) + hourly sessions on Dec 10 (8h) and Dec 18 (8h)
    const fixedDates = [
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-07',
      '2026-12-08',
    ]
    const result = evaluateAttendancePayrollMonth({
      month: '2026-12',
      today: '2026-12-31',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [fixed2300, hourlyDec9],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        ...fixedDates.map((d, idx) => ({
          id: `f-${idx}`,
          workDate: d,
          timezone: TZ,
          startedAt: tbilisi(d, '10:00'),
          endedAt: tbilisi(d, '19:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        })),
        {
          id: 'h-first',
          workDate: '2026-12-10',
          timezone: TZ,
          startedAt: tbilisi('2026-12-10', '10:00'),
          endedAt: tbilisi('2026-12-10', '18:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        {
          id: 'h-second',
          workDate: '2026-12-18',
          timezone: TZ,
          startedAt: tbilisi('2026-12-18', '10:00'),
          endedAt: tbilisi('2026-12-18', '18:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    expect(result.hasMixedSalaryKinds).toBe(true)
    expect(result.fixedProrationComplete).toBe(true)
    expect(result.scheduledWorkingDays).toBe(23)
    expect(result.proratedFixedMinor).toBe(60000)
    expect(result.firstHalfProratedFixedMinor).toBe(60000)
    expect(result.hourlyCalculatedMinor).toBe(32000)
    expect(result.firstHalfHourlyMinor).toBe(16000)
    expect(result.salaryNeedsReviewCount).toBe(0)
    expect(result.fixedProrationSegments).toEqual([
      {
        version: 1,
        startDate: '2026-12-01',
        endDate: '2026-12-08',
        monthlySalaryMinor: 230000,
        coveredWorkingDays: 6,
        firstHalfCoveredWorkingDays: 6,
        totalWorkingDays: 23,
        amountMinor: 60000,
        firstHalfAmountMinor: 60000,
      },
    ])
  })

  it('prorates Hourly -> Fixed mid-month transitions on Dec 9 symmetrically and falls back when schedule has gaps', () => {
    const schedule = buildMonthSchedule('2026-12')
    const hourlyStart: SalaryTerm = {
      version: 1,
      effectiveFrom: '2026-01-01',
      kind: 'hourly',
      amountBasis: 'net',
      amountMinor: 2000,
      currency: 'GEL',
    }
    const fixedDec9: SalaryTerm = {
      version: 2,
      effectiveFrom: '2026-12-09',
      kind: 'monthly',
      amountBasis: 'net',
      amountMinor: 230000,
      currency: 'GEL',
    }

    const result = evaluateAttendancePayrollMonth({
      month: '2026-12',
      today: '2026-12-09',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourlyStart, fixedDec9],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'h-early',
          workDate: '2026-12-03',
          timezone: TZ,
          startedAt: tbilisi('2026-12-03', '10:00'),
          endedAt: tbilisi('2026-12-03', '18:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    expect(result.hasMixedSalaryKinds).toBe(true)
    expect(result.fixedProrationComplete).toBe(true)
    // Dec 9-31 has 17 weekdays total, 5 weekdays in Dec 9-15
    expect(result.proratedFixedMinor).toBe(170000)
    expect(result.firstHalfProratedFixedMinor).toBe(50000)
    expect(result.hourlyCalculatedMinor).toBe(16000)
    expect(result.firstHalfHourlyMinor).toBe(16000)
    expect(result.salaryNeedsReviewCount).toBe(0)

    // Schedule gap disables automatic proration safely
    const gappedSchedule = schedule.map((day, idx) =>
      idx === 0
        ? { ...day, kind: 'unknown_history' as const, hours: null }
        : day,
    )
    const gapped = evaluateAttendancePayrollMonth({
      month: '2026-12',
      today: '2026-12-09',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourlyStart, fixedDec9],
      scheduleDays: gappedSchedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [],
      decisionsByKey: new Map(),
    })
    expect(gapped.hasMixedSalaryKinds).toBe(true)
    expect(gapped.fixedProrationComplete).toBe(false)
    expect(gapped.proratedFixedMinor).toBe(0)
  })

  it('flags incomplete_attendance on BOTH calendar days when an auto-closed session crosses midnight', () => {
    const schedule = buildMonthSchedule('2026-11')
    const result = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-29',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'auto-overnight',
          workDate: '2026-11-27',
          timezone: TZ,
          startedAt: tbilisi('2026-11-27', '23:27:03'),
          endedAt: tbilisi('2026-11-28', '17:27:03'),
          autoClosedAt: tbilisi('2026-11-28', '17:27:03'),
          reviewState: 'pending',
        },
      ],
      decisionsByKey: new Map(),
    })

    const fri = result.items.find((i) => i.date === '2026-11-27')!
    const sat = result.items.find((i) => i.date === '2026-11-28')!
    expect(fri.flags).toContain('incomplete_attendance')
    expect(fri.reviewStatus).toBe('needs_review')
    expect(sat.flags).toContain('incomplete_attendance')
    expect(sat.reviewStatus).toBe('needs_review')
    expect(result.salaryNeedsReviewCount).toBe(2)
  })

  it('computes per-band worked hours, earnings, shift fulfillment, and totals for hourly and fixed employees', () => {
    const schedule = buildMonthSchedule('2026-11')

    // Hourly: 9h daytime (10:00-19:00, full shift) + 2h evening (21:00-23:00, +10%) + 2h night (08:00-10:00, +30%) + 2h rest day (+30%)
    const hourlyResult = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-30',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'h-day-eve',
          workDate: '2026-11-10',
          timezone: TZ,
          startedAt: tbilisi('2026-11-10', '10:00'),
          endedAt: tbilisi('2026-11-10', '19:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        {
          id: 'h-eve',
          workDate: '2026-11-10',
          timezone: TZ,
          startedAt: tbilisi('2026-11-10', '21:00'),
          endedAt: tbilisi('2026-11-10', '23:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        {
          id: 'h-night',
          workDate: '2026-11-11',
          timezone: TZ,
          startedAt: tbilisi('2026-11-11', '08:00'),
          endedAt: tbilisi('2026-11-11', '10:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        {
          id: 'h-rest',
          workDate: '2026-11-14',
          timezone: TZ,
          startedAt: tbilisi('2026-11-14', '10:00'),
          endedAt: tbilisi('2026-11-14', '12:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    expect(hourlyResult.breakdown.standardSeconds).toBe(9 * 3600)
    expect(hourlyResult.breakdown.standardAmountMinor).toBe(18000)
    expect(hourlyResult.breakdown.eveningSeconds).toBe(2 * 3600)
    expect(hourlyResult.breakdown.eveningAmountMinor).toBe(4400)
    expect(hourlyResult.breakdown.nightSeconds).toBe(2 * 3600)
    expect(hourlyResult.breakdown.nightAmountMinor).toBe(5200)
    expect(hourlyResult.breakdown.restDaySeconds).toBe(2 * 3600)
    expect(hourlyResult.breakdown.restDayAmountMinor).toBe(5200)
    expect(hourlyResult.breakdown.fulfilledShiftDays).toBe(1)
    expect(hourlyResult.breakdown.scheduledShiftDays).toBe(21)
    expect(hourlyResult.breakdown.totalWorkedSeconds).toBe(15 * 3600)
    expect(hourlyResult.breakdown.totalEarnedMinor).toBe(32800)

    // Fixed monthly (2,200 GEL across 21 weekdays): 1 full 9h shift + 1 rest day (8h) with auto bonus on
    const fixedResult = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-30',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [monthly2200],
      scheduleDays: schedule,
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
        {
          id: 'f-day',
          workDate: '2026-11-10',
          timezone: TZ,
          startedAt: tbilisi('2026-11-10', '10:00'),
          endedAt: tbilisi('2026-11-10', '19:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
        {
          id: 'f-rest',
          workDate: '2026-11-14',
          timezone: TZ,
          startedAt: tbilisi('2026-11-14', '10:00'),
          endedAt: tbilisi('2026-11-14', '18:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      decisionsByKey: new Map(),
    })

    const expectedBonus = calculateFixedRestDayBonusMinor(220000, 21)
    expect(fixedResult.breakdown.standardSeconds).toBe(9 * 3600)
    expect(fixedResult.breakdown.standardAmountMinor).toBe(220000)
    expect(fixedResult.breakdown.fulfilledShiftDays).toBe(1)
    expect(fixedResult.breakdown.restDaySeconds).toBe(8 * 3600)
    expect(fixedResult.breakdown.restDayAmountMinor).toBe(expectedBonus)
    expect(fixedResult.breakdown.totalWorkedSeconds).toBe(17 * 3600)
    expect(fixedResult.breakdown.totalEarnedMinor).toBe(220000 + expectedBonus)
    expect(fixedResult.breakdown.fixedBaseNeedsConfirmation).toBe(false)
  })

  it('subtracts overlapping exclusion intervals accurately across partial, full, and multiple ranges', () => {
    const t = (clock: string) => tbilisi('2026-11-17', clock).getTime()

    // Full middle carve-out: 09:00-18:00 minus 11:00-13:00 -> [09:00-11:00, 13:00-18:00]
    const mid = subtractIntervals(t('09:00'), t('18:00'), [
      { startMs: t('11:00'), endMs: t('13:00') },
    ])
    expect(mid.subtractedSeconds).toBe(2 * 3600)
    expect(mid.remaining).toEqual([
      { startMs: t('09:00'), endMs: t('11:00') },
      { startMs: t('13:00'), endMs: t('18:00') },
    ])

    // Partial tail overlap: 09:00-14:00 minus 13:00-15:00 -> [09:00-13:00]
    const partial = subtractIntervals(t('09:00'), t('14:00'), [
      { startMs: t('13:00'), endMs: t('15:00') },
    ])
    expect(partial.subtractedSeconds).toBe(3600)
    expect(partial.remaining).toEqual([
      { startMs: t('09:00'), endMs: t('13:00') },
    ])

    // 100% covered: 11:00-13:00 minus 11:00-13:00 -> []
    const full = subtractIntervals(t('11:00'), t('13:00'), [
      { startMs: t('11:00'), endMs: t('13:00') },
    ])
    expect(full.subtractedSeconds).toBe(2 * 3600)
    expect(full.remaining).toEqual([])
  })

  it('holds unreviewed GPS conflicts out of totals, then carves overlapping manual time when approved or keeps manual-only when voided', () => {
    const schedule = buildMonthSchedule('2026-11')
    const baseInput = {
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'manual-s1',
          workDate: '2026-11-17',
          timezone: TZ,
          startedAt: tbilisi('2026-11-17', '09:00'),
          endedAt: tbilisi('2026-11-17', '18:00'),
          autoClosedAt: null,
          reviewState: 'approved',
          gpsVisitId: null,
        },
      ],
      gpsVisits: [
        {
          visitId: 'visit-conflict-1',
          jobId: 'job-1',
          jobTitle: 'საბურთალოს ობიექტი',
          workDate: '2026-11-17',
          confirmedEntryAt: tbilisi('2026-11-17', '11:00'),
          confirmedExitAt: tbilisi('2026-11-17', '13:00'),
          onSiteSeconds: 7200,
          status: 'conflict' as const,
          conflictReason: 'თანამშრომელს უკვე ჰქონდა ღია ხელით დასწრების სესია.',
        },
      ],
    }

    // 1. Before HR decides: manual 09:00-18:00 = 1h night (26 GEL) + 8h day (160 GEL) = 186 GEL, 9h total (no double counting!)
    const pending = evaluateAttendancePayrollMonth({
      ...baseInput,
      decisionsByKey: new Map(),
    })
    const pendingConflict = pending.items.find(
      (item) => item.itemKind === 'gps_conflict',
    )!
    expect(pendingConflict.reviewStatus).toBe('needs_review')
    expect(pendingConflict.calculatedSeconds).toBe(7200)
    expect(pendingConflict.calculatedAmountMinor).toBe(5200)
    expect(pendingConflict.effectiveSeconds).toBe(0)
    expect(pendingConflict.effectiveAmountMinor).toBe(0)
    expect(pendingConflict.formula.overlapSeconds).toBe(7200)
    expect(pendingConflict.formula.overlappingSessions).toHaveLength(1)
    expect(pending.salaryNeedsReviewCount).toBe(1)
    expect(pending.hourlyPayableSeconds).toBe(9 * 3600)
    expect(pending.hourlyCalculatedMinor).toBe(18600)
    expect(pending.breakdown.gpsSeconds).toBe(0)
    expect(pending.breakdown.pendingGpsSeconds).toBe(7200)
    expect(pending.breakdown.totalWorkedSeconds).toBe(9 * 3600)
    expect(pending.gpsVisits).toHaveLength(1)
    expect(pending.gpsVisits[0].payrollReviewStatus).toBe('needs_review')

    // 2. HR approves counting GPS zone hours: 11:00-13:00 carved from manual (7h = 146 GEL) + 2h GPS 1.30x (52 GEL) = 9h, 198 GEL!
    const approved = evaluateAttendancePayrollMonth({
      ...baseInput,
      decisionsByKey: new Map([
        [
          pendingConflict.itemKey,
          {
            version: 1,
            action: 'approved',
            sourceHash: pendingConflict.sourceHash,
            calculatedSeconds: 7200,
            overrideSeconds: null,
            calculatedAmountMinor: 5200,
            overrideAmountMinor: null,
            note: '',
            reason: 'ობიექტზე მუშაობა დადასტურდა',
            actorName: 'HR',
            recordedAt: '2026-11-25T10:00:00Z',
          },
        ],
      ]),
    })
    const approvedHourly = approved.items.find(
      (item) => item.itemKind === 'hourly_earning',
    )!
    const approvedConflict = approved.items.find(
      (item) => item.itemKind === 'gps_conflict',
    )!
    expect(approved.salaryNeedsReviewCount).toBe(0)
    expect(approvedHourly.effectiveSeconds).toBe(7 * 3600)
    expect(approvedHourly.effectiveAmountMinor).toBe(14600)
    expect(approvedHourly.formula.carvedGpsSeconds).toBe(7200)
    expect(approvedConflict.effectiveSeconds).toBe(7200)
    expect(approvedConflict.effectiveAmountMinor).toBe(5200)
    expect(approved.breakdown.gpsSeconds).toBe(7200)
    expect(approved.breakdown.pendingGpsSeconds).toBe(0)
    expect(approved.breakdown.totalWorkedSeconds).toBe(9 * 3600)
    expect(approved.hourlyCalculatedMinor).toBe(19800)

    // 3. HR voids GPS zone hours: manual stays full 9h = 186 GEL, GPS = 0, payout ready
    const voided = evaluateAttendancePayrollMonth({
      ...baseInput,
      decisionsByKey: new Map([
        [
          pendingConflict.itemKey,
          {
            version: 1,
            action: 'voided',
            sourceHash: pendingConflict.sourceHash,
            calculatedSeconds: 7200,
            overrideSeconds: null,
            calculatedAmountMinor: 5200,
            overrideAmountMinor: null,
            note: '',
            reason: 'ტრეკერი სხვა მანქანაში იყო',
            actorName: 'HR',
            recordedAt: '2026-11-25T10:00:00Z',
          },
        ],
      ]),
    })
    expect(voided.salaryNeedsReviewCount).toBe(0)
    expect(voided.breakdown.gpsSeconds).toBe(0)
    expect(voided.breakdown.pendingGpsSeconds).toBe(0)
    expect(voided.breakdown.totalWorkedSeconds).toBe(9 * 3600)
    expect(voided.hourlyCalculatedMinor).toBe(18600)
  })

  it('handles partial overlap and 100% overlap cleanly on approved GPS conflicts without double counting', () => {
    const schedule = buildMonthSchedule('2026-11')

    // Partial overlap: manual 09:00-14:00 (5h) + GPS 13:00-15:00 (2h) -> 4h ordinary (86 GEL) + 2h GPS (52 GEL) = 6h, 138 GEL
    const partialProbe = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'p1',
          workDate: '2026-11-17',
          timezone: TZ,
          startedAt: tbilisi('2026-11-17', '09:00'),
          endedAt: tbilisi('2026-11-17', '14:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      gpsVisits: [
        {
          visitId: 'vp1',
          jobId: 'job-p',
          jobTitle: 'ვაკის ობიექტი',
          workDate: '2026-11-17',
          confirmedEntryAt: tbilisi('2026-11-17', '13:00'),
          confirmedExitAt: tbilisi('2026-11-17', '15:00'),
          onSiteSeconds: 7200,
          status: 'conflict',
        },
      ],
      decisionsByKey: new Map(),
    })
    const partialConflict = partialProbe.items.find(
      (i) => i.itemKind === 'gps_conflict',
    )!
    const partialApproved = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'p1',
          workDate: '2026-11-17',
          timezone: TZ,
          startedAt: tbilisi('2026-11-17', '09:00'),
          endedAt: tbilisi('2026-11-17', '14:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      gpsVisits: [
        {
          visitId: 'vp1',
          jobId: 'job-p',
          jobTitle: 'ვაკის ობიექტი',
          workDate: '2026-11-17',
          confirmedEntryAt: tbilisi('2026-11-17', '13:00'),
          confirmedExitAt: tbilisi('2026-11-17', '15:00'),
          onSiteSeconds: 7200,
          status: 'conflict',
        },
      ],
      decisionsByKey: new Map([
        [
          partialConflict.itemKey,
          {
            version: 1,
            action: 'approved',
            sourceHash: partialConflict.sourceHash,
            calculatedSeconds: 7200,
            overrideSeconds: null,
            calculatedAmountMinor: 5200,
            overrideAmountMinor: null,
            note: '',
            reason: 'ნაწილობრივი გადაკვეთა დადასტურდა',
            actorName: 'HR',
            recordedAt: '2026-11-25T10:00:00Z',
          },
        ],
      ]),
    })
    expect(partialApproved.breakdown.totalWorkedSeconds).toBe(6 * 3600)
    expect(partialApproved.hourlyCalculatedMinor).toBe(13800)

    // 100% overlap: manual 11:00-13:00 + GPS 11:00-13:00 -> ordinary completely carved out (0), GPS = 2h (52 GEL)
    const fullProbe = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'f1',
          workDate: '2026-11-17',
          timezone: TZ,
          startedAt: tbilisi('2026-11-17', '11:00'),
          endedAt: tbilisi('2026-11-17', '13:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      gpsVisits: [
        {
          visitId: 'vf1',
          jobId: 'job-f',
          jobTitle: 'დიღმის ობიექტი',
          workDate: '2026-11-17',
          confirmedEntryAt: tbilisi('2026-11-17', '11:00'),
          confirmedExitAt: tbilisi('2026-11-17', '13:00'),
          onSiteSeconds: 7200,
          status: 'conflict',
        },
      ],
      decisionsByKey: new Map(),
    })
    const fullConflict = fullProbe.items.find(
      (i) => i.itemKind === 'gps_conflict',
    )!
    const fullApproved = evaluateAttendancePayrollMonth({
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: schedule,
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'f1',
          workDate: '2026-11-17',
          timezone: TZ,
          startedAt: tbilisi('2026-11-17', '11:00'),
          endedAt: tbilisi('2026-11-17', '13:00'),
          autoClosedAt: null,
          reviewState: 'approved',
        },
      ],
      gpsVisits: [
        {
          visitId: 'vf1',
          jobId: 'job-f',
          jobTitle: 'დიღმის ობიექტი',
          workDate: '2026-11-17',
          confirmedEntryAt: tbilisi('2026-11-17', '11:00'),
          confirmedExitAt: tbilisi('2026-11-17', '13:00'),
          onSiteSeconds: 7200,
          status: 'conflict',
        },
      ],
      decisionsByKey: new Map([
        [
          fullConflict.itemKey,
          {
            version: 1,
            action: 'approved',
            sourceHash: fullConflict.sourceHash,
            calculatedSeconds: 7200,
            overrideSeconds: null,
            calculatedAmountMinor: 5200,
            overrideAmountMinor: null,
            note: '',
            reason: 'სრული დამთხვევა გადატანილია GPS-ზე',
            actorName: 'HR',
            recordedAt: '2026-11-25T10:00:00Z',
          },
        ],
      ]),
    })
    expect(fullApproved.breakdown.standardSeconds).toBe(0)
    expect(fullApproved.breakdown.gpsSeconds).toBe(7200)
    expect(fullApproved.breakdown.totalWorkedSeconds).toBe(7200)
    expect(fullApproved.hourlyCalculatedMinor).toBe(5200)
  })
})
