import type { MonthlyAdjustment } from './monthly.schemas'
import type { SalaryTerm } from './salary.types'
import type { PayStage } from './payroll-payment.presentation'

export type PaymentAmounts = {
  baseMinor: number
  bonusMinor: number
  premiumMinor: number
  compensationMinor: number
  fineMinor: number
  totalMinor: number
}
export type PublishedPayment = PaymentAmounts & {
  stage: PayStage
  paidOn: string
}

export type MonthlyEntry = {
  userId: string
  employeeName: string
  version: number
  status: 'draft' | 'finalized' | 'voided'
  salary: SalaryTerm | null
  workedSeconds: number
  baseMinor: number
  baseReason: string
  manualBase: boolean
  adjustments: MonthlyAdjustment[]
  bonusMinor: number
  premiumMinor: number
  compensationMinor: number
  fineMinor: number
  totalMinor: number
  reason: string
  actorName: string
  recordedAt: string
}
/** One employee's lines for a month in the adjustments sheet. */
export type MonthlyDetail = {
  timezone: string
  /** Company-local current date; new adjustment lines default to it within the current month. */
  today: string
  current: MonthlyEntry | null
  history: MonthlyEntry[]
  total: number
  pageSize: number
  /** Legacy finalized month; read-only. */
  closed: boolean
  /** A payment recorded before payouts were retired settled these lines, so they are locked. */
  adjustmentsSettled: boolean
}

/** Employees with bonuses, premiums, compensations or fines in a month. */
export type MonthlyDirectory = {
  month: string
  closed: boolean
  records: MonthlyDirectoryRow[]
  total: number
  pageSize: number
}

export type MonthlyDirectoryRow = Pick<
  MonthlyEntry,
  'userId' | 'employeeName'
> & {
  version: number | null
  status: MonthlyEntry['status'] | null
  bonusMinor: number | null
  premiumMinor: number | null
  compensationMinor: number | null
  fineMinor: number | null
  adjustments: MonthlyAdjustment[] | null
  /** A recorded payment already settled this month's lines. */
  paidAdjustments: boolean | null
}
