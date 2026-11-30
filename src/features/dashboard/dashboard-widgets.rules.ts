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
  baseMinor: number
  bonusMinor: number
  premiumMinor: number
  rewardsMinor: number
  fineMinor: number
  totalMinor: number
  baseRatio: number
  rewardsRatio: number
  fineRatio: number
}

/** Summarizes the latest published statement into comparable salary, reward, and fine shares. */
export function buildSalaryAdjustmentSummary(
  statement: SalaryStatement,
): SalaryAdjustmentSummary {
  const baseMinor = Math.max(0, statement.baseMinor)
  const bonusMinor = Math.max(0, statement.bonusMinor)
  const premiumMinor = Math.max(0, statement.premiumMinor)
  const rewardsMinor = bonusMinor + premiumMinor
  const fineMinor = Math.max(0, statement.fineMinor)
  const magnitude = baseMinor + rewardsMinor + fineMinor
  return {
    month: statement.month,
    baseMinor,
    bonusMinor,
    premiumMinor,
    rewardsMinor,
    fineMinor,
    totalMinor: statement.totalMinor,
    baseRatio: magnitude > 0 ? baseMinor / magnitude : 0,
    rewardsRatio: magnitude > 0 ? rewardsMinor / magnitude : 0,
    fineRatio: magnitude > 0 ? fineMinor / magnitude : 0,
  }
}
