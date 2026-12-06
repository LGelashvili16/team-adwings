import { describe, expect, it } from 'vitest'
import {
  combinedLeaveBalance,
  debitDayOff,
  debitVacation,
} from './leave-balance.rules'
import type { StoredLeaveBalance } from './leave-balance.rules'

const fresh: StoredLeaveBalance = {
  dayOffAnnualDays: 3,
  dayOffRemainingDays: 3,
  vacationAnnualDays: 24,
  vacationRemainingDays: 24,
}
function apply(
  balance: StoredLeaveBalance,
  debit: ReturnType<typeof debitDayOff>,
): StoredLeaveBalance {
  if (!debit.ok) throw new Error(debit.reason)
  return {
    ...balance,
    dayOffRemainingDays: debit.dayOffRemainingDays,
    vacationRemainingDays: debit.vacationRemainingDays,
  }
}

describe('combined day-off and vacation balance', () => {
  it('shows 3 of 3 day offs inside 24 of 24 vacation days without usage', () => {
    expect(combinedLeaveBalance(fresh)).toEqual({
      dayOffRemainingDays: 3,
      vacationRemainingDays: 24,
      includedDayOffDays: 3,
    })
  })

  it('debits a used day off from both balances', () => {
    const afterOne = apply(fresh, debitDayOff(fresh))
    expect(combinedLeaveBalance(afterOne)).toMatchObject({
      dayOffRemainingDays: 2,
      vacationRemainingDays: 23,
    })
    const afterTwo = apply(afterOne, debitDayOff(afterOne))
    const afterThree = apply(afterTwo, debitDayOff(afterTwo))
    expect(combinedLeaveBalance(afterThree)).toMatchObject({
      dayOffRemainingDays: 0,
      vacationRemainingDays: 21,
    })
  })

  it('keeps day offs while vacation uses only the vacation-only share', () => {
    const afterVacation = apply(fresh, debitVacation(fresh, 21))
    expect(combinedLeaveBalance(afterVacation)).toMatchObject({
      dayOffRemainingDays: 3,
      vacationRemainingDays: 3,
    })
  })

  it('caps day offs by the combined pool when both are used', () => {
    const afterDayOff = apply(fresh, debitDayOff(fresh))
    const afterVacation = apply(afterDayOff, debitVacation(afterDayOff, 22))
    expect(combinedLeaveBalance(afterVacation)).toMatchObject({
      dayOffRemainingDays: 1,
      vacationRemainingDays: 1,
    })
    // A vacation longer than the combined remainder is rejected.
    expect(debitVacation(afterDayOff, 24)).toEqual({
      ok: false,
      reason: 'combined_exhausted',
    })
  })

  it('rejects further leave once a balance is exhausted', () => {
    const noDayOffs = {
      ...fresh,
      dayOffRemainingDays: 0,
      vacationRemainingDays: 21,
    }
    expect(debitDayOff(noDayOffs)).toEqual({
      ok: false,
      reason: 'day_off_exhausted',
    })
    const noPool = apply(fresh, debitVacation(fresh, 24))
    expect(combinedLeaveBalance(noPool)).toMatchObject({
      dayOffRemainingDays: 0,
      vacationRemainingDays: 0,
    })
    expect(debitDayOff(noPool)).toEqual({
      ok: false,
      reason: 'combined_exhausted',
    })
    expect(debitVacation(noPool, 1)).toEqual({
      ok: false,
      reason: 'combined_exhausted',
    })
    expect(debitVacation(noPool, 0).ok).toBe(true)
  })

  it('never reports more included day offs than the vacation total', () => {
    expect(
      combinedLeaveBalance({ ...fresh, dayOffAnnualDays: 30 })
        .includedDayOffDays,
    ).toBe(24)
  })
})
