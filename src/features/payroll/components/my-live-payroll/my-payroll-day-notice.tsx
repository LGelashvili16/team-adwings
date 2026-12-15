import { IconAlertTriangle } from '@tabler/icons-react'
import type { AttendancePayrollDailySummary } from '../../attendance-payroll.types'
import { employeeReviewReasonLabels } from '../../my-live-payroll.presentation'

/**
 * On the employee's own day card: why the day is still being checked, with a pointer to HR.
 * Automatic fixed-salary extras never reach this view, so they never appear.
 */
export function MyPayrollDayNotice({
  day,
}: {
  day: AttendancePayrollDailySummary
}) {
  if (day.needsReviewCount === 0) return null
  const flags = day.reviewFlags ?? []
  // The forgotten-session reason already explains the automatic close, so the generic one is left out.
  const reasons = flags
    .filter(
      (flag) =>
        flag !== 'incomplete_attendance' ||
        !flags.includes('forgotten_session_uncounted'),
    )
    .map((flag) => employeeReviewReasonLabels[flag])
  return (
    <div className="flex items-start gap-1.5 rounded-lg bg-badge-yellow/60 px-2.5 py-2 text-caption text-badge-yellow-foreground">
      <IconAlertTriangle
        className="mt-0.5 size-icon-xs shrink-0"
        aria-hidden="true"
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        {reasons.map((reason) => (
          <span key={reason}>{reason}</span>
        ))}
        <span>
          ამ დღის საათები და თანხა შეიძლება შეიცვალოს. კითხვის შემთხვევაში
          მიმართეთ HR-ს.
        </span>
      </div>
    </div>
  )
}
