import { useState } from 'react'
import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import { IconCalendarEvent } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Calendar } from '#/components/ui/calendar'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { formatDateRange } from '../company-non-working-days.presentation'
import { countRangeDays } from '../company-non-working-days.rules'

export type DateRangeValue = { startDate: string; endDate: string }

const toDate = (date: string) => new Date(`${date}T00:00:00`)

/**
 * Picks one day or an inclusive range. The first click starts a new selection, which is already a
 * valid single day; a second click sets the other end, so ranges never grow from a stale start.
 * The popover stays open until the user confirms, so a range can be finished without reopening it.
 */
export function NonWorkingDateRangeInput({
  id,
  value,
  minimum,
  markedDates,
  disabled,
  invalid,
  onChange,
  onBlur,
}: {
  id: string
  value: DateRangeValue
  minimum: string
  /** Dates that are already rest days; they cannot be picked again. */
  markedDates: ReadonlySet<string>
  disabled: boolean
  invalid: boolean
  onChange: (value: DateRangeValue) => void
  onBlur: () => void
}) {
  const [open, setOpen] = useState(false)
  const [awaitingEnd, setAwaitingEnd] = useState(false)
  const dayCount = countRangeDays(value.startDate, value.endDate)

  function pick(day: Date) {
    const picked = format(day, 'yyyy-MM-dd')
    if (!awaitingEnd) {
      onChange({ startDate: picked, endDate: picked })
      setAwaitingEnd(true)
      return
    }
    onChange(
      picked < value.startDate
        ? { startDate: picked, endDate: value.startDate }
        : { startDate: value.startDate, endDate: picked },
    )
    setAwaitingEnd(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setAwaitingEnd(false)
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            depth="raised"
            className="h-control-md w-full justify-between"
          />
        }
        id={id}
        disabled={disabled}
        aria-invalid={invalid}
        aria-describedby={`${id}-hint ${id}-error`}
        onBlur={onBlur}
      >
        {formatDateRange(value.startDate, value.endDate)}
        <IconCalendarEvent
          aria-hidden="true"
          className="text-muted-foreground"
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto rounded-2xl shadow-popover"
      >
        <Calendar
          mode="range"
          locale={ka}
          selected={{
            from: toDate(value.startDate),
            to: toDate(value.endDate),
          }}
          defaultMonth={toDate(value.startDate)}
          disabled={[
            { before: toDate(minimum) },
            ...[...markedDates].map(toDate),
          ]}
          labels={{
            labelNext: () => 'შემდეგი თვე',
            labelPrevious: () => 'წინა თვე',
            labelNav: () => 'თვეების ნავიგაცია',
            labelGrid: (month) => format(month, 'MMMM yyyy', { locale: ka }),
            labelDayButton: (day) =>
              format(day, 'EEEE, d MMMM yyyy', { locale: ka }),
          }}
          onSelect={(_range, triggerDate) => pick(triggerDate)}
        />
        {/* w-0 min-w-full keeps the footer at the calendar's width as the hint changes. */}
        <div className="flex w-0 min-w-full items-center justify-between gap-3 px-1 pt-2">
          <p aria-live="polite" className="text-xs text-muted-foreground">
            {awaitingEnd ? 'აირჩიეთ ბოლო დღე' : 'აირჩიეთ პირველი დღე'}
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            depth="raised"
            onClick={() => {
              setOpen(false)
              setAwaitingEnd(false)
            }}
          >
            მზადაა
          </Button>
        </div>
      </PopoverContent>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {dayCount === 1 ? '1 დღე' : `${dayCount} დღე`}
      </p>
    </Popover>
  )
}
