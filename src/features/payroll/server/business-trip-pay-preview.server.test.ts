import { describe, expect, it, vi } from 'vitest'
import { readEmploymentEligibilityBatch } from '#/features/employees/server/employment.service.server'
import { getHistoricalEmployeesSchedule } from '#/features/scheduling/server/scheduling.service.server'
import { calculateFixedRestDayBonusMinor } from '../attendance-payroll/pay-amounts.rules'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import { resolveRatesForMonth } from '../rates/server/payroll-rates.timeline.server'
import { previewBusinessTripPay } from './business-trip-pay-preview.server'
import { salarySourcesBatch } from './monthly.repository.server'
import type { BusinessTripPayrollInput } from '../attendance-payroll/evaluation.types'
import type { PayrollTransaction } from './payroll-settings.repository.server'

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/features/employees/server/employment.service.server', () => ({
  readEmploymentEligibilityBatch: vi.fn(),
}))
vi.mock('#/features/scheduling/server/scheduling.service.server', () => ({
  getHistoricalEmployeesSchedule: vi.fn(),
}))
vi.mock('../rates/server/payroll-rates.timeline.server', () => ({
  resolveRatesForMonth: vi.fn(),
}))
vi.mock('./monthly.repository.server', () => ({ salarySourcesBatch: vi.fn() }))

const tx = {} as PayrollTransaction

/** Every date of a month: weekdays are working days, weekends rest days. */
function monthSchedule(month: string) {
  const days = []
  const date = new Date(`${month}-01T12:00:00Z`)
  while (date.toISOString().startsWith(month)) {
    const weekday = date.getUTCDay()
    days.push({
      date: date.toISOString().slice(0, 10),
      kind: weekday === 0 || weekday === 6 ? 'day_off' : 'scheduled',
      source: 'company',
      employeeVersion: null,
      companyEffectiveFrom: '2020-01-01',
      timezone: 'Asia/Tbilisi',
      hours: { start: '09:00', end: '18:00' },
    })
    date.setUTCDate(date.getUTCDate() + 1)
  }
  return days
}

function salary(kind: 'hourly' | 'monthly', amountMinor: number) {
  return {
    version: 1,
    effectiveFrom: '2020-01-01',
    kind,
    amountBasis: 'gross',
    amountMinor,
    currency: 'GEL',
  }
}

// Friday 29 January to Monday 1 February 2027: two working days, a weekend, two months.
const trip: BusinessTripPayrollInput = {
  tripId: 'preview',
  title: 'ბათუმი',
  startDate: '2027-01-29',
  endDate: '2027-02-01',
  dailyAllowanceMinor: 3000,
  drives: [
    {
      date: '2027-01-29',
      fromLabel: null,
      toLabel: 'ბათუმი',
      meters: 380_000,
      seconds: 3600,
      source: 'osrm',
    },
    {
      date: '2027-02-01',
      fromLabel: 'ბათუმი',
      toLabel: null,
      meters: 380_000,
      seconds: 7200,
      source: 'osrm',
    },
  ],
}

function mockPayroll(salaries: Record<string, ReturnType<typeof salary>[]>) {
  vi.mocked(resolveRatesForMonth).mockResolvedValue({
    rules: DEFAULT_PAYROLL_RATE_RULES,
  } as Awaited<ReturnType<typeof resolveRatesForMonth>>)
  vi.mocked(readEmploymentEligibilityBatch).mockImplementation(
    async (_tx, input) => {
      const { employeeIds } = input as { employeeIds: string[] }
      return new Map(
        employeeIds.map((id) => [
          id,
          // `notHired` has no employment record, like an account set up before HR recorded it.
          id === 'notHired'
            ? { status: 'confirmed' as const, revision: 1, periods: [] }
            : {
                status: 'confirmed' as const,
                revision: 1,
                periods: [{ startDate: '2020-01-01', endDate: null }],
              },
        ]),
      )
    },
  )
  vi.mocked(getHistoricalEmployeesSchedule).mockImplementation(
    async (_tx, input) => {
      const { employeeIds, startDate } = input as {
        employeeIds: string[]
        startDate: string
      }
      return new Map(
        employeeIds.map((id) => [id, monthSchedule(startDate.slice(0, 7))]),
      ) as Awaited<ReturnType<typeof getHistoricalEmployeesSchedule>>
    },
  )
  vi.mocked(salarySourcesBatch).mockImplementation(async (_tx, ids) => {
    return new Map(ids.map((id) => [id, salaries[id] ?? []])) as Awaited<
      ReturnType<typeof salarySourcesBatch>
    >
  })
}

describe('previewBusinessTripPay', () => {
  it('prices each person with the payroll rule, across both months', async () => {
    mockPayroll({
      hourly: [salary('hourly', 1000)],
      fixed: [salary('monthly', 210_000)],
      notHired: [salary('hourly', 1000)],
    })
    const people = await previewBusinessTripPay(tx, {
      people: [
        { employeeId: 'hourly', trip },
        { employeeId: 'fixed', trip: { ...trip, drives: [] } },
        { employeeId: 'unpaid', trip },
        { employeeId: 'notHired', trip },
      ],
      timezone: 'Asia/Tbilisi',
      today: '2027-01-10',
    })
    const byId = new Map(people.map((person) => [person.employeeId, person]))

    // 8 hours a day at 10 GEL, the weekend at 130%; travel at the hourly rate.
    expect(byId.get('hourly')).toEqual({
      employeeId: 'hourly',
      salaryKind: 'hourly',
      days: 4,
      paidDays: 4,
      daysWithoutEmployment: 0,
      daysWithoutSalary: 0,
      restDays: 2,
      dayPayMinor: 8000 + 10_400 + 10_400 + 8000,
      restDayPayMinor: 0,
      allowanceMinor: 12_000,
      travelSeconds: 10_800,
      travelAmountMinor: 3000,
      totalMinor: 36_800 + 12_000 + 3000,
    })

    // A fixed salary already pays the working days; the January weekend is paid on top.
    const restDayPay = calculateFixedRestDayBonusMinor(210_000, 21, 130)
    expect(byId.get('fixed')).toMatchObject({
      salaryKind: 'monthly',
      paidDays: 4,
      restDays: 2,
      dayPayMinor: 0,
      restDayPayMinor: 2 * restDayPay,
      allowanceMinor: 12_000,
      totalMinor: 2 * restDayPay + 12_000,
    })

    // Without a salary agreement nothing is paid, and the card says why.
    expect(byId.get('unpaid')).toMatchObject({
      salaryKind: null,
      days: 4,
      paidDays: 0,
      daysWithoutEmployment: 0,
      daysWithoutSalary: 4,
      totalMinor: 0,
    })
    // Without an employment record nothing is paid either, even with a salary agreement.
    expect(byId.get('notHired')).toMatchObject({
      paidDays: 0,
      daysWithoutEmployment: 4,
      daysWithoutSalary: 0,
      totalMinor: 0,
    })
    expect(resolveRatesForMonth).toHaveBeenCalledWith(tx, '2027-01')
    expect(resolveRatesForMonth).toHaveBeenCalledWith(tx, '2027-02')
  })
})
