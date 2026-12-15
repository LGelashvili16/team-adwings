import { describe, expect, it } from 'vitest'
import { attendancePayrollDecisionFormSchema } from './attendance-payroll.schemas'
import {
  formatPayrollDuration,
  normalizePayrollDurationDraft,
  overrideSecondsFor,
  payrollDurationSeconds,
} from './payroll-duration.rules'

describe('payroll durations', () => {
  it('shows whole minutes as hours and minutes', () => {
    expect(formatPayrollDuration(12 * 3600 + 43 * 60 + 34)).toBe('12:43')
    expect(formatPayrollDuration(76 * 60)).toBe('01:16')
    expect(formatPayrollDuration(0)).toBe('00:00')
  })
  it('reads only complete hour and minute text', () => {
    expect(payrollDurationSeconds('12:43')).toBe((12 * 60 + 43) * 60)
    expect(payrollDurationSeconds('12.73')).toBeNull()
    expect(payrollDurationSeconds('12:73')).toBeNull()
  })
  it('tidies typed digits on blur', () => {
    expect(normalizePayrollDurationDraft('1243')).toBe('12:43')
    expect(normalizePayrollDurationDraft('930')).toBe('09:30')
    expect(normalizePayrollDurationDraft('12:43')).toBe('12:43')
    expect(normalizePayrollDurationDraft('12')).toBe('12')
  })
  it('keeps the exact calculated seconds while the field still shows them', () => {
    const calculated = 12 * 3600 + 43 * 60 + 34
    expect(overrideSecondsFor('12:43', calculated)).toBe(calculated)
    expect(overrideSecondsFor('12:00', calculated)).toBe(12 * 3600)
    expect(overrideSecondsFor('', calculated)).toBeNull()
  })
  it('validates the override hours field in Georgian', () => {
    const base = {
      action: 'overridden' as const,
      overrideAmount: '260.52',
      note: '',
      lineKind: 'bonus' as const,
      reason: '',
    }
    expect(
      attendancePayrollDecisionFormSchema.safeParse({
        ...base,
        overrideHours: '12:43',
      }).success,
    ).toBe(true)
    const decimal = attendancePayrollDecisionFormSchema.safeParse({
      ...base,
      overrideHours: '12.73',
    })
    expect(decimal.error?.issues[0]?.message).toBe(
      'საათები მიუთითეთ ფორმატით სს:წწ.',
    )
    const tooLong = attendancePayrollDecisionFormSchema.safeParse({
      ...base,
      overrideHours: '745:00',
    })
    expect(tooLong.error?.issues[0]?.message).toBe(
      'საათები უნდა იყოს 00:00-დან 744:00-მდე.',
    )
  })
})
