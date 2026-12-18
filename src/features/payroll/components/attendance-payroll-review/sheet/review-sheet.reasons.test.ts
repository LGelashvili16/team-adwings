import { describe, expect, it } from 'vitest'
import { saveAttendancePayrollBulkDecisionSchema } from '#/features/payroll/attendance-payroll.schemas'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { bulkDecisionAction } from '#/features/payroll/attendance-payroll/decision-actions.rules'
import { groupWaitingItemsByReason } from './review-sheet.reasons'

function waiting(
  overrides: Partial<AttendancePayrollItem>,
): AttendancePayrollItem {
  return {
    itemKey: 'item',
    itemKind: 'hourly_earning',
    date: '2026-12-01',
    title: '',
    note: '',
    sourceHash: 'a'.repeat(64),
    calculatedSeconds: 3600,
    effectiveSeconds: 3600,
    calculatedAmountMinor: 1000,
    effectiveAmountMinor: 1000,
    flags: [],
    reviewStatus: 'needs_review',
    stage: 'salary',
    formula: {},
    decision: null,
    ...overrides,
  }
}

describe('bulkDecisionAction', () => {
  it('confirms money items as approved and money-free items as resolved', () => {
    expect(bulkDecisionAction(waiting({}), 'confirm')).toBe('approved')
    expect(
      bulkDecisionAction(
        waiting({ itemKind: 'missing_scheduled_day' }),
        'confirm',
      ),
    ).toBe('resolved')
    expect(bulkDecisionAction(waiting({}), 'decline')).toBe('voided')
  })

  it('leaves items that need their own decision out', () => {
    // A fixed-salary extra is paid only with an amount, through a conversion.
    expect(
      bulkDecisionAction(waiting({ itemKind: 'fixed_overtime' }), 'confirm'),
    ).toBeNull()
    expect(
      bulkDecisionAction(waiting({ itemKind: 'fixed_overtime' }), 'decline'),
    ).toBe('voided')
    // Money-free items can only be resolved, never voided.
    expect(
      bulkDecisionAction(
        waiting({ itemKind: 'missing_scheduled_day' }),
        'decline',
      ),
    ).toBeNull()
    expect(
      bulkDecisionAction(waiting({ reviewStatus: 'approved' }), 'confirm'),
    ).toBeNull()
  })
})

describe('groupWaitingItemsByReason', () => {
  it('groups waiting items by kind and exact reasons, largest group first', () => {
    const groups = groupWaitingItemsByReason(
      [
        waiting({
          itemKey: 'm1',
          itemKind: 'missing_scheduled_day',
          flags: ['missing_scheduled_attendance'],
          date: '2026-12-03',
        }),
        waiting({
          itemKey: 'm2',
          itemKind: 'missing_scheduled_day',
          flags: ['missing_scheduled_attendance'],
          date: '2026-12-02',
        }),
        waiting({
          itemKey: 'm3',
          itemKind: 'missing_scheduled_day',
          flags: ['missing_scheduled_attendance'],
          date: '2026-12-04',
        }),
        waiting({ itemKey: 'h1', flags: ['incomplete_attendance'] }),
        waiting({
          itemKey: 'h2',
          flags: ['incomplete_attendance'],
          date: '2026-12-05',
        }),
        // Different reasons, so a group of one: decided on its own card.
        waiting({
          itemKey: 'h3',
          flags: ['incomplete_attendance', 'excess_daytime_hours'],
        }),
        waiting({
          itemKey: 'done',
          flags: ['incomplete_attendance'],
          reviewStatus: 'approved',
        }),
      ],
      () => true,
    )

    expect(
      groups.map((group) => group.items.map((item) => item.itemKey)),
    ).toEqual([
      ['m2', 'm1', 'm3'],
      ['h1', 'h2'],
    ])
    expect(groups[0]?.choices.map((option) => option.choice)).toEqual([
      'confirm',
    ])
    expect(groups[1]?.choices.map((option) => option.choice)).toEqual([
      'confirm',
      'decline',
    ])
    expect(groups[0]?.reasonLabels).toEqual([
      'დაგეგმილ დღეს დასწრება არ ფიქსირდება',
    ])
  })

  it('offers only items the reviewer may decide', () => {
    const items = [
      waiting({ itemKey: 'g1', itemKind: 'gps_job_earning' }),
      waiting({ itemKey: 'g2', itemKind: 'gps_job_earning' }),
    ]
    expect(groupWaitingItemsByReason(items, () => false)).toEqual([])
    expect(groupWaitingItemsByReason(items, () => true)).toHaveLength(1)
  })
})

describe('saveAttendancePayrollBulkDecisionSchema', () => {
  const item = {
    itemKey: 'hourly:2026-12-01',
    itemKind: 'hourly_earning' as const,
    expectedVersion: 0,
    sourceHash: 'a'.repeat(64),
    requestId: '0190a5f2-7f0e-7a3b-8c1d-2e3f4a5b6c7d',
  }
  const base = {
    month: '2026-12',
    userId: 'user-1',
    choice: 'confirm',
    reason: 'სესიები შემოწმებულია',
  }

  it('requires a reason and rejects repeated items', () => {
    expect(
      saveAttendancePayrollBulkDecisionSchema.safeParse({
        ...base,
        items: [item],
      }).success,
    ).toBe(true)
    const noReason = saveAttendancePayrollBulkDecisionSchema.safeParse({
      ...base,
      reason: '  ',
      items: [item],
    })
    expect(noReason.error?.issues[0]?.message).toBe(
      'მიუთითეთ მიზეზი, მინიმუმ 5 სიმბოლო.',
    )
    const repeated = saveAttendancePayrollBulkDecisionSchema.safeParse({
      ...base,
      items: [item, item],
    })
    expect(repeated.error?.issues[0]?.message).toBe(
      'ჩანაწერები მეორდება. განაახლეთ გვერდი.',
    )
  })
})
