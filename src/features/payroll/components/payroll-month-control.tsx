import { useState } from 'react'
import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import {
  IconCalendarMonth,
  IconChevronLeft,
  IconChevronRight,
} from '@tabler/icons-react'
import { cn } from 'cn'
import { formatGeorgianMonth } from '#/lib/date-format'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { payrollMonthSchema } from '../monthly.schemas'

const FIRST_YEAR = 2000
const LAST_YEAR = 2100
const monthIndexes = Array.from({ length: 12 }, (_, index) => index)

/** Georgian month name; noon on the 1st keeps the label stable in every timezone. */
function monthName(monthIndex: number) {
  return format(new Date(2000, monthIndex, 1, 12), 'MMMM', { locale: ka })
}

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
  const selectedYear = Number(month.slice(0, 4))
  const selectedMonth = Number(month.slice(5, 7)) - 1
  const [year, setYear] = useState(selectedYear)
  const label = placeholder ?? formatGeorgianMonth(month)

  const choose = (monthIndex: number) => {
    const selected = payrollMonthSchema.safeParse(
      `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
    )
    if (!selected.success) return
    setOpen(false)
    if (placeholder || selected.data !== month) onChange(selected.data)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Each opening starts on the selected month's year.
        if (next) setYear(selectedYear)
        setOpen(next)
      }}
    >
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
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="წინა წელი"
            disabled={year <= FIRST_YEAR}
            onClick={() => setYear((value) => value - 1)}
          >
            <IconChevronLeft aria-hidden="true" />
          </Button>
          <span
            className="text-sm font-semibold tabular-nums"
            aria-live="polite"
          >
            {year}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="შემდეგი წელი"
            disabled={
              year >= LAST_YEAR ||
              (maxMonth !== undefined && year >= Number(maxMonth.slice(0, 4)))
            }
            onClick={() => setYear((value) => value + 1)}
          >
            <IconChevronRight aria-hidden="true" />
          </Button>
        </div>
        <div
          role="group"
          aria-label={`${year} წლის თვეები`}
          className="grid grid-cols-3 gap-1.5"
        >
          {monthIndexes.map((monthIndex) => {
            const selected =
              !placeholder &&
              year === selectedYear &&
              monthIndex === selectedMonth
            const value = `${year}-${String(monthIndex + 1).padStart(2, '0')}`
            return (
              <Button
                key={monthIndex}
                type="button"
                size="sm"
                variant={selected ? 'default' : 'ghost'}
                aria-pressed={selected}
                aria-label={`${monthName(monthIndex)} ${year}`}
                className={cn('w-full', !selected && 'font-normal')}
                disabled={maxMonth !== undefined && value > maxMonth}
                onClick={() => choose(monthIndex)}
              >
                {monthName(monthIndex)}
              </Button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
