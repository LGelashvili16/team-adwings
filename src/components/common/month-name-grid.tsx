import { useState } from 'react'
import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react'
import { cn } from 'cn'
import { Button } from '#/components/ui/button'

const FIRST_YEAR = 2000
const LAST_YEAR = 2100
const monthIndexes = Array.from({ length: 12 }, (_, index) => index)

/** Georgian month name; noon on the 1st keeps the label stable in every timezone. */
function monthName(monthIndex: number) {
  return format(new Date(2000, monthIndex, 1, 12), 'MMMM', { locale: ka })
}

/**
 * Shared month-name picker body: year arrows over a three-column grid of Georgian month names,
 * without a day grid. Render it inside a popover; it starts on the selected month's year each
 * time it mounts, so closing and reopening the popover returns to that year.
 */
export function MonthNameGrid({
  month,
  onSelect,
  maxMonth,
  showSelected = true,
}: {
  /** Selected `YYYY-MM`. */
  month: string
  /** Receives the chosen `YYYY-MM`. */
  onSelect: (month: string) => void
  /** Latest selectable `YYYY-MM`; later months and years are disabled. */
  maxMonth?: string
  /** False while a placeholder stands in for an empty value. */
  showSelected?: boolean
}) {
  const selectedYear = Number(month.slice(0, 4))
  const selectedMonth = Number(month.slice(5, 7)) - 1
  const [year, setYear] = useState(selectedYear)
  return (
    <>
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
        <span className="text-sm font-semibold tabular-nums" aria-live="polite">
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
            showSelected &&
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
              onClick={() => onSelect(value)}
            >
              {monthName(monthIndex)}
            </Button>
          )
        })}
      </div>
    </>
  )
}
