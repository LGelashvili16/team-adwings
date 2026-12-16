import { describe, expect, it } from 'vitest'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import { buildDailyBreakdownRows } from './attendance-payroll-day-breakdown'
import type { AttendancePayrollDailySummary } from '../attendance-payroll.types'

const day = (
  overrides: Partial<AttendancePayrollDailySummary>,
): AttendancePayrollDailySummary => ({
  date: '2026-12-13',
  salaryKind: 'hourly',
  scheduleKind: 'scheduled',
  employed: true,
  scheduledSeconds: 8 * 3600,
  fulfilledShift: false,
  standardSeconds: 0,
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
  totalWorkedSeconds: 0,
  earnedMinor: 0,
  hourlyEarnedMinor: 0,
  needsReviewCount: 0,
  itemCount: 0,
  hasMissingAttendance: false,
  hasGps: true,
  ...overrides,
})

describe('day breakdown with GPS travel', () => {
  it('shows approved travel as its own row at the base rate, apart from zone time', () => {
    const rows = buildDailyBreakdownRows(
      day({
        gpsSeconds: 7200 + 1351,
        gpsAmountMinor: 4000 + 751,
        gpsTravelSeconds: 1351,
        gpsTravelAmountMinor: 751,
      }),
      'hourly',
      DEFAULT_PAYROLL_RATE_RULES,
    )
    expect(
      rows
        .filter((row) => row.key.startsWith('gps'))
        .map(({ key, title, seconds, amountMinor, rateLabel }) => ({
          key,
          title,
          seconds,
          amountMinor,
          rateLabel,
        })),
    ).toEqual([
      {
        key: 'gps',
        title: 'GPS ობიექტი',
        seconds: 7200,
        amountMinor: 4000,
        rateLabel: 'GPS წესებით',
      },
      {
        key: 'gps-travel',
        title: 'GPS გზა',
        seconds: 1351,
        amountMinor: 751,
        rateLabel: '1.0x',
      },
    ])
  })

  it('shows no travel row on a day without approved travel', () => {
    const rows = buildDailyBreakdownRows(
      day({ gpsSeconds: 3600, gpsAmountMinor: 2000 }),
      'hourly',
      DEFAULT_PAYROLL_RATE_RULES,
    )
    expect(rows.map((row) => row.key)).not.toContain('gps-travel')
  })
})
