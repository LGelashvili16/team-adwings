import { describe, expect, it } from 'vitest'
import { shiftPayrollMonth } from './review-month-stepper'

describe('shiftPayrollMonth', () => {
  it('steps within a year and across year boundaries', () => {
    expect(shiftPayrollMonth('2026-11', 1)).toBe('2026-12')
    expect(shiftPayrollMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftPayrollMonth('2026-01', -1)).toBe('2025-12')
  })
})
