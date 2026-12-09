import { expect, it } from 'vitest'
import { monthlyBounds, monthlyTotals } from './monthly.rules'
import {
  monthlyAdjustmentsFormSchema,
  monthlyAdjustmentsSaveSchema,
  monthlySearchSchema,
} from './monthly.schemas'

it('totals additions and fines separately and knows month bounds', () => {
  expect(
    monthlyTotals(100000, [
      { kind: 'bonus', amountMinor: 10001, reason: 'საფუძველი' },
      { kind: 'premium', amountMinor: 20002, reason: 'საფუძველი' },
      { kind: 'fine', amountMinor: 3003, reason: 'საფუძველი' },
    ]),
  ).toEqual({
    bonusMinor: 10001,
    premiumMinor: 20002,
    compensationMinor: 0,
    fineMinor: 3003,
    totalMinor: 127000,
  })
  expect(monthlyBounds('2028-02')).toEqual({
    start: '2028-02-01',
    end: '2028-02-29',
  })
})

it('validates bounded URL state and exact amounts, with an optional fine note', () => {
  expect(monthlySearchSchema.safeParse({ month: '2026-13' }).success).toBe(
    false,
  )
  expect(monthlySearchSchema.safeParse({ page: -1 }).success).toBe(false)
  const line = { kind: 'bonus', date: '2026-11-20', amount: '10', reason: '' }
  expect(
    monthlyAdjustmentsFormSchema.safeParse({ adjustments: [line] }).success,
  ).toBe(true)
  expect(
    monthlyAdjustmentsFormSchema.safeParse({
      adjustments: [{ ...line, amount: '1.333' }],
    }).success,
  ).toBe(false)
  expect(
    monthlyAdjustmentsFormSchema.safeParse({
      adjustments: [{ ...line, date: '' }],
    }).success,
  ).toBe(false)
  expect(
    monthlyAdjustmentsFormSchema.safeParse({
      adjustments: [{ ...line, kind: 'fine' }],
    }).success,
  ).toBe(true)
  expect(monthlyAdjustmentsSaveSchema.safeParse({}).success).toBe(false)
})

it('accepts stored lines dated inside the earning month only', () => {
  const request = {
    month: '2026-11',
    userId: 'user-1',
    expectedVersion: 0,
    requestId: '0198f3c2-6a8a-7b1c-9d2e-3f4a5b6c7d8e',
  }
  const line = { kind: 'bonus', amountMinor: 1000, reason: '' } as const
  expect(
    monthlyAdjustmentsSaveSchema.safeParse({
      ...request,
      adjustments: [{ ...line, date: '2026-11-30' }],
    }).success,
  ).toBe(true)
  // Undated legacy lines still parse; the service decides whether they may be kept.
  expect(
    monthlyAdjustmentsSaveSchema.safeParse({ ...request, adjustments: [line] })
      .success,
  ).toBe(true)
  expect(
    monthlyAdjustmentsSaveSchema.safeParse({
      ...request,
      adjustments: [{ ...line, date: '2026-12-01' }],
    }).success,
  ).toBe(false)
})
