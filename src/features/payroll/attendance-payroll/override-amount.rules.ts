import type { AttendancePayrollItem } from '../attendance-payroll.types'

/** Upper bound of a decision amount in tetri, matching the decision schemas. */
const MAX_OVERRIDE_AMOUNT_MINOR = 100000000

/**
 * Amount HR can apply when correcting an item's hours. It scales the calculated amount by the
 * new time, which keeps the item's band mix (for example 1.0x daytime with +10% evening): the
 * form cannot know which band the added or removed hours belong to. Items whose pay does not
 * depend on hours (missing days, per-day rest-day bonuses) or that have no calculated time
 * return null, so no recalculation is offered.
 */
export function amountForOverrideSeconds(
  item: Pick<
    AttendancePayrollItem,
    'itemKind' | 'calculatedSeconds' | 'calculatedAmountMinor' | 'formula'
  >,
  seconds: number,
): number | null {
  if (
    item.itemKind === 'missing_scheduled_day' ||
    item.itemKind === 'worked_unpaid_day' ||
    item.itemKind === 'salary_start_check'
  )
    return null
  if (
    item.itemKind === 'fixed_rest_day_bonus' &&
    item.formula.restDayBasis !== 'hour'
  ) {
    return null
  }
  if (
    !item.calculatedSeconds ||
    item.calculatedAmountMinor === null ||
    item.calculatedAmountMinor <= 0
  ) {
    return null
  }
  const amount = Math.round(
    (item.calculatedAmountMinor * seconds) / item.calculatedSeconds,
  )
  return Math.min(amount, MAX_OVERRIDE_AMOUNT_MINOR)
}
