import { cn } from 'cn'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { isCountedGpsItem } from '#/features/payroll/attendance-payroll/gps-counted.rules'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { ReviewItemDisplay } from './review-item.presentation'

/**
 * Right-hand amount column: payable amount, the replaced calculation when overridden, and time.
 * A GPS amount is muted and marked as outside the total until a reviewer approves it. An automatic
 * fixed-salary extra is a muted suggestion until HR adds it as a bonus or premium line.
 */
export function ReviewItemAmount({
  item,
  display,
}: {
  item: AttendancePayrollItem
  display: ReviewItemDisplay
}) {
  const isReference =
    (item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_travel') &&
    !isCountedGpsItem(item)
  return (
    <>
      {display.amountMinor !== null ? (
        <p
          className={cn(
            'text-card-title font-semibold',
            display.isVoided && 'text-muted-foreground line-through',
            ((display.isSuggestion && display.convertedAmountMinor === null) ||
              isReference) &&
              'text-muted-foreground',
          )}
        >
          {formatSalary({ amountMinor: display.amountMinor })}
        </p>
      ) : null}
      {display.isOverridden && item.calculatedAmountMinor !== null ? (
        <p className="text-caption line-through">
          {formatSalary({ amountMinor: item.calculatedAmountMinor })}
        </p>
      ) : null}
      {display.seconds !== null && display.seconds > 0 ? (
        <p className="text-caption">{formatWorkedTime(display.seconds)}</p>
      ) : null}
      {isReference || display.isSuggestion ? (
        <p className="text-caption max-w-36">
          {isReference
            ? 'დადასტურებამდე ჯამში არ შედის'
            : display.convertedAmountMinor !== null
              ? 'ბონუსად დამატებულია'
              : 'შემოთავაზება, ჯამში არ შედის'}
        </p>
      ) : null}
    </>
  )
}
