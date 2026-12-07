import type { MonthlyAdjustment } from './monthly.schemas'
import type {
  MonthlyDirectory,
  MonthlyDirectoryRow,
  PayrollPayoutDates,
} from './monthly.types'
import type { PaymentWindow, PayStage } from './payroll-settings.schemas'

export function monthlyBounds(month: string) {
  const last = new Date(`${month}-01T12:00:00Z`)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  return { start: `${month}-01`, end: last.toISOString().slice(0, 10) }
}
export function paymentWindow(month: string, window: PaymentWindow) {
  const [year, monthNumber] = month.split('-').map(Number)
  const first = new Date(Date.UTC(year, monthNumber - 1 + window.offset, 1))
  const datePrefix = first.toISOString().slice(0, 7)
  const last = Number(monthlyBounds(datePrefix).end.slice(-2))
  const day = (value: number) =>
    `${datePrefix}-${String(Math.min(last, value)).padStart(2, '0')}`
  return { start: day(window.start), end: day(window.end) }
}

export function paymentDateIssue(
  month: string,
  date: string,
  opening?: string,
) {
  const latest = paymentWindow(month, { offset: 1, start: 1, end: 31 }).end
  if (date < `${month}-01` || date > latest)
    return 'აირჩიეთ თარიღი სახელფასო ან მომდევნო თვეში.'
  if (opening && date < opening)
    return 'თარიღი გრაფიკით დადგენილ საწყის დღეზე ადრე ვერ იქნება.'
  return null
}

/**
 * Payment that carries termination compensation. It belongs to the final
 * settlement, so it is paid with the final salary. When that salary was already
 * published without it (compensation added later), the bonus run pays it so the
 * money is never stranded.
 */
export function compensationPayStage(
  payments: readonly { stage: PayStage; compensationMinor: number }[],
): 'salary' | 'adjustments' {
  const salary = payments.find((payment) => payment.stage === 'salary')
  return salary && salary.compensationMinor === 0 ? 'adjustments' : 'salary'
}

/** Caption under a salary-stage date in the adjustments table. */
export function salaryStageAdjustmentLabel(
  { fine, compensation }: { fine: boolean; compensation: boolean },
  paid: boolean,
) {
  if (compensation && fine)
    return paid
      ? 'ხელფასთან ერთად: კომპენსაცია გაცემულია, ჯარიმა დაქვითულია'
      : 'ხელფასთან ერთად: კომპენსაცია და ჯარიმის დაქვითვა'
  if (compensation)
    return paid
      ? 'კომპენსაცია გაცემულია ხელფასთან ერთად'
      : 'კომპენსაცია გაიცემა ხელფასთან ერთად'
  return paid ? 'ჯარიმა დაქვითულია' : 'ჯარიმის დაქვითვა'
}

export function firstSalaryPayment(baseMinor: number, override: number | null) {
  return override ?? Math.floor(baseMinor / 2)
}
/** Round the exact hourly product once, half up, to integer tetri. */
export function hourlyBase(rateMinor: number, seconds: number) {
  return Number((BigInt(rateMinor) * BigInt(seconds) + 1800n) / 3600n)
}
export function monthlyTotals(
  baseMinor: number,
  adjustments: MonthlyAdjustment[],
) {
  const sum = (kind: MonthlyAdjustment['kind']) =>
    adjustments
      .filter((a) => a.kind === kind)
      .reduce((total, a) => total + a.amountMinor, 0)
  const bonusMinor = sum('bonus'),
    premiumMinor = sum('premium'),
    compensationMinor = sum('compensation'),
    fineMinor = sum('fine')
  return {
    bonusMinor,
    premiumMinor,
    compensationMinor,
    fineMinor,
    totalMinor:
      baseMinor + bonusMinor + premiumMinor + compensationMinor - fineMinor,
  }
}
export const monthlyAdjustmentLabels = {
  bonus: 'ბონუსი',
  premium: 'პრემია',
  compensation: 'კომპენსაცია',
  fine: 'ჯარიმა',
} as const

export const monthlySalaryLabels = {
  all: 'ხელფასი(თვე)',
  first: 'ხელფასი(1/2)',
  salary: 'ხელფასი(2/2)',
} as const

export const monthlyPayrollPeriodLabels = {
  all: 'მთელი თვე',
  first: 'პირველი ნაწილი (1/2)',
  salary: 'მეორე ნაწილი (2/2)',
} as const

export const monthlyAdjustmentColumns = [
  ['bonusMinor', 'ბონუსები'],
  ['premiumMinor', 'პრემიები'],
  ['compensationMinor', 'კომპენსაციები'],
  ['fineMinor', 'ჯარიმები'],
] as const

export function monthlyPayrollColumns(period: MonthlyDirectory['period']) {
  return [
    ['baseMinor', monthlySalaryLabels[period]],
    ...(period === 'all'
      ? monthlyAdjustmentColumns
      : period === 'salary'
        ? // The final installment also pays termination compensation.
          [monthlyAdjustmentColumns[2], monthlyAdjustmentColumns[3]]
        : []),
    ['totalMinor', 'ჯამი'],
  ] as const
}

export function monthlyPayrollRemainingMinor(
  row: Pick<MonthlyDirectoryRow, 'totalMinor' | 'paidMinor'>,
) {
  return row.totalMinor === null
    ? null
    : Math.max(0, row.totalMinor - (row.paidMinor ?? 0))
}

export function formatPayrollMonth(month: string) {
  const [year, monthNumber] = month.split('-')
  return year && monthNumber ? `${monthNumber}-${year}` : month
}

export function formatPlannedPayoutDate(dates: PayrollPayoutDates | undefined) {
  if (!dates?.start && !dates?.end) return ''
  if (dates.start && dates.end && dates.start !== dates.end) {
    return `${dates.start} - ${dates.end}`
  }
  return dates.start ?? dates.end ?? ''
}

export function monthlyPayrollStageDateLabel(
  stage: PayStage,
  split: boolean,
  stageCount: number,
) {
  if (stageCount === 1) return 'დაგეგმილი თარიღი'
  if (stage === 'first') return 'დაგეგმილი (1/2)'
  if (stage === 'salary') return split ? 'დაგეგმილი (2/2)' : 'ხელფასის თარიღი'
  return 'დამატებების თარიღი'
}

export function monthlyPayrollExportStages({
  period,
  paymentWindows,
}: Pick<MonthlyDirectory, 'period' | 'paymentWindows'>) {
  const split = paymentWindows.some((window) => window.stage === 'first')
  const stageLabels = {
    first: monthlySalaryLabels.first,
    salary:
      split || period === 'salary'
        ? monthlySalaryLabels.salary
        : monthlySalaryLabels.all,
    adjustments: 'ბონუსები, პრემიები, კომპენსაციები და ჯარიმები',
  } as const
  const stages: PayStage[] =
    period === 'all'
      ? [...(split ? ['first' as const] : []), 'salary', 'adjustments']
      : [period]
  return stages.map((stage) => [stage, stageLabels[stage]] as const)
}

export function formatMonthlyPayrollCsv({
  month,
  period,
  records,
  paymentWindows,
}: {
  month: string
  period: MonthlyDirectory['period']
  paymentWindows: MonthlyDirectory['paymentWindows']
  records: Pick<
    MonthlyDirectoryRow,
    | 'employeeName'
    | 'baseMinor'
    | 'bonusMinor'
    | 'premiumMinor'
    | 'compensationMinor'
    | 'fineMinor'
    | 'totalMinor'
    | 'paidMinor'
    | 'payoutDates'
  >[]
}) {
  const amount = (minor: number | null) =>
    minor === null ? '' : (minor / 100).toFixed(2)
  const columns = monthlyPayrollColumns(period)
  const stages = monthlyPayrollExportStages({ period, paymentWindows })
  const split = paymentWindows.some((window) => window.stage === 'first')
  const periodLabel = monthlyPayrollPeriodLabels[period]
  const headings = [
    'თანამშრომელი',
    'სახელფასო თვე',
    'პერიოდი',
    ...columns.map(([, label]) => label.replace('(', ' (')),
    'გაცემული თანხა',
    'დარჩენილი',
    ...stages.map(([stage]) =>
      monthlyPayrollStageDateLabel(stage, split, stages.length),
    ),
  ]
  const sumColumn = (values: (number | null)[]) => {
    let sum = 0
    let count = 0
    for (const value of values) {
      if (value !== null) {
        sum += value
        count++
      }
    }
    return count === 0 ? '' : (sum / 100).toFixed(2)
  }
  const formattedMonth = formatPayrollMonth(month)
  const rows = records.map((row) => [
    /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(row.employeeName)
      ? `'${row.employeeName}`
      : row.employeeName,
    formattedMonth,
    periodLabel,
    ...columns.map(([key]) => amount(row[key])),
    amount(row.paidMinor),
    amount(monthlyPayrollRemainingMinor(row)),
    ...stages.map(([stage]) => formatPlannedPayoutDate(row.payoutDates[stage])),
  ])
  const totalsRow = records.length
    ? [
        [
          `სულ (${records.length})`,
          '',
          '',
          ...columns.map(([key]) => sumColumn(records.map((row) => row[key]))),
          sumColumn(records.map((row) => row.paidMinor)),
          sumColumn(records.map((row) => monthlyPayrollRemainingMinor(row))),
          ...stages.map(() => ''),
        ],
      ]
    : []
  const csv = [headings, ...rows, ...totalsRow]
    .map((row) =>
      row.map((value) => `"${value.replaceAll('"', '""')}"`).join(','),
    )
    .join('\r\n')
  return { filename: `payroll-${month}-${period}.csv`, csv: `\uFEFF${csv}` }
}
