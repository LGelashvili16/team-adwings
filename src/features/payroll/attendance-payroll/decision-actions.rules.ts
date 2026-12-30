import type { PayrollAttendanceDecisionAction } from '#/db/schema/payroll/payroll-attendance.schema'
import type { AttendancePayrollItem } from '../attendance-payroll.types'
import {
  fixedExtraActions,
  isFixedExtraItemKind,
} from './held-fixed-items.rules'
import { isDecidableItemKind } from './item-kinds.rules'

/**
 * Actions a reviewer may pick for an item. Missing scheduled days, worked unpaid days and salary
 * start checks carry no money, so they can only be resolved. Automatic fixed-salary extras are paid only as a manual
 * bonus or premium line, or declined; the server enforces the same rule.
 */
export function allowedDecisionActions(
  item: Pick<AttendancePayrollItem, 'itemKind' | 'decision'>,
): readonly PayrollAttendanceDecisionAction[] {
  if (isFixedExtraItemKind(item.itemKind)) return fixedExtraActions(item)
  return item.itemKind === 'missing_scheduled_day' ||
    item.itemKind === 'worked_unpaid_day' ||
    item.itemKind === 'salary_start_check'
    ? ['resolved']
    : ['approved', 'overridden', 'voided']
}

/**
 * What a reviewer decides for several waiting items at once. `confirm` accepts each item as
 * calculated (approved, or resolved for items that carry no money); `decline` voids them, which
 * for a fixed-salary extra means it is not paid. Amount changes and conversions need one item
 * at a time, so they are never part of a bulk decision.
 */
export type BulkDecisionChoice = 'confirm' | 'decline'

/** The action a bulk choice records for one item, or null when the item needs its own decision. */
export function bulkDecisionAction(
  item: Pick<AttendancePayrollItem, 'itemKind' | 'decision' | 'reviewStatus'>,
  choice: BulkDecisionChoice,
): 'approved' | 'resolved' | 'voided' | null {
  if (item.reviewStatus !== 'needs_review') return null
  if (!isDecidableItemKind(item.itemKind)) return null
  const allowed = allowedDecisionActions(item)
  if (choice === 'decline') return allowed.includes('voided') ? 'voided' : null
  if (allowed.includes('approved')) return 'approved'
  return allowed.includes('resolved') ? 'resolved' : null
}
