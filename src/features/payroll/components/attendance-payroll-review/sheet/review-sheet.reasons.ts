import {
  attendancePayrollFlagLabels,
  attendancePayrollKindLabels,
} from '#/features/payroll/attendance-payroll.presentation'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { bulkDecisionAction } from '#/features/payroll/attendance-payroll/decision-actions.rules'
import type { BulkDecisionChoice } from '#/features/payroll/attendance-payroll/decision-actions.rules'

/** Waiting items the reviewer may decide together for one choice. */
export type ReasonGroupChoice = {
  choice: BulkDecisionChoice
  items: AttendancePayrollItem[]
}

/**
 * Waiting items that share exactly the same reasons and kind, such as every hourly day whose
 * session the system closed automatically. A group is offered only when at least two of its
 * items can be decided together.
 */
export type ReviewReasonGroup = {
  key: string
  kindLabel: string
  /** The shared flags, or empty when the items wait without a flag. */
  reasonLabels: string[]
  /** Every waiting item of the group in date order, including ones that need their own decision. */
  items: AttendancePayrollItem[]
  choices: ReasonGroupChoice[]
}

const CHOICES: readonly BulkDecisionChoice[] = ['confirm', 'decline']

/** Smallest group worth a bulk action; a single item is decided on its own card. */
const MIN_BULK_ITEMS = 2

function groupKey(item: AttendancePayrollItem) {
  return `${item.itemKind}|${[...item.flags].sort().join(',')}`
}

/**
 * Groups the visible waiting items by kind and reason, largest group first. `canReview` hides
 * items the actor may not decide (GPS items need their own grant); the server checks again.
 */
export function groupWaitingItemsByReason(
  items: readonly AttendancePayrollItem[],
  canReview: (item: AttendancePayrollItem) => boolean,
): ReviewReasonGroup[] {
  const groups = new Map<string, ReviewReasonGroup>()
  for (const item of items) {
    if (item.reviewStatus !== 'needs_review') continue
    const key = groupKey(item)
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        kindLabel: attendancePayrollKindLabels[item.itemKind],
        reasonLabels: item.flags.map(
          (flag) => attendancePayrollFlagLabels[flag],
        ),
        items: [],
        choices: [],
      }
      groups.set(key, group)
    }
    group.items.push(item)
  }

  const offered: ReviewReasonGroup[] = []
  for (const group of groups.values()) {
    group.items.sort((a, b) => a.date.localeCompare(b.date))
    group.choices = CHOICES.map((choice) => ({
      choice,
      items: group.items.filter(
        (item) => canReview(item) && bulkDecisionAction(item, choice) !== null,
      ),
    })).filter((option) => option.items.length >= MIN_BULK_ITEMS)
    if (group.choices.length > 0) offered.push(group)
  }
  return offered.sort((a, b) => b.items.length - a.items.length)
}
