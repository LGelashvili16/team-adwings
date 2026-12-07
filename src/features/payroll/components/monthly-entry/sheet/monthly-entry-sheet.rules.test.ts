import { describe, expect, it } from 'vitest'
import type { MonthlyDetail } from '#/features/payroll/monthly.types'
import {
  canRemoveEntry,
  editableSource,
  unpaidSalaryWindows,
} from './monthly-entry-sheet.rules'

const view: MonthlyDetail = {
  timezone: 'Asia/Tbilisi',
  source: {
    employeeName: 'ანა',
    salary: {
      kind: 'monthly',
      amountMinor: 150000,
      amountBasis: 'net',
      currency: 'GEL',
      version: 1,
      effectiveFrom: '2026-11-01',
    },
    requiresBaseConfirmation: false,
    sourceToken: 'a'.repeat(64),
  },
  baseNeedsReview: false,
  sourceMessage: null,
  salaryMissing: false,
  employmentNeedsReview: false,
  canOpenEmployeeProfile: false,
  current: null,
  history: [],
  total: 0,
  pageSize: 10,
  closed: false,
  payments: [],
  firstPaymentEnabled: true,
  defaultFineStage: 'salary',
  paymentWindows: [
    { stage: 'first', start: '2026-11-15', end: '2026-11-20' },
    { stage: 'salary', start: '2026-12-01', end: '2026-12-05' },
    { stage: 'adjustments', start: '2026-12-01', end: '2026-12-10' },
  ],
}
const access = { view, canEdit: true, actorId: 'accountant', userId: 'worker' }

describe('editableSource', () => {
  it('allows editing another employee in an open month', () => {
    expect(editableSource(access)).toBe(view.source)
  })

  it('denies editing without permission, in a closed month, for oneself or a gross agreement', () => {
    expect(editableSource({ ...access, canEdit: false })).toBeNull()
    expect(
      editableSource({ ...access, view: { ...view, closed: true } }),
    ).toBeNull()
    expect(editableSource({ ...access, userId: 'accountant' })).toBeNull()
    const grossSource = view.source && {
      ...view.source,
      salary: { ...view.source.salary, amountBasis: 'gross' as const },
    }
    expect(
      editableSource({ ...access, view: { ...view, source: grossSource } }),
    ).toBeNull()
  })
})

describe('unpaidSalaryWindows', () => {
  it('excludes adjustments and the first half once the salary stage is paid', () => {
    expect(unpaidSalaryWindows(view).map(({ stage }) => stage)).toEqual([
      'first',
      'salary',
    ])
    const paid: MonthlyDetail = {
      ...view,
      payments: [
        {
          stage: 'salary',
          paidOn: '2026-12-02',
          baseMinor: 150000,
          bonusMinor: 0,
          premiumMinor: 0,
          compensationMinor: 0,
          fineMinor: 0,
          totalMinor: 150000,
        },
      ],
    }
    expect(unpaidSalaryWindows(paid)).toEqual([])
  })
})

describe('canRemoveEntry', () => {
  it('only removes an unpaid draft', () => {
    expect(canRemoveEntry(access)).toBe(false)
    const draft: MonthlyDetail = {
      ...view,
      current: {
        userId: 'worker',
        employeeName: 'ანა',
        version: 2,
        status: 'draft',
        salary: null,
        workedSeconds: 0,
        baseMinor: 0,
        firstPaymentMinor: null,
        fineStage: null,
        paymentDates: null,
        baseReason: '',
        manualBase: false,
        adjustments: [],
        bonusMinor: 0,
        premiumMinor: 0,
        compensationMinor: 0,
        fineMinor: 0,
        totalMinor: 0,
        reason: '',
        actorName: 'ბუღალტერი',
        recordedAt: '2026-11-30T10:00:00.000Z',
      },
    }
    expect(canRemoveEntry({ ...access, view: draft })).toBe(true)
  })
})
