import { describe, expect, it } from 'vitest'
import type { MonthlyEntry } from '#/features/payroll/monthly.types'
import {
  buildAdjustmentsFormSchema,
  buildAdjustmentsRequest,
  defaultAdjustmentDate,
  newAdjustmentLine,
  requiresAdjustmentLine,
  resolveAdjustmentsDefaults,
  summarizeAdjustmentDrafts,
} from './adjustments-form.rules'

function entry(adjustments: MonthlyEntry['adjustments']): MonthlyEntry {
  return {
    userId: 'user-1',
    employeeName: 'ანა',
    version: 3,
    status: 'draft',
    salary: null,
    workedSeconds: 0,
    baseMinor: 0,
    baseReason: '',
    manualBase: false,
    adjustments,
    bonusMinor: 0,
    premiumMinor: 0,
    compensationMinor: 0,
    fineMinor: 0,
    totalMinor: 0,
    reason: '',
    actorName: 'მენეჯერი',
    recordedAt: '2026-11-20T10:00:00.000Z',
  }
}

describe('defaultAdjustmentDate', () => {
  it('uses today inside the current month and the first day otherwise', () => {
    expect(defaultAdjustmentDate('2026-11', '2026-11-18')).toBe('2026-11-18')
    expect(defaultAdjustmentDate('2026-10', '2026-11-18')).toBe('2026-10-01')
  })
})

describe('resolveAdjustmentsDefaults', () => {
  it('starts a new record without lines', () => {
    expect(resolveAdjustmentsDefaults({ current: null }).adjustments).toEqual(
      [],
    )
  })

  it('opens undated legacy lines with an empty date instead of guessing a half', () => {
    const current = entry([
      { kind: 'fine', amountMinor: 1050, reason: 'დაგვიანება' },
      { kind: 'premium', date: '2026-11-20', amountMinor: 5000, reason: '' },
    ])
    expect(resolveAdjustmentsDefaults({ current }).adjustments).toEqual([
      { kind: 'fine', date: '', amount: '10.50', reason: 'დაგვიანება' },
      { kind: 'premium', date: '2026-11-20', amount: '50.00', reason: '' },
    ])
  })

  it('does not offer the lines of a voided record again', () => {
    const current = {
      ...entry([{ kind: 'bonus', amountMinor: 100, reason: '' }]),
      status: 'voided' as const,
    }
    expect(resolveAdjustmentsDefaults({ current }).adjustments).toHaveLength(0)
  })
})

describe('newAdjustmentLine', () => {
  it('dates a new line today inside the month', () => {
    expect(newAdjustmentLine('fine', '2026-11', '2026-11-18')).toEqual({
      kind: 'fine',
      date: '2026-11-18',
      amount: '',
      reason: '',
    })
  })
})

describe('summarizeAdjustmentDrafts', () => {
  it('totals each kind and subtracts fines, counting unfinished amounts as zero', () => {
    const summary = summarizeAdjustmentDrafts([
      { kind: 'bonus', amount: '100' },
      { kind: 'bonus', amount: '50,5' },
      { kind: 'fine', amount: '30.00' },
      { kind: 'premium', amount: '12.' },
    ])
    expect(summary.byKind.bonus).toEqual({ count: 2, amountMinor: 15050 })
    expect(summary.byKind.fine).toEqual({ count: 1, amountMinor: 3000 })
    expect(summary.byKind.premium).toEqual({ count: 1, amountMinor: 0 })
    expect(summary.netMinor).toBe(12050)
  })
})

describe('buildAdjustmentsFormSchema', () => {
  it('rejects a date outside the selected month', () => {
    const schema = buildAdjustmentsFormSchema('2026-11')
    const line = { kind: 'bonus', amount: '10', reason: '' } as const
    expect(
      schema.safeParse({ adjustments: [{ ...line, date: '2026-11-30' }] })
        .success,
    ).toBe(true)
    const outside = schema.safeParse({
      adjustments: [{ ...line, date: '2026-12-01' }],
    })
    expect(outside.success).toBe(false)
    expect(outside.error?.issues[0]?.path).toEqual(['adjustments', 0, 'date'])
  })

  it('asks for a line only when the month has no draft yet', () => {
    expect(
      buildAdjustmentsFormSchema('2026-11', true).safeParse({ adjustments: [] })
        .success,
    ).toBe(false)
    expect(
      buildAdjustmentsFormSchema('2026-11').safeParse({ adjustments: [] })
        .success,
    ).toBe(true)
    expect(requiresAdjustmentLine(null)).toBe(true)
    expect(requiresAdjustmentLine(entry([]))).toBe(false)
  })
})

describe('buildAdjustmentsRequest', () => {
  it('converts amounts to tetri, keeps dates and checks the opened version', () => {
    const request = buildAdjustmentsRequest({
      values: {
        adjustments: [
          { kind: 'bonus', date: '2026-11-05', amount: '12,5', reason: '' },
        ],
      },
      month: '2026-11',
      userId: 'user-1',
      current: entry([]),
      requestId: 'request-1',
    })
    expect(request).toEqual({
      month: '2026-11',
      userId: 'user-1',
      expectedVersion: 3,
      requestId: 'request-1',
      adjustments: [
        { kind: 'bonus', date: '2026-11-05', amountMinor: 1250, reason: '' },
      ],
    })
  })
})
