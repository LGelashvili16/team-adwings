import { describe, expect, it } from 'vitest'
import { evaluateAttendancePayrollMonth } from './evaluate-month.rules'
import { localDateTimeToUtcMs } from './local-time.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type {
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
} from '../attendance-payroll.types'
import type { GpsJobVisitPayrollInput } from './evaluation.types'

const TZ = 'Asia/Tbilisi'
const DAY = '2026-11-17'

function at(clock: string, date = DAY) {
  const [hours, minutes] = clock.split(':').map(Number)
  return new Date(localDateTimeToUtcMs(date, hours, minutes, 0, TZ))
}

function schedule(): EmployeeScheduleDay[] {
  return Array.from({ length: 30 }, (_, index) => {
    const date = `2026-11-${String(index + 1).padStart(2, '0')}`
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7
    const off = weekday >= 6
    return {
      date,
      kind: off ? ('day_off' as const) : ('scheduled' as const),
      source: 'company' as const,
      employeeVersion: 1,
      companyEffectiveFrom: '2026-01-01',
      timezone: TZ,
      hours: off ? null : { start: '10:00', end: '19:00' },
    }
  })
}

function visit(
  visitId: string,
  entry: string,
  exit: string | null,
  status: GpsJobVisitPayrollInput['status'] = 'completed',
): GpsJobVisitPayrollInput {
  const confirmedEntryAt = at(entry)
  const confirmedExitAt = exit ? at(exit) : null
  return {
    visitId,
    jobId: `job-${visitId}`,
    jobTitle: `სამუშაო ${visitId}`,
    workDate: DAY,
    confirmedEntryAt,
    confirmedExitAt,
    onSiteSeconds: confirmedExitAt
      ? (confirmedExitAt.getTime() - confirmedEntryAt.getTime()) / 1000
      : 0,
    status,
  }
}

function evaluate(
  gpsVisits: GpsJobVisitPayrollInput[],
  decisions: Array<[string, AttendancePayrollDecisionRecord]> = [],
) {
  const result = evaluateAttendancePayrollMonth({
    month: '2026-11',
    today: '2026-11-25',
    timezone: TZ,
    employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
    employmentConfirmed: true,
    salaryTerms: [
      {
        version: 1,
        effectiveFrom: '2026-01-01',
        kind: 'hourly',
        amountBasis: 'net',
        amountMinor: 2000,
        currency: 'GEL',
      },
    ],
    scheduleDays: schedule(),
    approvedLeaves: [],
    restDayPolicyTimeline: [],
    sessions: [],
    gpsVisits,
    decisionsByKey: new Map(decisions),
  })
  const gps = (visitId: string) => {
    const item = result.items.find(
      (candidate) => candidate.itemKey === `gps_job_earning:${visitId}`,
    )
    if (!item) throw new Error(`Missing GPS item ${visitId}`)
    return item
  }
  return { result, gps }
}

function decide(
  item: AttendancePayrollItem,
  action: 'approved' | 'voided',
): [string, AttendancePayrollDecisionRecord] {
  return [
    item.itemKey,
    {
      version: 1,
      action,
      sourceHash: item.sourceHash,
      calculatedSeconds: item.calculatedSeconds,
      overrideSeconds: null,
      calculatedAmountMinor: item.calculatedAmountMinor,
      overrideAmountMinor: null,
      note: '',
      reason: action === 'voided' ? 'ზონა შეცდომით' : 'დადასტურებულია',
      actorName: 'HR',
      recordedAt: '2026-11-25T10:00:00Z',
    },
  ]
}

const fourZones = () => [
  visit('a', '10:00', '13:00'),
  visit('b', '10:05', '13:00'),
  visit('c', '10:10', '13:00'),
  visit('d', '10:15', '13:00'),
]

describe('overlapping GPS zones pay a person once', () => {
  it('pays four overlapping zones as one 3-hour stay with one allowance, on the first visit', () => {
    const { result, gps } = evaluate(fourZones())

    // 3h daytime at 20 GEL (60.00) + one 20-minute allowance (6.67).
    expect(gps('a').calculatedAmountMinor).toBe(6667)
    expect(gps('a').formula.allowanceMinutes).toBe(20)
    expect(gps('a').flags).toEqual([])
    for (const [visitId, sharedSeconds] of [
      ['b', 2 * 3600 + 55 * 60],
      ['c', 2 * 3600 + 50 * 60],
      ['d', 2 * 3600 + 45 * 60],
    ] as const) {
      expect(gps(visitId).calculatedAmountMinor).toBe(0)
      expect(gps(visitId).calculatedSeconds).toBe(0)
      expect(gps(visitId).formula.allowanceMinutes).toBe(0)
      expect(gps(visitId).flags).toEqual(['gps_overlapping_visit'])
      expect(gps(visitId).formula.sharedGpsSeconds).toBe(sharedSeconds)
      expect(gps(visitId).formula.sharedGpsVisits?.[0]?.visitId).toBe('a')
    }
    expect(result.breakdown.pendingGpsAmountMinor).toBe(6667)
    expect(result.breakdown.pendingGpsSeconds).toBe(3 * 3600 + 20 * 60)
  })

  it('pays a later visit only for the time it stays after the earlier zones', () => {
    const { gps } = evaluate([
      visit('a', '10:00', '13:00'),
      visit('b', '10:05', '13:30'),
    ])
    expect(gps('a').calculatedAmountMinor).toBe(6667)
    // Only 13:00-13:30 is new time: 30 minutes at 20 GEL.
    expect(gps('b').calculatedSeconds).toBe(1800)
    expect(gps('b').calculatedAmountMinor).toBe(1000)
    expect(gps('b').formula.allowanceMinutes).toBe(0)
    expect(gps('b').formula.sharedGpsSeconds).toBe(2 * 3600 + 55 * 60)
  })

  it('moves the shared time to the next visit when the paying visit is rejected', () => {
    const first = evaluate(fourZones())
    const { result, gps } = evaluate(fourZones(), [
      decide(first.gps('a'), 'voided'),
    ])
    expect(gps('a').reviewStatus).toBe('voided')
    expect(gps('a').effectiveAmountMinor).toBe(0)
    // b now pays 10:05-13:00 itself; c and d stay covered by b.
    expect(gps('b').calculatedSeconds).toBe(2 * 3600 + 55 * 60)
    expect(gps('b').calculatedAmountMinor).toBe(5833)
    expect(gps('b').flags).toEqual([])
    expect(gps('c').calculatedAmountMinor).toBe(0)
    expect(gps('c').formula.sharedGpsVisits?.map((v) => v.visitId)).toEqual([
      'b',
    ])
    expect(result.breakdown.pendingGpsAmountMinor).toBe(5833)
  })

  it('counts approved overlapping visits once toward salary', () => {
    const first = evaluate(fourZones())
    const { result } = evaluate(
      fourZones(),
      ['a', 'b', 'c', 'd'].map((visitId) =>
        decide(first.gps(visitId), 'approved'),
      ),
    )
    expect(result.breakdown.gpsSeconds).toBe(3 * 3600 + 20 * 60)
    expect(result.breakdown.gpsAmountMinor).toBe(6667)
  })

  it('keeps an open visit claiming its time and waits for the stay to close before the allowance', () => {
    const { gps } = evaluate([
      visit('a', '10:00', null, 'open'),
      visit('b', '10:30', '11:30'),
      visit('c', '10:45', '12:00'),
    ])
    expect(gps('b').calculatedAmountMinor).toBe(0)
    expect(gps('b').formula.allowanceMinutes).toBe(0)
    expect(gps('b').formula.sharedGpsSeconds).toBe(3600)
    expect(gps('c').calculatedAmountMinor).toBe(0)
    expect(gps('c').formula.allowanceMinutes).toBe(0)
  })

  it('starts a new stay after the crew leaves every zone, without a second allowance for the same job', () => {
    const { gps } = evaluate([
      visit('a', '10:00', '12:00'),
      { ...visit('a2', '14:00', '15:00'), jobId: 'job-a' },
      visit('b', '14:10', '15:00'),
    ])
    expect(gps('a').formula.allowanceMinutes).toBe(20)
    // The afternoon stay starts with job a again, which already had its allowance today,
    // so the stay's allowance goes to its next completed visit.
    expect(gps('a2').formula.allowanceMinutes).toBe(0)
    expect(gps('a2').calculatedSeconds).toBe(3600)
    expect(gps('b').formula.allowanceMinutes).toBe(20)
    expect(gps('b').calculatedSeconds).toBe(20 * 60)
    expect(gps('b').flags).toEqual(['gps_overlapping_visit'])
  })
})
