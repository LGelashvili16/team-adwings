import { IconCalculator } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { attendancePayrollDecisionFormSchema } from '#/features/payroll/attendance-payroll.schemas'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { amountForOverrideSeconds } from '#/features/payroll/attendance-payroll/override-amount.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'
import {
  salaryAmountInput,
  salaryToMinor,
} from '#/features/payroll/salary.schemas'
import { hoursToSeconds } from '../hooks/use-attendance-payroll-decision'

/**
 * Shows what the corrected hours would pay and fills the amount on request. The amount stays a
 * separate field because HR may also settle on a figure that no hour count explains.
 */
export function OverrideRecalculation({
  item,
  hours,
  amount,
  onApply,
}: {
  item: AttendancePayrollItem
  /** Current text of the hours field. */
  hours: string
  /** Current text of the amount field. */
  amount: string
  onApply: (amount: string) => void
}) {
  const parsedHours =
    attendancePayrollDecisionFormSchema.shape.overrideHours.safeParse(hours)
  if (!parsedHours.success || parsedHours.data === '') return null
  // The hours field shows time rounded to hundredths of an hour. While it still shows the
  // calculated time, price the exact seconds so an untouched form suggests the calculated amount.
  const enteredSeconds = hoursToSeconds(parsedHours.data)
  const seconds =
    item.calculatedSeconds !== null &&
    Math.round(item.calculatedSeconds / 36) === Math.round(enteredSeconds / 36)
      ? item.calculatedSeconds
      : enteredSeconds
  const suggestedMinor = amountForOverrideSeconds(item, seconds)
  if (suggestedMinor === null) return null

  const amountParsed =
    attendancePayrollDecisionFormSchema.shape.overrideAmount.safeParse(amount)
  const alreadyApplied =
    amountParsed.success &&
    amountParsed.data !== '' &&
    salaryToMinor(amountParsed.data) === suggestedMinor

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 sm:col-span-2">
      <p className="text-caption tabular-nums">
        საათებით გამოთვლილი თანხა:{' '}
        <span className="font-semibold text-foreground">
          {formatSalary({ amountMinor: suggestedMinor })}
        </span>
      </p>
      <Button
        type="button"
        size="xs"
        variant="outline"
        depth="raised"
        disabled={alreadyApplied}
        onClick={() => onApply(salaryAmountInput(suggestedMinor))}
      >
        <IconCalculator data-icon="inline-start" aria-hidden="true" />
        {alreadyApplied ? 'თანხა გადათვლილია' : 'თანხის გადათვლა'}
      </Button>
    </div>
  )
}
