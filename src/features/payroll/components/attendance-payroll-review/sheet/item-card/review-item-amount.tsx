import { cn } from 'cn'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { ReviewItemDisplay } from './review-item.presentation'

/** Right-hand amount column: payable amount, the replaced calculation when overridden, and time. */
export function ReviewItemAmount({
  item,
  display,
}: {
  item: AttendancePayrollItem
  display: ReviewItemDisplay
}) {
  return (
    <>
      {display.amountMinor !== null ? (
        <p
          className={cn(
            'text-base font-semibold',
            display.isVoided && 'text-muted-foreground line-through',
            display.isHeldForApproval && 'text-muted-foreground',
          )}
        >
          {formatSalary({ amountMinor: display.amountMinor })}
        </p>
      ) : null}
      {display.isOverridden && item.calculatedAmountMinor !== null ? (
        <p className="text-[11px] text-muted-foreground line-through">
          {formatSalary({ amountMinor: item.calculatedAmountMinor })}
        </p>
      ) : null}
      {display.seconds !== null && display.seconds > 0 ? (
        <p className="text-xs text-muted-foreground">
          {formatWorkedTime(display.seconds)}
        </p>
      ) : null}
      {display.isHeldForApproval ? (
        <p className="text-[11px] text-muted-foreground">
          {item.itemKind === 'gps_conflict'
            ? 'ჯამში არ შედის'
            : 'დადასტურებამდე ჯამში არ შედის'}
        </p>
      ) : null}
    </>
  )
}
