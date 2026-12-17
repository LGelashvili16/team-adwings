import type {
  AttendancePayrollBreakdown,
  AttendancePayrollDailySummary,
  AttendancePayrollPeriod,
  AttendancePayrollReviewRow,
} from './attendance-payroll.types'
import type { RateRules } from './rates/payroll-rates.rules'

/** Manual bonuses, premiums and fines whose line date falls in the shown period. */
export type LivePayrollAdjustments = {
  bonusMinor: number
  premiumMinor: number
  fineMinor: number
  /** Lines saved before dates existed. They count only in the whole-month view. */
  undatedCount: number
}

/** Whether HR has confirmed the employee's employment dates for the month. */
export type LivePayrollEmployment = 'confirmed' | 'unknown'

/** One employee's live earnings for the selected month or half, recalculated on every read. */
export type LivePayrollRow = AttendancePayrollReviewRow & {
  employment: LivePayrollEmployment
  /** Salary earned in the period in tetri: the fixed base share, hourly pay or both. Null while it cannot be calculated. */
  salaryMinor: number | null
  adjustments: LivePayrollAdjustments
  /** Salary plus all bonuses and premiums minus fines. Null while the salary is unknown. */
  totalMinor: number | null
  /** True when something needs HR or accountant attention before the amount can be trusted. */
  needsAttention: boolean
}

export type LivePayrollDirectory = {
  month: string
  period: AttendancePayrollPeriod
  /** The month has not ended in the company timezone, so amounts keep growing as work is recorded. */
  inProgress: boolean
  records: LivePayrollRow[]
  total: number
  pageSize: number
  /** The actor may approve, adjust or void attendance-based proposals in the employee sheet. */
  canReview: boolean
  /** The actor may see manual bonuses, premiums and fines; attendance-only reviewers cannot. */
  canReadPayroll: boolean
  /** Rate rules in force for the selected month. */
  rates: RateRules
}

/**
 * The signed-in employee's own month or half, recalculated on every read. It carries no review
 * decisions, internal notes or other employees' data; only the person's own amounts and days.
 */
export type MyLivePayroll = {
  month: string
  period: AttendancePayrollPeriod
  /** Company-local date the amounts were calculated on. */
  today: string
  inProgress: boolean
  /**
   * The month has ended, nothing waits for review and the salary is known. Until then every
   * figure is preliminary and may still change.
   */
  final: boolean
  salaryKind: 'monthly' | 'hourly' | null
  hasMixedSalaryKinds: boolean
  employment: LivePayrollEmployment | 'not_employed'
  autoRestDayBonusEnabled: boolean
  salaryMinor: number | null
  adjustments: LivePayrollAdjustments
  /** Salary plus manual bonuses and premiums minus fines; automatic fixed-salary extras stay with HR. */
  totalMinor: number | null
  /**
   * Hours worked beyond the schedule on fixed-salary days in the period (overtime past the shift
   * and work on days off), or null without fixed-salary days. Never shown as money.
   */
  extraWorkedSeconds: number | null
  /** GPS travel in the period: approved road time of hourly pay, or fixed-salary travel hours. */
  travelSeconds: number
  /** Paid working time counted for hourly pay in the period, in seconds. */
  hourlyPayableSeconds: number
  /** All recorded working time in the period, in seconds. */
  workedSeconds: number
  breakdown: AttendancePayrollBreakdown
  /** Calculated items that still wait for an HR decision in the period. */
  needsReviewCount: number
  /** Scheduled working days of the month removed from the fixed salary by approved unpaid leave. */
  unpaidLeaveDays: number
  /** Days with recorded work or earnings in the period, oldest first. */
  days: AttendancePayrollDailySummary[]
  rates: RateRules
}
