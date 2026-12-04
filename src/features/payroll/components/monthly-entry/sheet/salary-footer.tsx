import type { MonthlyDetail } from '#/features/payroll/monthly.types'
import { PaymentBreakdown } from '#/features/payroll/components/payment-breakdown'
import { AttendanceSummaryCard } from './attendance-summary-card'
import { hasAttendanceHighlights } from './monthly-entry-sheet.rules'

/** Attendance calculation and paid amounts shown under the salary section. */
export function SalaryFooter({
  view,
  month,
  employeeName,
}: {
  view: MonthlyDetail
  month: string
  employeeName: string
}) {
  const summary = view.attendanceSummary
  const showAttendance = hasAttendanceHighlights(summary)
  if (!view.payments.length && !showAttendance) return null

  return (
    <div className="flex flex-col gap-3">
      {showAttendance ? (
        <AttendanceSummaryCard
          summary={summary}
          month={month}
          employeeName={employeeName}
        />
      ) : null}
      {view.payments.length ? (
        <section className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card">
          <h3 className="text-card-title">გაცემული თანხები</h3>
          <PaymentBreakdown
            payments={view.payments}
            twice={view.firstPaymentEnabled}
          />
        </section>
      ) : null}
    </div>
  )
}
