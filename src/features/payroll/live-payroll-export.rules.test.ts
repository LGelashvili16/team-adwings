import { describe, expect, it } from 'vitest'
import {
  isLivePayrollExportPreliminary,
  livePayrollExportFilename,
  livePayrollExportLines,
  livePayrollExportTotals,
} from './live-payroll-export.rules'
import type { LivePayrollRow } from './live-payroll.types'

const breakdown = {
  standardSeconds: 0,
  standardAmountMinor: 0,
  fulfilledShiftDays: 0,
  scheduledShiftDays: 0,
  scheduledShiftSeconds: 0,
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
  totalEarnedMinor: 0,
  fixedBaseNeedsConfirmation: false,
}

const row = (overrides: Partial<LivePayrollRow> = {}): LivePayrollRow => ({
  userId: 'u1',
  employeeName: 'ლადო  გელაშვილი',
  salaryKind: 'monthly',
  hasMixedSalaryKinds: false,
  proratedFixedMinor: 150000,
  autoRestDayBonusEnabled: false,
  restDayClockInAllowed: true,
  autoBonusMinor: 0,
  hourlyCalculatedMinor: 0,
  hourlyPayableSeconds: 0,
  breakdown: { ...breakdown, totalWorkedSeconds: 80 * 3600 },
  needsReviewCount: 0,
  totalItems: 0,
  employment: 'confirmed',
  salaryMinor: 150000,
  attendanceBonusMinor: 0,
  adjustments: {
    bonusMinor: 10000,
    premiumMinor: 12000,
    fineMinor: 3000,
    undatedCount: 0,
  },
  totalMinor: 169000,
  needsAttention: false,
  ...overrides,
})

describe('livePayrollExportLines', () => {
  it('prints the amounts of the table, joining the rest-day bonus to manual bonuses', () => {
    const [line] = livePayrollExportLines(
      [row({ attendanceBonusMinor: 5000 })],
      false,
    )
    expect(line).toEqual({
      employeeName: 'ლადო გელაშვილი',
      salaryKind: 'ყოველთვიური',
      workedSeconds: 80 * 3600,
      salaryMinor: 150000,
      bonusMinor: 15000,
      premiumMinor: 12000,
      fineMinor: 3000,
      totalMinor: 169000,
      status: 'მზადაა',
    })
  })

  it('lists every status badge and marks a missing salary instead of a zero', () => {
    const [line] = livePayrollExportLines(
      [
        row({
          salaryKind: null,
          salaryMinor: null,
          totalMinor: null,
          needsReviewCount: 2,
          adjustments: {
            bonusMinor: 0,
            premiumMinor: 0,
            fineMinor: 0,
            undatedCount: 1,
          },
        }),
      ],
      true,
    )
    expect(line.salaryKind).toBe('-')
    expect(line.salaryMinor).toBeNull()
    expect(line.status).toBe(
      'გადასამოწმებელია (2), ხელფასი არ არის განსაზღვრული, თარიღის გარეშე ჩანაწერი (1)',
    )
  })
})

describe('livePayrollExportTotals', () => {
  it('sums known amounts and counts the rows left out of the total', () => {
    const lines = livePayrollExportLines(
      [row(), row({ salaryMinor: null, totalMinor: null })],
      false,
    )
    expect(livePayrollExportTotals(lines)).toEqual({
      workedSeconds: 160 * 3600,
      salaryMinor: 150000,
      bonusMinor: 20000,
      premiumMinor: 24000,
      fineMinor: 6000,
      totalMinor: 169000,
      missingTotalCount: 1,
    })
  })
})

describe('isLivePayrollExportPreliminary', () => {
  it('is final only for an ended month with nothing waiting', () => {
    expect(isLivePayrollExportPreliminary([row()], true)).toBe(true)
    expect(
      isLivePayrollExportPreliminary([row({ needsAttention: true })], false),
    ).toBe(true)
    expect(isLivePayrollExportPreliminary([row()], false)).toBe(false)
  })
})

it('names files by month, period and format', () => {
  expect(livePayrollExportFilename('2026-12', 'second', 'pdf')).toBe(
    'salaries-2026-12-second.pdf',
  )
})
