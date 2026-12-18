import { describe, expect, it } from 'vitest'
import { sliceAttendancePayrollSummary } from '../attendance-payroll.calendar'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import { evaluateAttendancePayrollMonth } from './evaluate-month.rules'
import { localDateTimeToUtcMs } from './local-time.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from '../salary.types'
import type {
  AttendanceSessionInput,
  BusinessTripPayrollInput,
  GpsTravelLegPayrollInput,
} from './evaluation.types'

const TZ = 'Asia/Tbilisi'

/** January 2027 with 10:00-18:00 on weekdays: 21 working days of 8 hours (168 hours). */
function schedule(): EmployeeScheduleDay[] {
  return Array.from({ length: 31 }, (_, index) => {
    const date = `2027-01-${String(index + 1).padStart(2, '0')}`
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

const hourly: SalaryTerm = {
  version: 1,
  effectiveFrom: '2026-01-01',
  kind: 'hourly',
  amountBasis: 'net',
  amountMinor: 1200,
  currency: 'GEL',
}
const fixed: SalaryTerm = { ...hourly, kind: 'monthly', amountMinor: 210000 }

/** The plan's worked example: Tbilisi -> Batumi, Friday 8 to Sunday 10 January, 4 h 42 min each way. */
const batumi: BusinessTripPayrollInput = {
  tripId: 'trip-1',
  title: 'ბათუმის ობიექტი',
  startDate: '2027-01-08',
  endDate: '2027-01-10',
  dailyAllowanceMinor: 3000,
  drives: [
    {
      date: '2027-01-08',
      fromLabel: null,
      toLabel: 'ბათუმი',
      meters: 348000,
      seconds: 16920,
      source: 'osrm',
    },
    {
      date: '2027-01-10',
      fromLabel: 'ბათუმი',
      toLabel: null,
      meters: 348000,
      seconds: 16920,
      source: 'osrm',
    },
  ],
}

function evaluate(options: {
  term: SalaryTerm
  /** Agreements in force during the month; defaults to `term` alone. */
  terms?: SalaryTerm[]
  employmentPeriods?: Array<{ startDate: string; endDate: string | null }>
  trips?: BusinessTripPayrollInput[]
  sessions?: AttendanceSessionInput[]
  gpsTravelLegs?: GpsTravelLegPayrollInput[]
  today?: string
}) {
  return evaluateAttendancePayrollMonth({
    month: '2027-01',
    today: options.today ?? '2027-01-20',
    timezone: TZ,
    employmentPeriods: options.employmentPeriods ?? [
      { startDate: '2026-01-01', endDate: null },
    ],
    employmentConfirmed: true,
    salaryTerms: options.terms ?? [options.term],
    scheduleDays: schedule(),
    approvedLeaves: [],
    restDayPolicyTimeline: [],
    sessions: options.sessions ?? [],
    gpsTravelLegs: options.gpsTravelLegs ?? [],
    businessTrips: options.trips ?? [batumi],
    decisionsByKey: new Map(),
    rates: DEFAULT_PAYROLL_RATE_RULES,
  })
}

function amountsByKind(result: ReturnType<typeof evaluate>, kind: string) {
  return result.items
    .filter((item) => item.itemKind === kind)
    .map((item) => [item.date, item.effectiveAmountMinor])
}

describe('business trip pay (worked example)', () => {
  it('pays an hourly person 8 hours a day, rest days at 130%, plus daily money and travel', () => {
    const result = evaluate({ term: hourly })
    expect(amountsByKind(result, 'business_trip_day')).toEqual([
      ['2027-01-08', 9600],
      ['2027-01-09', 12480],
      ['2027-01-10', 12480],
    ])
    // 30 GEL a day plus 4.7 hours at 12 GEL on the drive days.
    expect(amountsByKind(result, 'business_trip_pay')).toEqual([
      ['2027-01-08', 8640],
      ['2027-01-09', 3000],
      ['2027-01-10', 8640],
    ])
    expect(result.breakdown.businessTripDayAmountMinor).toBe(34560)
    expect(result.breakdown.businessTripPayMinor).toBe(20280)
    expect(result.breakdown.totalEarnedMinor).toBe(34560)
    expect(result.breakdown.totalWorkedSeconds).toBe(3 * 8 * 3600)
    expect(result.items.every((item) => item.reviewStatus === 'ready')).toBe(
      true,
    )
  })

  it('adds a fixed salary only its rest days at 130%, the daily money and travel at the hourly equivalent', () => {
    const result = evaluate({ term: fixed })
    expect(amountsByKind(result, 'business_trip_day')).toEqual([])
    expect(amountsByKind(result, 'business_trip_pay')).toEqual([
      ['2027-01-08', 8875],
      ['2027-01-09', 16000],
      ['2027-01-10', 21875],
    ])
    expect(result.breakdown.businessTripPayMinor).toBe(46750)
    expect(result.breakdown.businessTripRestDayAmountMinor).toBe(26000)
    expect(result.breakdown.businessTripTravelAmountMinor).toBe(11750)
    // The salary itself is unchanged.
    expect(result.breakdown.totalEarnedMinor).toBe(210000)
  })
})

describe('trip days replace other pay', () => {
  const at = (date: string, clock: string) => {
    const [h, m] = clock.split(':').map(Number)
    return new Date(localDateTimeToUtcMs(date, h, m, 0, TZ))
  }
  const session = (date: string): AttendanceSessionInput => ({
    id: `session-${date}`,
    workDate: date,
    timezone: TZ,
    startedAt: at(date, '10:00'),
    endedAt: at(date, '18:00'),
    autoClosedAt: null,
    reviewState: 'pending',
  })

  it('does not pay clock-in time on a trip day, but still pays it on other days', () => {
    const result = evaluate({
      term: hourly,
      sessions: [session('2027-01-08'), session('2027-01-11')],
    })
    const hourlyDates = result.items
      .filter((item) => item.itemKind === 'hourly_earning')
      .map((item) => item.date)
    expect(hourlyDates).toEqual(['2027-01-11'])
  })

  it('leaves GPS travel on a trip day unpaid', () => {
    const leg: GpsTravelLegPayrollInput = {
      legId: 'leg-1',
      workDate: '2027-01-08',
      timezone: TZ,
      originKind: 'office_exit',
      destinationKind: 'visit_entry',
      fromJobTitle: null,
      toJobTitle: 'ობიექტი',
      departedAt: at('2027-01-08', '09:00'),
      arrivedAt: at('2027-01-08', '10:00'),
      straightLineMeters: 50000,
      from: null,
      to: null,
      route: { meters: 65000, seconds: 3600, provider: 'osrm' },
      officeDistanceJobId: 'job-1',
      overrideMeters: null,
      crewVisits: [{ visitId: 'visit-1', revision: 0 }],
    }
    const result = evaluate({ term: hourly, gpsTravelLegs: [leg] })
    expect(result.items.some((item) => item.itemKind === 'gps_travel')).toBe(
      false,
    )
  })

  it('raises no missing-day check on a fixed salary trip day', () => {
    const result = evaluate({ term: fixed })
    const missing = result.items
      .filter((item) => item.itemKind === 'missing_scheduled_day')
      .map((item) => item.date)
    expect(missing).not.toContain('2027-01-08')
    expect(missing).toContain('2027-01-07')
  })

  it('pays a one-day trip its day, daily money and both drives', () => {
    // Out to Gori and back on Friday 8 January: both drives fall on the one trip day.
    const gori: BusinessTripPayrollInput = {
      ...batumi,
      startDate: '2027-01-08',
      endDate: '2027-01-08',
      drives: [
        { ...batumi.drives[0], date: '2027-01-08', seconds: 3480 },
        { ...batumi.drives[1], date: '2027-01-08', seconds: 3480 },
      ],
    }
    const result = evaluate({ term: hourly, trips: [gori] })
    // 8 hours at 12 GEL.
    expect(amountsByKind(result, 'business_trip_day')).toEqual([
      ['2027-01-08', 9600],
    ])
    // 30 GEL plus 1 h 56 min of driving at 12 GEL (23.20).
    expect(amountsByKind(result, 'business_trip_pay')).toEqual([
      ['2027-01-08', 3000 + 2320],
    ])

    // A fixed salary already pays the working day; it gets the daily money and the drives at
    // its hourly equivalent (2,100 / 168 hours = 12.50 GEL), each drive rounded on its own.
    const fixedDay = evaluate({ term: fixed, trips: [gori] })
    expect(amountsByKind(fixedDay, 'business_trip_day')).toEqual([])
    expect(amountsByKind(fixedDay, 'business_trip_pay')).toEqual([
      ['2027-01-08', 3000 + 2 * 1208],
    ])
  })

  it('pays only the trip days within the employment, and the drives on them', () => {
    // Employed from Saturday 9 January: Friday's day, daily money and drive out are not paid.
    const result = evaluate({
      term: hourly,
      employmentPeriods: [{ startDate: '2027-01-09', endDate: null }],
    })
    expect(amountsByKind(result, 'business_trip_day')).toEqual([
      ['2027-01-09', 12480],
      ['2027-01-10', 12480],
    ])
    expect(amountsByKind(result, 'business_trip_pay')).toEqual([
      ['2027-01-09', 3000],
      ['2027-01-10', 8640],
    ])

    // Employed until Saturday 9 January: Sunday and the drive back are not paid.
    const leaver = evaluate({
      term: hourly,
      employmentPeriods: [{ startDate: '2026-01-01', endDate: '2027-01-09' }],
    })
    expect(amountsByKind(leaver, 'business_trip_day')).toEqual([
      ['2027-01-08', 9600],
      ['2027-01-09', 12480],
    ])
    expect(amountsByKind(leaver, 'business_trip_pay')).toEqual([
      ['2027-01-08', 8640],
      ['2027-01-09', 3000],
    ])
  })

  it('prices each trip day with the salary agreement in force on that day', () => {
    // The hourly rate rises from 12 to 15 GEL on Sunday 10 January, the last trip day.
    const raise: SalaryTerm = {
      ...hourly,
      version: 2,
      effectiveFrom: '2027-01-10',
      amountMinor: 1500,
    }
    const result = evaluate({ term: hourly, terms: [hourly, raise] })
    expect(amountsByKind(result, 'business_trip_day')).toEqual([
      ['2027-01-08', 9600],
      ['2027-01-09', 12480],
      // 8 hours at 15 GEL and 130% on the rest day.
      ['2027-01-10', 15600],
    ])
    expect(amountsByKind(result, 'business_trip_pay')).toEqual([
      ['2027-01-08', 8640],
      ['2027-01-09', 3000],
      // 30 GEL and the 4.7 hour drive back at the new 15 GEL rate.
      ['2027-01-10', 3000 + 7050],
    ])

    // A move from hourly to a fixed salary mid-trip: the fixed days earn no trip day pay, only the
    // rest-day extra (2,100 / 21 working days x 130%) besides daily money and travel.
    const toFixed: SalaryTerm = {
      ...fixed,
      version: 2,
      effectiveFrom: '2027-01-09',
    }
    const changed = evaluate({ term: hourly, terms: [hourly, toFixed] })
    expect(amountsByKind(changed, 'business_trip_day')).toEqual([
      ['2027-01-08', 9600],
    ])
    const restDays = changed.items.filter(
      (item) =>
        item.itemKind === 'business_trip_pay' &&
        item.formula.businessTrip?.restDayPayMinor === 13000,
    )
    expect(restDays.map((item) => item.date)).toEqual([
      '2027-01-09',
      '2027-01-10',
    ])
  })

  it('pays nothing outside the month', () => {
    const result = evaluate({
      term: hourly,
      trips: [
        {
          ...batumi,
          startDate: '2026-12-30',
          endDate: '2027-01-01',
          drives: [],
        },
      ],
    })
    expect(
      amountsByKind(result, 'business_trip_pay').map(([date]) => date),
    ).toEqual(['2027-01-01'])
  })
})

describe('half-month slices', () => {
  it('puts trip money in the half its days fall in', () => {
    const result = evaluate({ term: hourly })
    const source = {
      month: '2027-01',
      salaryKind: 'hourly' as const,
      hasMixedSalaryKinds: false,
      fixedProrationComplete: true,
      proratedFixedMinor: 0,
      firstHalfProratedFixedMinor: 0,
      breakdown: result.breakdown,
      dailySummaries: result.dailySummaries,
      items: result.items,
    }
    const first = sliceAttendancePayrollSummary(source, 'first')
    const second = sliceAttendancePayrollSummary(source, 'second')
    expect(first.breakdown.businessTripPayMinor).toBe(20280)
    expect(first.breakdown.totalEarnedMinor).toBe(34560)
    expect(first.hourlyPayableSeconds).toBe(3 * 8 * 3600)
    expect(second.breakdown.businessTripPayMinor).toBe(0)
  })
})
