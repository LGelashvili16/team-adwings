import { describe, expect, it } from 'vitest'
import type { MonthlyAdjustment } from '#/features/payroll/monthly.schemas'
import { adjustmentsInScope } from './review-sheet.adjustments'
import type { ReviewSheetDateScope } from './review-sheet.adjustments'

const lines: MonthlyAdjustment[] = [
  { kind: 'fine', amountMinor: 2000, reason: 'დაგვიანება', date: '2026-12-18' },
  { kind: 'bonus', amountMinor: 10000, reason: '', date: '2026-12-03' },
  { kind: 'premium', amountMinor: 5000, reason: '', date: '2026-12-09' },
  { kind: 'compensation', amountMinor: 30000, reason: '', date: '2026-12-04' },
  // Legacy line saved before lines had dates.
  { kind: 'bonus', amountMinor: 700, reason: 'ძველი' },
]

const monthScope: ReviewSheetDateScope = {
  month: '2026-12',
  period: 'all',
  weekDates: null,
  selectedDate: null,
}

describe('adjustmentsInScope', () => {
  it('sums the whole month in date order and leaves compensation out of the net effect', () => {
    const result = adjustmentsInScope(lines, monthScope)

    expect(result.lines.map((line) => line.date ?? 'undated')).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-09',
      '2026-12-18',
      'undated',
    ])
    expect(result.bonusMinor).toBe(10700)
    expect(result.premiumMinor).toBe(5000)
    expect(result.fineMinor).toBe(2000)
    expect(result.compensationMinor).toBe(30000)
    expect(result.netMinor).toBe(10700 + 5000 - 2000)
    expect(
      result.lines.find((line) => line.kind === 'compensation')?.countsInTotal,
    ).toBe(false)
  })

  it('places dated lines in their half and drops undated ones', () => {
    const second = adjustmentsInScope(lines, {
      ...monthScope,
      period: 'second',
    })

    expect(second.lines).toHaveLength(1)
    expect(second.netMinor).toBe(-2000)
  })

  it('narrows to the selected week and then to the selected day', () => {
    const weekDates = [
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]
    const week = adjustmentsInScope(lines, { ...monthScope, weekDates })
    expect(week.lines.map((line) => line.kind)).toEqual(['premium'])

    const day = adjustmentsInScope(lines, {
      ...monthScope,
      weekDates,
      selectedDate: '2026-12-10',
    })
    expect(day.lines).toEqual([])
    expect(day.netMinor).toBe(0)
  })
})
