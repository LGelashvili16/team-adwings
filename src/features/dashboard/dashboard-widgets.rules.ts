import type { DayOffBalanceView } from '#/features/leave/day-off-allowance.schemas'
import type { SalaryStatement } from '#/features/payroll/salary.types'

export type AllowanceMeter = {
  remaining: number
  annual: number
  capacity: number
  used: number
  extra: number
  fillRatio: number
  percent: number
}

/**
 * Computes bar fill from remaining days so every used day shrinks the filled portion.
 * Carried-over or manually raised balances above the annual limit stay full at 100% without negative usage.
 */
export function buildAllowanceMeter(
  remainingDays: number,
  annualDays: number,
): AllowanceMeter {
  const remaining = Math.max(0, remainingDays)
  const annual = Math.max(0, annualDays)
  const capacity = Math.max(annual, remaining)
  const used = Math.max(0, annual - remaining)
  const extra = Math.max(0, remaining - annual)
  const fillRatio = capacity > 0 ? Math.min(1, remaining / capacity) : 0
  return {
    remaining,
    annual,
    capacity,
    used,
    extra,
    fillRatio,
    percent: Math.round(fillRatio * 100),
  }
}

export function buildLeaveMeters(balance: DayOffBalanceView) {
  return {
    dayOff: buildAllowanceMeter(balance.remainingDays, balance.annualDays),
    vacation: buildAllowanceMeter(
      balance.vacationRemainingDays,
      balance.vacationAnnualDays,
    ),
  }
}

export type SalaryAdjustmentSummary = {
  month: string
  bonusMinor: number
  premiumMinor: number
  rewardsMinor: number
  fineMinor: number
  totalMinor: number
}

/** Summarizes the latest published statement into its total, combined rewards, and fine. */
export function buildSalaryAdjustmentSummary(
  statement: SalaryStatement,
): SalaryAdjustmentSummary {
  const bonusMinor = Math.max(0, statement.bonusMinor)
  const premiumMinor = Math.max(0, statement.premiumMinor)
  const rewardsMinor = bonusMinor + premiumMinor
  const fineMinor = Math.max(0, statement.fineMinor)
  return {
    month: statement.month,
    bonusMinor,
    premiumMinor,
    rewardsMinor,
    fineMinor,
    totalMinor: statement.totalMinor,
  }
}

/** How many recent published statements the dashboard payout chart shows. */
const salaryTrendMonths = 6

export type SalaryPayoutTrend = {
  /** Oldest to newest, each with its height relative to the largest payout shown. */
  months: Array<{ month: string; totalMinor: number; ratio: number }>
  /** Change of the latest payout against the month before it, in percent; null without a prior month. */
  changePercent: number | null
}

/**
 * Builds the payout chart from statements ordered newest first, as the salary query returns them.
 * Negative totals (fines above pay) are drawn as empty bars rather than below the axis.
 */
export function buildSalaryPayoutTrend(
  statements: ReadonlyArray<Pick<SalaryStatement, 'month' | 'totalMinor'>>,
): SalaryPayoutTrend {
  const recent = statements.slice(0, salaryTrendMonths).reverse()
  const largest = Math.max(0, ...recent.map((entry) => entry.totalMinor))
  const months = recent.map((entry) => ({
    month: entry.month,
    totalMinor: entry.totalMinor,
    ratio: largest > 0 ? Math.max(0, entry.totalMinor) / largest : 0,
  }))
  if (statements.length < 2) return { months, changePercent: null }
  const latest = statements[0].totalMinor
  const previous = statements[1].totalMinor
  const changePercent =
    previous > 0
      ? Math.round(((latest - previous) / previous) * 1000) / 10
      : null
  return { months, changePercent }
}
