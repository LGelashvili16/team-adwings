import { describe, expect, it } from 'vitest'
import { attendancePayrollDecisionFormSchema } from '#/features/payroll/attendance-payroll.schemas'
import type {
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
} from '#/features/payroll/attendance-payroll.types'
import { resolveReviewItemDisplay } from '../item-card/review-item.presentation'
import {
  allowedDecisionActions,
  conversionLineNote,
  decisionActionLabel,
} from './decision-actions'

function item(
  itemKind: AttendancePayrollItem['itemKind'],
  decision: Partial<AttendancePayrollDecisionRecord> | null = null,
): AttendancePayrollItem {
  return {
    itemKey: `${itemKind}:2026-12-09`,
    itemKind,
    date: '2026-12-09',
    title: '',
    note: '',
    sourceHash: 'hash',
    calculatedSeconds: 5400,
    effectiveSeconds: 5400,
    calculatedAmountMinor: 5556,
    effectiveAmountMinor: 0,
    flags: [],
    reviewStatus: decision ? 'resolved' : 'needs_review',
    stage: 'adjustments',
    formula: {},
    decision: decision
      ? {
          version: 1,
          action: 'converted',
          sourceHash: 'hash',
          calculatedSeconds: 5400,
          overrideSeconds: null,
          calculatedAmountMinor: 5556,
          overrideAmountMinor: 6000,
          note: '',
          reason: 'ბონუსად დაემატა',
          actorName: 'HR',
          recordedAt: '2026-12-15T10:00:00.000Z',
          ...decision,
        }
      : null,
  }
}

describe('fixed-salary extra decisions', () => {
  it('offers only conversion or decline, and only a resolution once converted', () => {
    expect(allowedDecisionActions(item('fixed_overtime'))).toEqual([
      'converted',
      'voided',
    ])
    expect(allowedDecisionActions(item('fixed_overtime', {}))).toEqual([
      'resolved',
    ])
    expect(allowedDecisionActions(item('hourly_earning'))).toEqual([
      'approved',
      'overridden',
      'voided',
    ])
    expect(decisionActionLabel(item('fixed_overtime'), 'voided')).toBe(
      'არ ანაზღაურდება',
    )
    expect(decisionActionLabel(item('hourly_earning'), 'voided')).toBe(
      'გაუქმება',
    )
  })

  it('names the work and the day in the default line note', () => {
    expect(conversionLineNote(item('fixed_overtime'))).toMatch(
      /^ზეგანაკვეთური სამუშაო, 9 დეკემბერი/,
    )
  })

  it('shows the suggestion muted and the paid line amount after conversion', () => {
    expect(resolveReviewItemDisplay(item('fixed_overtime'))).toMatchObject({
      isSuggestion: true,
      convertedAmountMinor: null,
      amountMinor: 5556,
    })
    expect(resolveReviewItemDisplay(item('fixed_overtime', {}))).toMatchObject({
      convertedAmountMinor: 6000,
      amountMinor: 6000,
    })
  })

  it('requires a positive amount to convert', () => {
    const base = {
      action: 'converted' as const,
      overrideHours: '',
      note: '',
      lineKind: 'bonus' as const,
      reason: '',
    }
    expect(
      attendancePayrollDecisionFormSchema.safeParse({
        ...base,
        overrideAmount: '0',
      }).error?.issues[0]?.message,
    ).toBe('მიუთითეთ ნულზე მეტი თანხა ლარში.')
    expect(
      attendancePayrollDecisionFormSchema.safeParse({
        ...base,
        overrideAmount: '60',
      }).success,
    ).toBe(true)
  })
})
