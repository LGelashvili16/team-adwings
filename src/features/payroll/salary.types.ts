import type { PublishedPayment } from './monthly.types'

export type SalaryTerm = {
  version: number
  effectiveFrom: string
  kind: 'monthly' | 'hourly'
  amountBasis: 'gross' | 'net'
  amountMinor: number
  currency: 'GEL'
}
export type SalaryHistoryEntry = SalaryTerm & {
  recordedAt: string
  audit: { actorName: string; reason: string } | null
}
export type SalaryEmployee = {
  userId: string
  name: string
  jobTitle: string | null
  username: string | null
  status: string
  version: number
  current: SalaryTerm | null
  next: SalaryTerm | null
  /** Inclusive company-local date through which salary has already been paid or finalized (prevents accidental backdating). */
  paidThroughDate?: string | null
  /** Management views: start of the employment period in force today; a first salary defaults to it. */
  employmentStartDate?: string | null
}
/** Whether the employee has any recorded employment start date; only management views carry it. */
export type SalaryEmploymentStatus = {
  /** False when no start date was ever recorded, so payroll cannot calculate the salary. */
  hasStartDate: boolean
}
export type SalaryDetail = {
  employee: SalaryEmployee
  employment?: SalaryEmploymentStatus
  today: string
  timezone: string
  history: SalaryHistoryEntry[]
  total: number
  pageSize: number
}
export type SalaryStatementPayment = PublishedPayment & { recentUntil?: number }
export type SalaryStatement = {
  month: string
  amountBasis: SalaryTerm['amountBasis']
  baseMinor: number
  bonusMinor: number
  premiumMinor: number
  compensationMinor: number
  fineMinor: number
  totalMinor: number
  payments?: SalaryStatementPayment[]
}
export type MySalaryDetail = SalaryDetail & {
  statements: {
    records: SalaryStatement[]
    total: number
    page: number
    pageSize: number
  }
}
export type SalaryDirectory = {
  today: string
  records: SalaryEmployee[]
  total: number
  pageSize: number
  counts: { monthly: number; hourly: number; unconfigured: number }
}
