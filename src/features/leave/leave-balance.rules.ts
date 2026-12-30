/**
 * Combined day-off and paid-vacation balance rule.
 *
 * The paid-vacation entitlement (24 calendar days by default) already includes
 * the employee's day-off allowance (3 by default), so the vacation pool is the
 * single authoritative total: 21 vacation-only days plus 3 day offs. The stored
 * vacation balance is that combined pool, and the day-off balance is a sub-limit
 * inside it. Approving a day off therefore debits both balances, while a
 * vacation is checked against and debited from the combined pool only.
 */
export type StoredLeaveBalance = {
  /** Employee annual day-off allowance. */
  dayOffAnnualDays: number
  /** Effective day-off sub-limit after any due yearly reset. */
  dayOffRemainingDays: number
  /** Annual combined paid-vacation entitlement, day offs included. */
  vacationAnnualDays: number
  /** Effective combined pool after any due January credit. */
  vacationRemainingDays: number
}

export type CombinedLeaveBalance = {
  /** Day offs that can still be approved: never more than the combined pool. */
  dayOffRemainingDays: number
  /** Remaining combined pool shared by vacations and day offs. */
  vacationRemainingDays: number
  /** Part of the annual vacation entitlement reserved as day offs. */
  includedDayOffDays: number
}

export function combinedLeaveBalance(
  balance: StoredLeaveBalance,
): CombinedLeaveBalance {
  const vacationRemainingDays = Math.max(0, balance.vacationRemainingDays)
  return {
    dayOffRemainingDays: Math.max(
      0,
      Math.min(balance.dayOffRemainingDays, vacationRemainingDays),
    ),
    vacationRemainingDays,
    includedDayOffDays: Math.max(
      0,
      Math.min(balance.dayOffAnnualDays, balance.vacationAnnualDays),
    ),
  }
}

export type LeaveDebit =
  | {
      ok: true
      dayOffRemainingDays: number
      vacationRemainingDays: number
    }
  | { ok: false; reason: 'day_off_exhausted' | 'combined_exhausted' }

/** One approved day off consumes one day from both the sub-limit and the combined pool. */
export function debitDayOff(balance: StoredLeaveBalance): LeaveDebit {
  if (balance.dayOffRemainingDays < 1)
    return { ok: false, reason: 'day_off_exhausted' }
  if (balance.vacationRemainingDays < 1)
    return { ok: false, reason: 'combined_exhausted' }
  return {
    ok: true,
    dayOffRemainingDays: balance.dayOffRemainingDays - 1,
    vacationRemainingDays: balance.vacationRemainingDays - 1,
  }
}

/**
 * Reverses `debitDayOff` when an approved day off is cancelled. The combined pool carries over
 * between years, so its day always returns. The day-off limit does not: `returnsLimit` is false
 * when a yearly reset has replaced it since the approval. It never grows past the annual limit
 * (for example when HR already gave the day back by hand).
 */
export function creditDayOff(
  balance: StoredLeaveBalance,
  returnsLimit: boolean,
) {
  return {
    dayOffRemainingDays: returnsLimit
      ? Math.max(
          balance.dayOffRemainingDays,
          Math.min(balance.dayOffAnnualDays, balance.dayOffRemainingDays + 1),
        )
      : balance.dayOffRemainingDays,
    vacationRemainingDays: balance.vacationRemainingDays + 1,
  }
}

/** A vacation is limited by the combined pool; remaining day offs shrink only through the cap. A negative charge returns days after an approved vacation is shortened. */
export function debitVacation(
  balance: StoredLeaveBalance,
  chargedDays: number,
): LeaveDebit {
  if (balance.vacationRemainingDays < chargedDays)
    return { ok: false, reason: 'combined_exhausted' }
  return {
    ok: true,
    dayOffRemainingDays: balance.dayOffRemainingDays,
    vacationRemainingDays: balance.vacationRemainingDays - chargedDays,
  }
}
