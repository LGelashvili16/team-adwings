import { describe, expect, it } from 'vitest'
import {
  employmentFormSchema,
  endEmploymentFormSchema,
  endEmploymentSchema,
  employmentSearchSchema,
  employmentWriteSchema,
  employmentRangeSchema,
} from './employment.schemas'

describe('employment input boundaries', () => {
  const form = {
    startDate: '2026-01-01',
    ended: false,
    endDate: '',
  }
  it('accepts ongoing employment and inclusive same-day dates', () => {
    expect(employmentFormSchema.safeParse(form).success).toBe(true)
    expect(
      employmentFormSchema.safeParse({
        ...form,
        ended: true,
        endDate: form.startDate,
      }).success,
    ).toBe(true)
  })
  it.each([
    '',
    '2026-02-30',
    '1899-12-31',
    '2101-01-01',
    '2026-01-01T12:00:00Z',
  ])('rejects invalid or unsupported dates: %s', (startDate) => {
    expect(employmentFormSchema.safeParse({ ...form, startDate }).success).toBe(
      false,
    )
  })
  it('rejects reversed dates and writable identity injection', () => {
    expect(
      employmentFormSchema.safeParse({
        ...form,
        ended: true,
        endDate: '2025-12-31',
      }).success,
    ).toBe(false)
    expect(
      employmentWriteSchema.safeParse({
        ...form,
        endDate: null,
        userId: 'employee',
        periodId: null,
        expectedRevision: 0,
        actorId: 'owner',
      }).success,
    ).toBe(false)
  })
  it('requires an end date for a past period and validates departure input', () => {
    expect(
      employmentFormSchema.safeParse({ ...form, ended: true }).success,
    ).toBe(false)
    const departure = {
      startDate: '',
      endDate: '2026-11-20',
      endType: 'resignation',
      reason: '',
      compensationMode: 'none',
      compensation: '',
    }
    expect(endEmploymentFormSchema.safeParse(departure).success).toBe(true)
    expect(
      endEmploymentFormSchema.safeParse({ ...departure, reason: 'აბც' })
        .success,
    ).toBe(false)
    expect(
      endEmploymentFormSchema.safeParse({ ...departure, endType: '' }).success,
    ).toBe(false)
    // Compensation belongs only to a company-initiated ending.
    expect(
      endEmploymentFormSchema.safeParse({
        ...departure,
        compensationMode: 'one_month',
      }).success,
    ).toBe(false)
    const company = { ...departure, endType: 'company' }
    expect(
      endEmploymentFormSchema.safeParse({
        ...company,
        compensationMode: 'two_months',
      }).success,
    ).toBe(true)
    expect(
      endEmploymentFormSchema.safeParse({
        ...company,
        compensationMode: 'manual',
      }).success,
    ).toBe(false)
    expect(
      endEmploymentFormSchema.safeParse({
        ...company,
        compensationMode: 'manual',
        compensation: '100,50',
      }).success,
    ).toBe(true)
    expect(
      endEmploymentFormSchema.safeParse({
        ...company,
        compensationMode: 'manual',
        compensation: '0',
      }).success,
    ).toBe(false)
    const {
      compensationMode: _mode,
      compensation: _amount,
      ...dates
    } = departure
    const server = {
      ...dates,
      userId: 'worker',
      expectedRevision: 1,
      compensation: { kind: 'manual', amountMinor: 10050 },
    }
    expect(endEmploymentSchema.safeParse(server).success).toBe(false)
    expect(
      endEmploymentSchema.safeParse({ ...server, endType: 'company' }).success,
    ).toBe(true)
    expect(
      endEmploymentSchema.safeParse({
        ...server,
        endType: 'company',
        actorId: 'owner',
      }).success,
    ).toBe(false)
    // Month multiples are priced on the server, so a client amount or a third month is rejected.
    for (const compensation of [
      { kind: 'months', months: 3 },
      { kind: 'months', months: 2, amountMinor: 1 },
    ])
      expect(
        endEmploymentSchema.safeParse({
          ...server,
          endType: 'company',
          compensation,
        }).success,
      ).toBe(false)
  })
  it('validates one-based URL pages and bounded date-range readers', () => {
    expect(employmentSearchSchema.parse({})).toEqual({
      employmentPage: 1,
      employmentHistoryPage: 1,
    })
    expect(
      employmentSearchSchema.parse({ employmentPage: '2' }).employmentPage,
    ).toBe(2)
    for (const employmentPage of [0, -1, 'invalid', 10001])
      expect(employmentSearchSchema.safeParse({ employmentPage }).success).toBe(
        false,
      )
    const range = {
      employeeId: '019a095c-7cc2-7000-8000-000000000001',
      startDate: '2026-01-01',
      endDate: '2027-01-01',
    }
    expect(employmentRangeSchema.safeParse(range).success).toBe(true)
    expect(
      employmentRangeSchema.safeParse({ ...range, endDate: '2027-01-02' })
        .success,
    ).toBe(false)
  })
})
