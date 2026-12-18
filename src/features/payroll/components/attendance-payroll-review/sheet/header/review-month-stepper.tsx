import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { PayrollMonthControl } from '#/features/payroll/components/payroll-month-control'

/** Moves a `YYYY-MM` month by whole months with plain arithmetic, so no timezone can shift it. */
export function shiftPayrollMonth(month: string, delta: number): string {
  const index =
    Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + delta
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/**
 * The shared payroll month picker with previous and next arrows, laid out as a calendar title:
 * the month on the start side, the arrows together on the end side. A reviewer can step through
 * months or jump to any month without closing the sheet.
 */
export function ReviewMonthStepper({
  month,
  onChange,
  disabled,
}: {
  month: string
  onChange: (month: string) => void
  /** True while a decision saves; changing month would discard the open form. */
  disabled: boolean
}) {
  return (
    <div
      role="group"
      aria-label="თვის არჩევა"
      className="flex min-w-0 items-center gap-1.5"
    >
      <div className="min-w-0 flex-1">
        <PayrollMonthControl
          id="payroll-review-sheet-month"
          month={month}
          onChange={onChange}
          disabled={disabled}
        />
      </div>
      <Button
        type="button"
        variant="outline"
        depth="raised"
        size="icon"
        className="shrink-0 rounded-full"
        aria-label="წინა თვე"
        disabled={disabled}
        onClick={() => onChange(shiftPayrollMonth(month, -1))}
      >
        <IconChevronLeft aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="outline"
        depth="raised"
        size="icon"
        className="shrink-0 rounded-full"
        aria-label="შემდეგი თვე"
        disabled={disabled}
        onClick={() => onChange(shiftPayrollMonth(month, 1))}
      >
        <IconChevronRight aria-hidden="true" />
      </Button>
    </div>
  )
}
