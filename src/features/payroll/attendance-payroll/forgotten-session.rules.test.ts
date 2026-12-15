import { describe, expect, it } from 'vitest'
import { evaluateAttendancePayrollMonth } from './evaluate-month.rules'
import { localDateTimeToUtcMs } from './local-time.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from '../salary.types'
import type {
  AttendanceSessionInput,
  EvaluateMonthInput,
} from './evaluation.types'

const TZ = 'Asia/Tbilisi'

function at(date: string, clock: string) {
  const [h, m] = clock.split(':').map(Number)
  return new Date(localDateTimeToUtcMs(date, h, m, 0, TZ))
}

/** November 2026, 10:00-19:00 on weekdays. */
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
      hours: off ? null : { start: '10:00', end: '19:00' },
    }
  })
}

const hourly: SalaryTerm = {
  version: 1,
  effectiveFrom: '2026-01-01',
  kind: 'hourly',
  amountBasis: 'net',
  amountMinor: 2000,
  currency: 'GEL',
}
const fixed: SalaryTerm = { ...hourly, kind: 'monthly', amountMinor: 210000 }

const shift: AttendanceSessionInput = {
  id: 'shift',
  workDate: '2026-11-04',
  timezone: TZ,
  startedAt: at('2026-11-04', '10:00'),
  endedAt: at('2026-11-04', '19:00'),
  autoClosedAt: null,
  reviewState: 'approved',
}

/** Started again at 20:00, forgot to clock out, closed by the server at 10:00 and blocked. */
function forgotten(
  awaitingClockUnblock: boolean,
  end = at('2026-11-05', '10:00'),
): AttendanceSessionInput {
  return {
    id: 'forgotten',
    workDate: '2026-11-04',
    timezone: TZ,
    startedAt: at('2026-11-04', '20:00'),
    endedAt: end,
    autoClosedAt: at('2026-11-05', '10:00'),
    reviewState: 'pending',
    awaitingClockUnblock,
  }
}

function evaluate(term: SalaryTerm, sessions: AttendanceSessionInput[]) {
  const input: EvaluateMonthInput = {
    month: '2026-11',
    today: '2026-11-06',
    timezone: TZ,
    employmentPeriods: [{ startDate: '2026-01-01', endDate: null }],
    employmentConfirmed: true,
    salaryTerms: [term],
    scheduleDays: schedule(),
    approvedLeaves: [],
    restDayPolicyTimeline: [],
    sessions,
    decisionsByKey: new Map(),
  }
  return evaluateAttendancePayrollMonth(input)
}

describe('forgotten after-hours session (task D)', () => {
  it('pays an hourly employee only the scheduled shift while the block is active', () => {
    const result = evaluate(hourly, [shift, forgotten(true)])
    const day = result.items.find(
      (item) => item.itemKey === 'hourly_earning:2026-11-04',
    )
    expect(result.hourlyPayableSeconds).toBe(9 * 3600)
    expect(result.hourlyCalculatedMinor).toBe(9 * 2000)
    expect(day?.flags).toContain('forgotten_session_uncounted')
    expect(day?.flags).toContain('incomplete_attendance')
    expect(day?.reviewStatus).toBe('needs_review')
  })

  it('pays the corrected hours once HR unblocks with the real end', () => {
    const result = evaluate(hourly, [
      shift,
      forgotten(false, at('2026-11-04', '23:00')),
    ])
    const day = result.items.find(
      (item) => item.itemKey === 'hourly_earning:2026-11-04',
    )
    expect(result.hourlyPayableSeconds).toBe(12 * 3600)
    expect(day?.flags).not.toContain('forgotten_session_uncounted')
  })

  it('counts the whole recorded night when HR keeps the automatic end', () => {
    const result = evaluate(hourly, [shift, forgotten(false)])
    expect(result.hourlyPayableSeconds).toBe(23 * 3600)
  })

  it('proposes no fixed-salary overtime from the forgotten session and flags the day', () => {
    const blocked = evaluate(fixed, [shift, forgotten(true)])
    expect(
      blocked.items.some((item) => item.itemKind === 'fixed_overtime'),
    ).toBe(false)
    const day = blocked.items.find(
      (item) => item.itemKey === 'missing_scheduled_day:2026-11-04',
    )
    expect(day?.flags).toEqual([
      'incomplete_attendance',
      'forgotten_session_uncounted',
    ])

    const unblocked = evaluate(fixed, [
      shift,
      forgotten(false, at('2026-11-04', '23:00')),
    ])
    const overtime = unblocked.items.find(
      (item) => item.itemKind === 'fixed_overtime',
    )
    expect(overtime?.calculatedSeconds).toBe(3 * 3600)
  })
})
