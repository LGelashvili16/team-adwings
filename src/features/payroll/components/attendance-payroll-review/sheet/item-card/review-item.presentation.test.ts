import { expect, it } from 'vitest'
import { DEFAULT_PAYROLL_RATE_RULES } from '#/features/payroll/rates/payroll-rates.rules'
import {
  buildReviewItemBreakdownRows,
  resolveReviewItemDisplay,
} from './review-item.presentation'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'

function gpsItem(
  formula: AttendancePayrollItem['formula'],
): AttendancePayrollItem {
  return {
    itemKey: 'gps_job_earning:v2',
    itemKind: 'gps_job_earning',
    date: '2026-12-13',
    title: 'GPS სამუშაო',
    note: '',
    sourceHash: 'hash',
    calculatedSeconds: 0,
    effectiveSeconds: 0,
    calculatedAmountMinor: 0,
    effectiveAmountMinor: 0,
    flags: [],
    reviewStatus: 'needs_review',
    stage: 'salary',
    formula: { segments: [], ...formula },
    decision: null,
  }
}

const windowOf = (item: AttendancePayrollItem) =>
  buildReviewItemBreakdownRows(
    item,
    resolveReviewItemDisplay(item),
    DEFAULT_PAYROLL_RATE_RULES,
  )[0]?.window

it('explains a finished GPS visit without priced time as paid by another visit', () => {
  expect(
    windowOf(
      gpsItem({
        confirmedExitAt: '2026-12-13T11:28:00.000Z',
        sharedGpsSeconds: 3600,
      }),
    ),
  ).toBe('მთელი დრო სხვა GPS ვიზიტით ანაზღაურდება')
})

it('keeps the on-site label for a GPS visit that has not ended', () => {
  expect(windowOf(gpsItem({ confirmedExitAt: null }))).toBe(
    'ვიზიტი ჯერ არ დასრულებულა',
  )
})
