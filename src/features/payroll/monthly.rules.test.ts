import { expect, it } from 'vitest'
import {
  compensationPayStage,
  salaryStageAdjustmentLabel,
  hourlyBase,
  monthlyBounds,
  monthlyTotals,
  paymentWindow,
  firstSalaryPayment,
  formatMonthlyPayrollCsv,
} from './monthly.rules'
import {
  monthlyFormSchema,
  monthlySaveSchema,
  monthlySearchSchema,
} from './monthly.schemas'

it('uses exact hourly products and one half-up rounding with separate additions and fines', () => {
  expect(hourlyBase(12345, 4788)).toBe(16419)
  expect(hourlyBase(1, 1800)).toBe(1)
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

it('exports matching salary columns, period, remaining balance, totals row and planned payout dates', () => {
  const records = [
    {
      employeeName: ' ="ანა, გია"',
      baseMinor: 12345,
      bonusMinor: 1000,
      premiumMinor: 500,
      compensationMinor: 0,
      fineMinor: 0,
      totalMinor: 12345,
      paidMinor: 10000,
      payoutDates: {
        first: { start: '2026-11-25', end: '2026-11-29', paidOn: '2026-11-26' },
        salary: { start: '2026-12-12', end: '2026-12-12' },
        adjustments: { start: '2026-12-15', end: '2026-12-20' },
      },
    },
    {
      employeeName: 'დათო კვიციანი',
      baseMinor: null,
      bonusMinor: null,
      premiumMinor: null,
      compensationMinor: null,
      fineMinor: 0,
      totalMinor: null,
      paidMinor: null,
      payoutDates: {},
    },
  ]
  const input = {
    month: '2026-11',
    records,
    paymentWindows: [
      { stage: 'first' as const, start: '2026-11-25', end: '2026-11-29' },
    ],
  }
  const first = formatMonthlyPayrollCsv({ ...input, period: 'first' })
  expect(first.filename).toBe('payroll-2026-11-first.csv')
  const [firstHeader, firstRow, secondRow, firstTotals] =
    first.csv.split('\r\n')
  expect(firstHeader).toBe(
    '\uFEFF"თანამშრომელი","სახელფასო თვე","პერიოდი","ხელფასი (1/2)","ჯამი","გაცემული თანხა","დარჩენილი","დაგეგმილი თარიღი"',
  )
  expect(firstHeader).not.toContain('ჯარიმები')
  expect(firstHeader).not.toContain('გაცემის თარიღი')
  expect(firstRow).toBe(
    `"' =""ანა, გია""","11-2026","პირველი ნაწილი (1/2)","123.45","123.45","100.00","23.45","2026-11-25 - 2026-11-29"`,
  )
  expect(secondRow).toBe(
    `"დათო კვიციანი","11-2026","პირველი ნაწილი (1/2)","","","","",""`,
  )
  expect(firstTotals).toBe(
    `"სულ (2)","","","123.45","123.45","100.00","23.45",""`,
  )

  const second = formatMonthlyPayrollCsv({ ...input, period: 'salary' }).csv
  expect(second).toContain(
    '"თანამშრომელი","სახელფასო თვე","პერიოდი","ხელფასი (2/2)","კომპენსაციები","ჯარიმები","ჯამი","გაცემული თანხა","დარჩენილი","დაგეგმილი თარიღი"',
  )
  expect(second).toContain('"მეორე ნაწილი (2/2)"')
  expect(second).toContain('"2026-12-12"')
  expect(second).not.toContain('2026-11-26')

  const full = formatMonthlyPayrollCsv({ ...input, period: 'all' }).csv
  expect(full).toContain(
    '"ხელფასი (თვე)","ბონუსები","პრემიები","კომპენსაციები","ჯარიმები","ჯამი","გაცემული თანხა","დარჩენილი","დაგეგმილი (1/2)","დაგეგმილი (2/2)","დამატებების თარიღი"',
  )
  expect(full).toContain(
    '"2026-11-25 - 2026-11-29","2026-12-12","2026-12-15 - 2026-12-20"',
  )
  expect(full).not.toContain('2026-11-26')

  const single = formatMonthlyPayrollCsv({
    ...input,
    period: 'all',
    paymentWindows: [],
  }).csv
  expect(single).not.toContain('დაგეგმილი (1/2)')
  expect(single).toContain('"ხელფასის თარიღი","დამატებების თარიღი"')

  const empty = formatMonthlyPayrollCsv({
    ...input,
    period: 'all',
    records: [],
  }).csv
  expect(empty.split('\r\n')).toHaveLength(1)
})
it('validates bounded URL state, exact amounts and required fine reasons', () => {
  expect(monthlySearchSchema.safeParse({ month: '2026-13' }).success).toBe(
    false,
  )
  expect(monthlySearchSchema.safeParse({ page: -1 }).success).toBe(false)
  const form = {
    hours: '1.33',
    base: '1000',
    manualBase: false,
    paymentDates: { salary: '', adjustments: '' },
    firstPayment: '',
    fineStage: null,
    adjustments: [],
  }
  expect(monthlyFormSchema.safeParse(form).success).toBe(true)
  expect(monthlyFormSchema.safeParse({ ...form, hours: '1.333' }).success).toBe(
    false,
  )
  expect(
    monthlyFormSchema.safeParse({ ...form, manualBase: true, base: '' })
      .success,
  ).toBe(false)
  expect(
    monthlyFormSchema.safeParse({
      ...form,
      adjustments: [{ kind: 'fine', amount: '10', reason: '' }],
    }).success,
  ).toBe(false)
  expect(monthlySaveSchema.safeParse({}).success).toBe(false)
})

it('clamps next-month windows and gives the final payment the odd tetri', () => {
  expect(paymentWindow('2028-01', { offset: 1, start: 28, end: 31 })).toEqual({
    start: '2028-02-28',
    end: '2028-02-29',
  })
  expect(
    paymentWindow('2026-12', { offset: 1, start: 10, end: 15 }).start,
  ).toBe('2027-01-10')
  expect(firstSalaryPayment(100001, null)).toBe(50000)
  expect(firstSalaryPayment(100001, 40001)).toBe(40001)
  expect(firstSalaryPayment(100001, 0)).toBe(0)
})

it('pays compensation with the final salary unless that salary went out without it', () => {
  expect(compensationPayStage([])).toBe('salary')
  expect(compensationPayStage([{ stage: 'first', compensationMinor: 0 }])).toBe(
    'salary',
  )
  expect(
    compensationPayStage([{ stage: 'salary', compensationMinor: 50000 }]),
  ).toBe('salary')
  expect(
    compensationPayStage([{ stage: 'salary', compensationMinor: 0 }]),
  ).toBe('adjustments')
})

it('labels what a final salary payment settles', () => {
  const only = { fine: false, compensation: true }
  expect(salaryStageAdjustmentLabel(only, false)).toBe(
    'კომპენსაცია გაიცემა ხელფასთან ერთად',
  )
  expect(salaryStageAdjustmentLabel(only, true)).toBe(
    'კომპენსაცია გაცემულია ხელფასთან ერთად',
  )
  expect(
    salaryStageAdjustmentLabel({ fine: true, compensation: false }, false),
  ).toBe('ჯარიმის დაქვითვა')
  expect(
    salaryStageAdjustmentLabel({ fine: true, compensation: true }, false),
  ).toBe('ხელფასთან ერთად: კომპენსაცია და ჯარიმის დაქვითვა')
})
