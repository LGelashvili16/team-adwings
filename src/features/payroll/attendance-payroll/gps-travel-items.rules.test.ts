import { describe, expect, it } from 'vitest'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import { evaluateAttendancePayrollMonth } from './evaluate-month.rules'
import { localDateTimeToUtcMs } from './local-time.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type {
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
} from '../attendance-payroll.types'
import type { SalaryTerm } from '../salary.types'
import type {
  AttendanceSessionInput,
  EvaluateMonthInput,
  GpsTravelLegPayrollInput,
} from './evaluation.types'

const TZ = 'Asia/Tbilisi'
const DAY = '2026-11-04'

function at(clock: string, date = DAY) {
  const [h, m] = clock.split(':').map(Number)
  return new Date(localDateTimeToUtcMs(date, h, m, 0, TZ))
}

/** November 2026, 10:00-18:00 on weekdays: crews work at the office until 18:00. */
function schedule(): EmployeeScheduleDay[] {
  return Array.from({ length: 30 }, (_, index) => {
    const date = `2026-11-${String(index + 1).padStart(2, '0')}`
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay()
    const off = weekday === 0 || weekday === 6
    return {
      date,
      kind: off ? 'day_off' : 'scheduled',
      source: 'company',
      employeeVersion: 1,
      companyEffectiveFrom: '2026-01-01',
      timezone: TZ,
      hours: off ? null : { start: '10:00', end: '18:00' },
    }
  })
}

/** 20 GEL per hour, so one paid minute is 33.33 tetri. */
const hourly: SalaryTerm = {
  version: 1,
  effectiveFrom: '2026-01-01',
  kind: 'hourly',
  amountBasis: 'net',
  amountMinor: 2000,
  currency: 'GEL',
}
const fixed: SalaryTerm = { ...hourly, kind: 'monthly', amountMinor: 168000 }

/** A leg whose road route is 65 km and 54 minutes of driving. */
function leg(
  id: string,
  from: string,
  to: string | null,
  overrides: Partial<GpsTravelLegPayrollInput> = {},
): GpsTravelLegPayrollInput {
  return {
    legId: id,
    workDate: DAY,
    timezone: TZ,
    originKind: 'office_exit',
    destinationKind: to === null ? 'not_returned' : 'visit_entry',
    fromJobTitle: null,
    toJobTitle: 'ობიექტი',
    departedAt: at(from),
    arrivedAt: to === null ? null : at(to),
    straightLineMeters: 50000,
    from: null,
    to: null,
    route: { meters: 65000, seconds: 54 * 60, provider: 'osrm' },
    officeDistanceJobId: 'job-1',
    overrideMeters: null,
    crewVisits: [{ visitId: `visit-${id}`, revision: 0 }],
    ...overrides,
  }
}

// Travel is on by default (decision 9).
const enabledRates = DEFAULT_PAYROLL_RATE_RULES

function evaluate(
  legs: GpsTravelLegPayrollInput[],
  options: {
    term?: SalaryTerm
    sessions?: AttendanceSessionInput[]
    decisions?: Map<string, AttendancePayrollDecisionRecord>
    rates?: EvaluateMonthInput['rates']
  } = {},
) {
  return evaluateAttendancePayrollMonth({
    month: '2026-11',
    today: '2026-11-06',
    timezone: TZ,
    employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
    employmentConfirmed: true,
    salaryTerms: [options.term ?? hourly],
    scheduleDays: schedule(),
    approvedLeaves: [],
    restDayPolicyTimeline: [],
    sessions: options.sessions ?? [],
    gpsTravelLegs: legs,
    decisionsByKey: options.decisions ?? new Map(),
    rates: options.rates ?? enabledRates,
  })
}

function travelItems(items: readonly AttendancePayrollItem[]) {
  return items.filter(
    (item) =>
      item.itemKind === 'gps_travel' || item.itemKind === 'fixed_gps_travel',
  )
}

function approved(
  item: AttendancePayrollItem,
): [string, AttendancePayrollDecisionRecord] {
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
      reason: 'GPS გზა დადასტურდა',
      actorName: 'HR',
      recordedAt: '2026-11-05T10:00:00.000Z',
    },
  ]
}

describe('paid GPS travel', () => {
  it('pays a single job out and back at the flat base rate, waiting for review', () => {
    const result = evaluate([
      leg('out', '18:05', '19:20'),
      leg('back', '21:30', '22:20', {
        originKind: 'visit_exit',
        destinationKind: 'office_entry',
        fromJobTitle: 'ობიექტი',
        toJobTitle: null,
      }),
    ])
    const [out, back] = travelItems(result.items)
    // Out: 75 minutes driven, 54 planned, so 54 are paid. 21 minutes over is within the 60
    // minute review threshold, so the leg is not flagged.
    expect(out).toMatchObject({
      itemKind: 'gps_travel',
      reviewStatus: 'needs_review',
      calculatedSeconds: 54 * 60,
      calculatedAmountMinor: 1800,
      flags: [],
    })
    expect(out.formula.travel).toMatchObject({
      distanceSource: 'route',
      plannedMeters: 65000,
      plannedSeconds: 54 * 60,
      actualSeconds: 75 * 60,
      paidSeconds: 54 * 60,
      scheduledSeconds: 0,
    })
    // Back: faster than planned, so the real 50 minutes are paid.
    expect(back).toMatchObject({
      calculatedSeconds: 50 * 60,
      calculatedAmountMinor: 1667,
      flags: [],
      title: 'GPS გზა · ობიექტი → ოფისი (2026-11-04)',
    })
    // Waiting travel is outside every total, like waiting GPS zone time.
    expect(result.breakdown.gpsSeconds).toBe(0)
    expect(result.breakdown.pendingGpsSeconds).toBe(104 * 60)
    expect(result.breakdown.gpsWaitingCount).toBe(2)
    expect(result.salaryNeedsReviewCount).toBe(0)
  })

  it('pays each leg of a chain of three jobs and the return', () => {
    const between = {
      originKind: 'visit_exit' as const,
      straightLineMeters: 10000,
      route: { meters: 13000, seconds: 23 * 60, provider: 'osrm' as const },
      officeDistanceJobId: null,
    }
    const result = evaluate([
      leg('a', '18:00', '18:50'),
      leg('b', '19:30', '19:50', between),
      leg('c', '20:40', '21:00', between),
      leg('back', '22:30', '23:20', {
        originKind: 'visit_exit',
        destinationKind: 'office_entry',
      }),
    ])
    // The legs between jobs have a 23 minute route.
    expect(
      travelItems(result.items).map((item) => item.calculatedSeconds),
    ).toEqual([50 * 60, 20 * 60, 20 * 60, 50 * 60])
  })

  it('pays only the planned time for a two-hour rest at home on the way', () => {
    const [item] = travelItems(
      evaluate([leg('detour', '18:05', '21:05')]).items,
    )
    expect(item.calculatedSeconds).toBe(54 * 60)
    expect(item.flags).toEqual(['gps_travel_over_planned'])
  })

  it('pays the planned return when the vehicle never came back to the office', () => {
    const [item] = travelItems(
      evaluate([
        leg('home', '21:30', null, {
          originKind: 'visit_exit',
          fromJobTitle: 'ობიექტი',
          toJobTitle: null,
        }),
      ]).items,
    )
    expect(item.calculatedSeconds).toBe(54 * 60)
    expect(item.flags).toEqual(['gps_travel_not_returned'])
    expect(item.formula.travel?.arrivedAt).toBeNull()
  })

  it('replaces the clock-in time after the vehicle left when the 18:00 clock-out was forgotten', () => {
    // The session ran to the 18:15 automatic cutoff; the vehicle left at 18:05.
    const session: AttendanceSessionInput = {
      id: 'day',
      workDate: DAY,
      timezone: TZ,
      startedAt: at('10:00'),
      endedAt: at('18:15'),
      autoClosedAt: null,
      reviewState: 'approved',
    }
    const travel = [leg('out', '18:05', '19:00')]
    const waiting = evaluate(travel, { sessions: [session] })
    const [pending] = travelItems(waiting.items)
    expect(pending.formula.overlapSeconds).toBe(10 * 60)

    const result = evaluate(travel, {
      sessions: [session],
      decisions: new Map([approved(pending)]),
    })
    const [paid] = travelItems(result.items)
    expect(paid.reviewStatus).toBe('approved')
    const clockIn = result.items.find(
      (item) => item.itemKind === 'hourly_earning' && item.date === DAY,
    )
    // Clock-in pays 10:00-18:05, travel pays 18:05-18:59: every second once.
    expect(clockIn?.calculatedSeconds).toBe(8 * 3600 + 5 * 60)
    expect(clockIn?.formula.carvedGpsSeconds).toBe(10 * 60)
    expect(result.breakdown.gpsTravelSeconds).toBe(54 * 60)
    expect(result.breakdown.totalWorkedSeconds).toBe(
      8 * 3600 + 5 * 60 + 54 * 60,
    )
  })

  it('pays hourly travel inside the shift too, replacing the clock-in time once approved', () => {
    const session: AttendanceSessionInput = {
      id: 'day',
      workDate: DAY,
      timezone: TZ,
      startedAt: at('10:00'),
      endedAt: at('18:00'),
      autoClosedAt: null,
      reviewState: 'approved',
    }
    const travel = [leg('noon', '12:00', '13:00')]
    const [pending] = travelItems(
      evaluate(travel, { sessions: [session] }).items,
    )
    // The noon drive is inside 10:00-18:00 and still a travel item (decision 8).
    expect(pending.calculatedSeconds).toBe(54 * 60)
    expect(pending.formula.travel?.scheduledSeconds).toBe(0)
    expect(pending.formula.overlapSeconds).toBe(54 * 60)

    const result = evaluate(travel, {
      sessions: [session],
      decisions: new Map([approved(pending)]),
    })
    const clockIn = result.items.find(
      (item) => item.itemKind === 'hourly_earning' && item.date === DAY,
    )
    // Approved: 8 hours in all, 54 minutes of them paid as travel, none twice.
    expect(clockIn?.calculatedSeconds).toBe(8 * 3600 - 54 * 60)
    expect(result.breakdown.totalWorkedSeconds).toBe(8 * 3600)
  })

  it('suggests only the part outside the shift for a fixed salary', () => {
    const items = travelItems(
      evaluate([leg('noon', '12:00', '13:00'), leg('late', '17:30', '18:40')], {
        term: fixed,
      }).items,
    )
    // The noon drive is fully inside 10:00-18:00: the fixed salary already pays it.
    expect(items).toHaveLength(1)
    // 17:30-18:24 is planned; 30 minutes of it are inside the shift.
    expect(items[0].calculatedSeconds).toBe(24 * 60)
    expect(items[0].formula.travel?.scheduledSeconds).toBe(30 * 60)
  })

  it('pays a late-night drive at the flat base rate, without the night premium', () => {
    const [item] = travelItems(
      evaluate([
        leg('night', '23:30', '00:20', {
          arrivedAt: at('00:20', '2026-11-05'),
        }),
      ]).items,
    )
    expect(item.calculatedSeconds).toBe(50 * 60)
    expect(item.calculatedAmountMinor).toBe(1667)
    expect(item.formula.segments).toEqual([
      expect.objectContaining({ band: 'gps_travel', multiplierPercent: 100 }),
    ])
  })

  it('reopens an approval after a crew correction changes the crew row', () => {
    const travel = leg('out', '18:05', '19:00')
    const [pending] = travelItems(evaluate([travel]).items)
    const decisions = new Map([approved(pending)])
    expect(
      travelItems(evaluate([travel], { decisions }).items)[0].reviewStatus,
    ).toBe('approved')

    const corrected = {
      ...travel,
      crewVisits: [{ visitId: 'visit-out', revision: 1 }],
    }
    const result = evaluate([corrected], { decisions })
    const [stale] = travelItems(result.items)
    expect(stale.reviewStatus).toBe('needs_review')
    expect(stale.flags).toContain('stale_override')
    expect(result.breakdown.gpsSeconds).toBe(0)
  })

  it('uses HR distance from the office and pays nothing for a leg it cannot plan', () => {
    const [override, unknown] = travelItems(
      evaluate([
        leg('mountain', '18:00', '21:00', {
          overrideMeters: 150000,
          route: null,
        }),
        leg('nowhere', '22:00', '23:00', {
          straightLineMeters: null,
          route: null,
        }),
      ]).items,
    )
    // 150 km at the 100 km/h highway speed without a route: 90 minutes.
    expect(override.calculatedSeconds).toBe(90 * 60)
    expect(override.formula.travel?.distanceSource).toBe('hr_override')
    expect(unknown).toMatchObject({
      calculatedSeconds: 0,
      calculatedAmountMinor: 0,
      flags: ['gps_travel_no_distance'],
    })
  })

  it('pays a second vehicle over the same time only once', () => {
    const items = travelItems(
      evaluate([
        leg('first', '18:00', '18:54'),
        leg('second', '18:30', '19:30', {
          crewVisits: [{ visitId: 'other', revision: 0 }],
        }),
      ]).items,
    )
    expect(items.map((item) => item.calculatedSeconds)).toEqual([
      54 * 60,
      30 * 60,
    ])
  })

  it('gives a fixed salary a suggestion at the hourly equivalent that counts in no total', () => {
    const without = evaluate([], { term: fixed })
    const result = evaluate([leg('out', '18:05', '19:00')], { term: fixed })
    const [item] = travelItems(result.items)
    // 1680 GEL over 21 scheduled 8-hour days is 10 GEL per hour.
    expect(item).toMatchObject({
      itemKind: 'fixed_gps_travel',
      reviewStatus: 'needs_review',
      calculatedSeconds: 54 * 60,
      calculatedAmountMinor: 900,
      effectiveAmountMinor: 0,
    })
    expect(result.breakdown.gpsSeconds).toBe(0)
    expect(result.breakdown.gpsWaitingCount).toBe(1)
    // It never holds up the salary stage and never changes the total.
    expect(result.salaryNeedsReviewCount).toBe(without.salaryNeedsReviewCount)
    expect(result.breakdown.totalEarnedMinor).toBe(
      without.breakdown.totalEarnedMinor,
    )
  })

  it('creates nothing while travel pay is turned off for the month', () => {
    expect(
      travelItems(
        evaluate([leg('out', '18:05', '19:00')], {
          rates: {
            ...DEFAULT_PAYROLL_RATE_RULES,
            gpsTravel: {
              ...DEFAULT_PAYROLL_RATE_RULES.gpsTravel,
              enabled: false,
            },
          },
        }).items,
      ),
    ).toEqual([])
  })
})
