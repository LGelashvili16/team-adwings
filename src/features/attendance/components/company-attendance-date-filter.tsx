import { useState } from 'react'
import { addDays, format } from 'date-fns'
import { ka } from 'date-fns/locale'
import { IconCalendar } from '@tabler/icons-react'
import { cn } from 'cn'
import { Button } from '#/components/ui/button'
import { Calendar } from '#/components/ui/calendar'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'

const civilDate = (value: string) => new Date(`${value}T12:00:00`)

/** Server-supplied `today` prevents browser-local timezones from shifting the company work date. */
export function CompanyAttendanceDateFilter({
  date,
  today,
  onChange,
  className,
}: {
  date?: string
  today?: string
  onChange: (date: string | undefined) => void
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const activeDate = date ?? today
  const isToday = !date || (today !== undefined && date === today)
  const yesterday = today
    ? format(addDays(civilDate(today), -1), 'yyyy-MM-dd')
    : undefined

  function selectDate(next: string | undefined) {
    onChange(next && today && next === today ? undefined : next)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label="დღის ფილტრი"
        disabled={!activeDate}
        render={
          <Button
            type="button"
            variant="outline"
            depth="raised"
            className={cn(
              'h-control-md w-full justify-start rounded-full border-input bg-white px-3 text-xs font-normal tabular-nums shadow-none md:w-auto md:min-w-36 md:text-sm dark:bg-input/30 dark:shadow-control-raised dark:hover:bg-input/50 dark:active:shadow-control-pressed',
              className,
            )}
          />
        }
      >
        <IconCalendar data-icon="inline-start" aria-hidden="true" />
        {isToday || !date
          ? 'დღეს'
          : format(civilDate(date), 'd MMM yyyy', { locale: ka })}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 rounded-2xl p-0 shadow-popover"
      >
        <Calendar
          mode="single"
          weekStartsOn={1}
          locale={ka}
          className="w-full"
          selected={activeDate ? civilDate(activeDate) : undefined}
          defaultMonth={activeDate ? civilDate(activeDate) : undefined}
          today={today ? civilDate(today) : undefined}
          startMonth={new Date(2000, 0, 1)}
          endMonth={today ? civilDate(today) : undefined}
          disabled={
            today
              ? [{ before: new Date(2000, 0, 1) }, { after: civilDate(today) }]
              : [{ before: new Date(2000, 0, 1) }]
          }
          formatters={{
            formatCaption: (day) => format(day, 'LLLL yyyy', { locale: ka }),
            formatWeekdayName: (day) => format(day, 'EEEEEE', { locale: ka }),
          }}
          labels={{
            labelNext: () => 'შემდეგი თვე',
            labelPrevious: () => 'წინა თვე',
            labelNav: () => 'თვეების ნავიგაცია',
            labelGrid: (day) => format(day, 'LLLL yyyy', { locale: ka }),
            labelDayButton: (day) =>
              format(day, 'EEEE, d MMMM yyyy', { locale: ka }),
          }}
          onSelect={(day) => {
            if (day) selectDate(format(day, 'yyyy-MM-dd'))
          }}
        />
        {today ? (
          <div className="flex items-center justify-between gap-2 border-t p-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              depth="raised"
              disabled={!yesterday || date === yesterday}
              onClick={() => selectDate(yesterday)}
            >
              გუშინ
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              depth="raised"
              disabled={isToday}
              onClick={() => selectDate(undefined)}
            >
              დღეს
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
