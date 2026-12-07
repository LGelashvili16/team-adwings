import { describe, expect, it } from 'vitest'
import type {
  MonthlySource,
  PublishedPayment,
} from '#/features/payroll/monthly.types'
import {
  buildMonthlyAdjustmentsRequest,
  paidBaseMinor,
  previewMonthlyTotalMinor,
  resolveMonthlyEntryDefaults,
  sectionForInvalidField,
} from './monthly-entry-form.rules'
import type { MonthlyEntryFormValues } from './monthly-entry-form.rules'

function payment(
  stage: PublishedPayment['stage'],
  baseMinor: number,
): PublishedPayment {
  return {
    stage,
    baseMinor,
    bonusMinor: 0,
    premiumMinor: 0,
    compensationMinor: 0,
    fineMinor: 0,
    totalMinor: baseMinor,
    paidOn: '2026-11-30',
  }
}

const hourlySource: MonthlySource = {
  employeeName: 'ანა',
  sourceToken: 'a'.repeat(64),
  requiresBaseConfirmation: false,
  salary: {
    kind: 'hourly',
    amountMinor: 2000,
    amountBasis: 'net',
    currency: 'GEL',
    effectiveFrom: '2026-01-01',
    version: 1,
  },
}

const emptyDraft: MonthlyEntryFormValues = {
  hours: '0',
  base: '',
  manualBase: false,
  firstPayment: '',
  fineStage: null,
  paymentDates: { salary: '', adjustments: '' },
  adjustments: [],
}

describe('paidBaseMinor', () => {
  it('is null until the salary stage is paid and then includes the first half', () => {
    expect(paidBaseMinor([payment('first', 50000)])).toBeNull()
    expect(
      paidBaseMinor([payment('first', 50000), payment('salary', 70000)]),
    ).toBe(120000)
  })
})

describe('resolveMonthlyEntryDefaults', () => {
  it('starts an adjustments-only record with one empty bonus row', () => {
    const defaults = resolveMonthlyEntryDefaults({
      source: null,
      current: null,
      payments: [],
      suggestedBaseMinor: null,
    })
    expect(defaults.adjustments).toEqual([
      { kind: 'bonus', amount: '', reason: '' },
    ])
    expect(defaults.manualBase).toBe(false)
  })

  it('prefers the attendance suggestion when nothing is saved or paid', () => {
    const defaults = resolveMonthlyEntryDefaults({
      source: hourlySource,
      current: null,
      payments: [],
      suggestedBaseMinor: 123456,
    })
    expect(defaults.base).toBe('1234.56')
    expect(defaults.adjustments).toEqual([])
  })
})

describe('buildMonthlyAdjustmentsRequest', () => {
  it('sends only filled payment dates and the fine stage only with a fine', () => {
    const request = buildMonthlyAdjustmentsRequest({
      values: {
        ...emptyDraft,
        fineStage: 'adjustments',
        paymentDates: { salary: '', adjustments: '2026-12-05' },
        adjustments: [{ kind: 'bonus', amount: '10.50', reason: '' }],
      },
      month: '2026-11',
      userId: 'worker',
      current: null,
      requestId: 'request',
    })
    expect(request).toEqual({
      month: '2026-11',
      userId: 'worker',
      expectedVersion: 0,
      requestId: 'request',
      paymentDates: { adjustments: '2026-12-05' },
      adjustments: [{ kind: 'bonus', amountMinor: 1050, reason: '' }],
    })
  })
})

describe('sectionForInvalidField', () => {
  it('maps adjustment and schedule fields to the adjustments tab', () => {
    expect(sectionForInvalidField('adjustments')).toBe('adjustments')
    expect(sectionForInvalidField('paymentDates')).toBe('adjustments')
    expect(sectionForInvalidField('fineStage')).toBe('adjustments')
    expect(sectionForInvalidField('hours')).toBe('salary')
    expect(sectionForInvalidField(undefined)).toBe('salary')
  })
})

describe('previewMonthlyTotalMinor', () => {
  it('derives an hourly base from the entered hours and applies adjustments', () => {
    expect(
      previewMonthlyTotalMinor({
        values: {
          ...emptyDraft,
          hours: '10',
          adjustments: [{ kind: 'bonus', amount: '5', reason: '' }],
        },
        source: hourlySource,
        paidBase: null,
      }),
    ).toBe(20500)
  })

  it('returns null while the draft is invalid', () => {
    expect(
      previewMonthlyTotalMinor({
        values: { ...emptyDraft, hours: 'abc' },
        source: hourlySource,
        paidBase: null,
      }),
    ).toBeNull()
  })
})
