import type {
  MonthlyDetail,
  PayStageWindow,
} from '#/features/payroll/monthly.types'

type AttendanceSummary = NonNullable<MonthlyDetail['attendanceSummary']>

/**
 * A gross salary agreement predates net payroll: it must be replaced by a net
 * amount before the open month can be edited or paid.
 */
export function hasLegacySalary(view: MonthlyDetail): boolean {
  return !view.closed && view.source?.salary.amountBasis === 'gross'
}

/**
 * The salary source the form may edit, or null when the record is read-only:
 * no edit permission, a closed month, a legacy agreement, no source, or the
 * actor's own record (nobody edits their own pay).
 */
export function editableSource({
  view,
  canEdit,
  actorId,
  userId,
}: {
  view: MonthlyDetail
  canEdit: boolean
  actorId: string
  userId: string
}): MonthlyDetail['source'] {
  if (!canEdit || view.closed || hasLegacySalary(view) || actorId === userId) {
    return null
  }
  return view.source
}

/**
 * Salary stages that can still be paid. Adjustments are paid separately, and
 * the first half cannot be paid once the salary stage was paid.
 */
export function unpaidSalaryWindows(view: MonthlyDetail): PayStageWindow[] {
  const paidStages = new Set(view.payments.map(({ stage }) => stage))
  return view.paymentWindows.filter(
    ({ stage }) =>
      stage !== 'adjustments' &&
      !paidStages.has(stage) &&
      !(stage === 'first' && paidStages.has('salary')),
  )
}

/** Base salary calculated from attendance when the month mixes fixed and hourly pay. */
export function mixedCalculatedBaseMinor(
  summary: MonthlyDetail['attendanceSummary'],
): number | null {
  return summary?.fixedProrationComplete
    ? summary.proratedFixedMinor + summary.hourlyCalculatedMinor
    : null
}

/** Whether the attendance calculation has anything worth showing in the sheet. */
export function hasAttendanceHighlights(
  summary: MonthlyDetail['attendanceSummary'],
): summary is AttendanceSummary {
  return (
    !!summary &&
    (summary.hasMixedSalaryKinds ||
      summary.autoBonusMinor > 0 ||
      summary.hourlyCalculatedMinor > 0 ||
      summary.salaryNeedsReviewCount > 0 ||
      summary.adjustmentsNeedsReviewCount > 0)
  )
}

/** Only an unpaid draft of another employee in an open month can be removed. */
export function canRemoveEntry({
  view,
  canEdit,
  actorId,
  userId,
}: {
  view: MonthlyDetail
  canEdit: boolean
  actorId: string
  userId: string
}): boolean {
  return (
    canEdit &&
    !view.closed &&
    !view.payments.length &&
    actorId !== userId &&
    view.current?.status === 'draft'
  )
}
