import { useState } from 'react'
import { IconCalendarMonth } from '@tabler/icons-react'
import { formatGeorgianMonth } from '#/lib/date-format'
import { MonthNameGrid } from '#/components/common/month-name-grid'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { payrollMonthSchema } from '../monthly.schemas'

/**
 * Payroll is earned per calendar month, so the picker offers a year and its twelve month names
 * instead of a day grid. Choosing a month applies it immediately.
 */
export function PayrollMonthControl({
  month,
  onChange,
  placeholder,
  id = 'payroll-month',
  invalid = false,
  required = false,
  maxMonth,
  disabled = false,
}: {
  month: string
  onChange: (value: string) => void
  placeholder?: string
  id?: string
  invalid?: boolean
  required?: boolean
  /** Latest selectable `YYYY-MM`; later months are disabled. */
  maxMonth?: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const label = placeholder ?? formatGeorgianMonth(month)

  const choose = (value: string) => {
    const selected = payrollMonthSchema.safeParse(value)
    if (!selected.success) return
    setOpen(false)
    if (placeholder || selected.data !== month) onChange(selected.data)
  }

  return (
    // The grid mounts with each opening, so it starts on the selected month's year.
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        aria-label={`სახელფასო თვე: ${label}`}
        aria-description={required ? 'სავალდებულო ველი' : undefined}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        disabled={disabled}
        render={
          <Button
            type="button"
            variant="outline"
            depth="raised"
            className="h-control-md w-full justify-start rounded-full px-3 text-xs font-normal md:w-auto md:text-sm"
          />
        }
      >
        <IconCalendarMonth
          aria-hidden="true"
          data-icon="inline-start"
          className="size-icon-sm md:size-icon-md"
        />
        {label}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-72 max-w-[calc(100vw-2rem)] gap-control-gap rounded-xl p-2.5 shadow-popover"
      >
        <MonthNameGrid
          month={month}
          showSelected={!placeholder}
          maxMonth={maxMonth}
          onSelect={choose}
        />
      </PopoverContent>
    </Popover>
  )
}
