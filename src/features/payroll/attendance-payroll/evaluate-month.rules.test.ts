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
import type { AttendancePayrollDecisionRecord } from '../attendance-payroll.types'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import type { RateRules } from '../rates/payroll-rates.rules'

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

  it('computes exact hourly segments, including 2h 20m at 20 GEL/h * 1.30 = 60.67 GEL', () => {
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
    // Calculated, but held out of pay until HR or an administrator approves it.
    expect(bonuses[0].calculatedAmountMinor).toBe(13000)
    expect(bonuses[0].effectiveAmountMinor).toBe(0)
    expect(bonuses[0].reviewStatus).toBe('needs_review')
    expect(bonuses[0].note).toBe('დასვენების დღეს მუშაობის ბონუსი (2026-11-21)')
    expect(enabled.breakdown.totalEarnedMinor).toBe(
      disabled.breakdown.totalEarnedMinor,
    )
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

  it('prices GPS visits by the GPS bands and keeps them out of salary until approved', () => {
    const input = {
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: buildMonthSchedule('2026-11'),
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [
        {
          id: 'clock-in',
          workDate: '2026-11-17',
          timezone: TZ,
          startedAt: tbilisi('2026-11-17', '10:00'),
          endedAt: tbilisi('2026-11-17', '19:00'),
          autoClosedAt: null,
          reviewState: 'approved',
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
        },
        // Same job and day: counted again, without a second allowance.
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
        // Another job the same day earns its own allowance, priced at the evening exit band.
        {
          visitId: 'v3',
          jobId: 'job-2',
          jobTitle: 'ვიტრინა',
          workDate: '2026-11-17',
          confirmedEntryAt: tbilisi('2026-11-17', '20:00'),
          confirmedExitAt: tbilisi('2026-11-17', '22:00'),
          onSiteSeconds: 7200,
          status: 'completed',
        },
        {
          visitId: 'v4',
          jobId: 'job-3',
          jobTitle: 'გადაფარული ზონა',
          workDate: '2026-11-18',
          confirmedEntryAt: tbilisi('2026-11-18', '11:00'),
          confirmedExitAt: tbilisi('2026-11-18', '12:00'),
          onSiteSeconds: 3600,
          status: 'uncertain',
          note: 'ზონა სხვა სამუშაოს ემთხვევა.',
        },
      ],
    } satisfies Omit<
      Parameters<typeof evaluateAttendancePayrollMonth>[0],
      'decisionsByKey'
    >
    const result = evaluateAttendancePayrollMonth({
      ...input,
      decisionsByKey: new Map(),
    })

    const gps = (visitId: string) =>
      result.items.find(
        (item) => item.itemKey === `gps_job_earning:${visitId}`,
      )!
    // 2h daytime (40.00) + 20m at daytime (6.67).
    expect(gps('v1').effectiveAmountMinor).toBe(4667)
    expect(gps('v1').formula.allowanceMinutes).toBe(20)
    expect(gps('v1').formula.overlapSeconds).toBe(7200)
    // GPS waits for a reviewer before it can count toward salary.
    expect(gps('v1').reviewStatus).toBe('needs_review')
    expect(gps('v2').effectiveAmountMinor).toBe(2000)
    expect(gps('v2').formula.allowanceMinutes).toBe(0)
    // 1h daytime (20.00) + 1h evening at 110% (22.00) + 20m at the evening exit band (7.33).
    expect(gps('v3').effectiveAmountMinor).toBe(4933)
    expect(
      gps('v3').formula.segments?.map(
        ({ band, seconds, multiplierPercent }) => [
          band,
          seconds,
          multiplierPercent,
        ],
      ),
    ).toEqual([
      ['daytime', 3600, 100],
      ['evening', 3600, 110],
      ['gps_allowance', 1200, 110],
    ])
    expect(gps('v4').flags).toEqual(['gps_uncertain_visit'])
    expect(gps('v4').reviewStatus).toBe('needs_review')
    expect(gps('v4').formula.allowanceMinutes).toBe(0)
    expect(gps('v4').note).toBe('ზონა სხვა სამუშაოს ემთხვევა.')

    // Before approval salary counts only the clock-in counter: 9h daytime at 20 GEL.
    expect(result.hourlyCalculatedMinor).toBe(18000)
    expect(result.hourlyPayableSeconds).toBe(9 * 3600)
    expect(result.salaryNeedsReviewCount).toBe(0)
    expect(result.breakdown.totalWorkedSeconds).toBe(9 * 3600)
    // Waiting GPS is reported beside salary, never inside it.
    expect(result.breakdown.gpsSeconds).toBe(0)
    expect(result.breakdown.gpsAmountMinor).toBe(0)
    expect(result.breakdown.gpsWaitingCount).toBe(4)
    expect(result.breakdown.pendingGpsSeconds).toBe(
      2 * 3600 + 1200 + 3600 + 2 * 3600 + 1200 + 3600,
    )
    expect(result.breakdown.pendingGpsAmountMinor).toBe(
      4667 + 2000 + 4933 + 2000,
    )
    expect(result.gpsVisits.map((visit) => visit.payrollAmountMinor)).toEqual([
      4667, 2000, 4933, 2000,
    ])

    // Approving v1 (inside the clock-in) replaces those 2h; approving v3 (after clock-out) adds.
    const approve = (
      visitId: string,
    ): [string, AttendancePayrollDecisionRecord] => {
      const item = gps(visitId)
      return [
        item.itemKey,
        {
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
          recordedAt: '2026-11-25T10:00:00Z',
        },
      ]
    }
    const decisions = new Map([approve('v1'), approve('v3')])
    const approved = evaluateAttendancePayrollMonth({
      ...input,
      decisionsByKey: decisions,
    })
    const approvedGps = (visitId: string) =>
      approved.items.find(
        (item) => item.itemKey === `gps_job_earning:${visitId}`,
      )!
    expect(approvedGps('v1').reviewStatus).toBe('approved')
    expect(approvedGps('v3').reviewStatus).toBe('approved')
    const clockIn = approved.items.find(
      (item) => item.itemKind === 'hourly_earning',
    )!
    // 9h clock-in minus the 2h v1 paid by GPS: each second is paid once.
    expect(clockIn.effectiveSeconds).toBe(7 * 3600)
    expect(clockIn.effectiveAmountMinor).toBe(14000)
    expect(clockIn.formula.carvedGpsSeconds).toBe(7200)
    expect(approved.hourlyCalculatedMinor).toBe(14000 + 4667 + 4933)
    expect(approved.hourlyPayableSeconds).toBe(
      7 * 3600 + (7200 + 1200) + (7200 + 1200),
    )
    expect(approved.breakdown.gpsAmountMinor).toBe(4667 + 4933)
    expect(approved.breakdown.gpsWaitingCount).toBe(2)
    expect(approved.breakdown.pendingGpsAmountMinor).toBe(2000 + 2000)
    expect(approved.breakdown.totalWorkedSeconds).toBe(
      7 * 3600 + (7200 + 1200) + (7200 + 1200),
    )

    // A clock-in correction changes what the approval replaced, so it must be reviewed again.
    const corrected = evaluateAttendancePayrollMonth({
      ...input,
      sessions: [
        { ...input.sessions[0], endedAt: tbilisi('2026-11-17', '12:00') },
      ],
      decisionsByKey: decisions,
    })
    const staleV1 = corrected.items.find(
      (item) => item.itemKey === 'gps_job_earning:v1',
    )!
    expect(staleV1.reviewStatus).toBe('needs_review')
    expect(
      corrected.items.find((item) => item.itemKind === 'hourly_earning')!
        .effectiveSeconds,
    ).toBe(2 * 3600)
  })

  it('flags GPS visits longer than the review limit without changing their time', () => {
    const visit = (
      visitId: string,
      start: string,
      end: string,
      seconds: number,
    ) => ({
      visitId,
      jobId: `job-${visitId}`,
      jobTitle: 'ბანერის მონტაჟი',
      workDate: '2026-11-17',
      confirmedEntryAt: tbilisi('2026-11-17', start),
      confirmedExitAt: tbilisi(end > start ? '2026-11-17' : '2026-11-18', end),
      onSiteSeconds: seconds,
      status: 'completed' as const,
    })
    const evaluate = (rates?: RateRules) =>
      evaluateAttendancePayrollMonth({
        month: '2026-11',
        today: '2026-11-25',
        timezone: TZ,
        employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
        employmentConfirmed: true,
        salaryTerms: [hourly20],
        scheduleDays: buildMonthSchedule('2026-11'),
        approvedLeaves: [],
        restDayPolicyTimeline: [],
        sessions: [],
        // A normal 2h visit, and a tracker left on site from 18:00 to 07:00 the next day.
        gpsVisits: [
          visit('short', '11:00', '13:00', 2 * 3600),
          visit('overnight', '18:00', '07:00', 13 * 3600),
        ],
        decisionsByKey: new Map(),
        rates,
      })
    const flagsOf = (result: ReturnType<typeof evaluate>, visitId: string) =>
      result.items.find((item) => item.itemKey === `gps_job_earning:${visitId}`)
        ?.flags

    const byDefault = evaluate()
    expect(flagsOf(byDefault, 'short')).toEqual([])
    expect(flagsOf(byDefault, 'overnight')).toEqual(['gps_long_visit'])
    expect(
      byDefault.items.find(
        (item) => item.itemKey === 'gps_job_earning:overnight',
      )?.formula.onSiteSeconds,
    ).toBe(13 * 3600)

    const stricter = evaluate({
      ...DEFAULT_PAYROLL_RATE_RULES,
      gpsLongVisitMinutes: 90,
    })
    expect(flagsOf(stricter, 'short')).toEqual(['gps_long_visit'])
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
    // An override saved before conversions existed no longer pays; HR re-adds it as a manual line.
    const overriddenBonus = overridden.items.find(
      (item) => item.itemKey === bonus.itemKey,
    )
    expect(overriddenBonus?.effectiveAmountMinor).toBe(0)
    expect(overriddenBonus?.flags).toContain('auto_approval_retired')
    expect(overridden.adjustmentsNeedsReviewCount).toBe(1)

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
        unpaidLeaveDays: 0,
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
    // The rest-day bonus is calculated but waits for approval before it counts.
    expect(
      fixedResult.items.find((item) => item.itemKind === 'fixed_rest_day_bonus')
        ?.calculatedAmountMinor,
    ).toBe(expectedBonus)
    expect(fixedResult.breakdown.restDayAmountMinor).toBe(0)
    expect(fixedResult.breakdown.totalWorkedSeconds).toBe(17 * 3600)
    expect(fixedResult.breakdown.totalEarnedMinor).toBe(220000)
    expect(fixedResult.breakdown.fixedBaseNeedsConfirmation).toBe(false)
  })

  it('subtracts overlapping intervals accurately across partial, full, and multiple ranges', () => {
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

  it('uses the GPS rest-day and night rates and counts approved or overridden GPS without clock-in', () => {
    const baseInput = {
      month: '2026-11',
      today: '2026-11-25',
      timezone: TZ,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
      employmentConfirmed: true,
      salaryTerms: [hourly20],
      scheduleDays: buildMonthSchedule('2026-11'),
      approvedLeaves: [],
      restDayPolicyTimeline: [],
      sessions: [],
      gpsVisits: [
        {
          visitId: 'rest-day',
          jobId: 'job-1',
          jobTitle: 'შაბათის მონტაჟი',
          workDate: '2026-11-21',
          confirmedEntryAt: tbilisi('2026-11-21', '10:00'),
          confirmedExitAt: tbilisi('2026-11-21', '12:00'),
          onSiteSeconds: 7200,
          status: 'completed' as const,
        },
        {
          visitId: 'overnight',
          jobId: 'job-2',
          jobTitle: 'ღამის მონტაჟი',
          workDate: '2026-11-18',
          confirmedEntryAt: tbilisi('2026-11-18', '23:00'),
          confirmedExitAt: tbilisi('2026-11-19', '01:00'),
          onSiteSeconds: 7200,
          status: 'completed' as const,
        },
      ],
    }

    const calculated = evaluateAttendancePayrollMonth({
      ...baseInput,
      decisionsByKey: new Map(),
    })
    const restDay = calculated.items.find(
      (item) => item.itemKey === 'gps_job_earning:rest-day',
    )!
    const overnight = calculated.items.find(
      (item) => item.itemKey === 'gps_job_earning:overnight',
    )!
    // 2h + 20m, all at the GPS rest-day 130%.
    expect(restDay.effectiveAmountMinor).toBe(5200 + 867)
    // 1h evening at 110% + 1h night at 130% + 20m at the night exit band.
    expect(overnight.effectiveAmountMinor).toBe(2200 + 2600 + 867)
    expect(overnight.date).toBe('2026-11-18')
    expect(calculated.hourlyCalculatedMinor).toBe(0)
    expect(calculated.breakdown.gpsAmountMinor).toBe(0)
    expect(calculated.breakdown.pendingGpsAmountMinor).toBe(6067 + 5667)

    const decided = evaluateAttendancePayrollMonth({
      ...baseInput,
      decisionsByKey: new Map([
        [
          restDay.itemKey,
          {
            version: 1,
            action: 'voided',
            sourceHash: restDay.sourceHash,
            calculatedSeconds: restDay.calculatedSeconds,
            overrideSeconds: null,
            calculatedAmountMinor: restDay.calculatedAmountMinor,
            overrideAmountMinor: null,
            note: '',
            reason: 'ობიექტზე არ ყოფილა',
            actorName: 'HR',
            recordedAt: '2026-11-25T10:00:00Z',
          },
        ],
        [
          overnight.itemKey,
          {
            version: 1,
            action: 'overridden',
            sourceHash: overnight.sourceHash,
            calculatedSeconds: overnight.calculatedSeconds,
            overrideSeconds: 7200,
            calculatedAmountMinor: overnight.calculatedAmountMinor,
            overrideAmountMinor: 5000,
            note: '',
            reason: 'დამატებითი დრო არ ეკუთვნის',
            actorName: 'HR',
            recordedAt: '2026-11-25T10:00:00Z',
          },
        ],
      ]),
    })
    // The void pays nothing; the override is added as is, with no clock-in to replace.
    expect(decided.breakdown.gpsAmountMinor).toBe(5000)
    expect(decided.breakdown.gpsSeconds).toBe(7200)
    expect(decided.breakdown.gpsWaitingCount).toBe(0)
    expect(decided.hourlyCalculatedMinor).toBe(5000)
    expect(decided.hourlyPayableSeconds).toBe(7200)
    expect(decided.breakdown.totalWorkedSeconds).toBe(7200)
  })
})
