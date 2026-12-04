import { useState } from 'react'
import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import { IconCalendar } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Calendar } from '#/components/ui/calendar'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatTimesheetMonth } from '../timesheets.rules'
import { timesheetMonthSchema } from '../timesheets.schemas'
import type { TimesheetResult, TimesheetSearch } from '../timesheets.types'

const shortWeekdays = ['კვ', 'ორ', 'სა', 'ოთ', 'ხუ', 'პა', 'შა'] as const

export function CompanyTimesheetPeriod({
  month,
  onChange,
  search,
}: {
  month?: string
  search: TimesheetSearch
  onChange: (search: TimesheetSearch, replace?: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const selected = month ? new Date(`${month}-01T12:00:00`) : undefined
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={!month}
        aria-label="თვის არჩევა"
        render={
          <Button
            type="button"
            variant="outline"
            depth="raised"
            className="h-control-md w-full justify-start rounded-full px-3 text-xs font-normal md:w-auto md:text-sm"
          />
        }
      >
        <IconCalendar
          data-icon="inline-start"
          className="size-icon-sm md:size-icon-md"
          aria-hidden="true"
        />
        {month ? formatTimesheetMonth(month) : 'თვე იტვირთება'}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 rounded-xl p-0 shadow-popover"
      >
        <Calendar
          className="w-full"
          classNames={{ root: 'w-full' }}
          mode="single"
          weekStartsOn={1}
          locale={ka}
          selected={selected}
          defaultMonth={selected}
          startMonth={new Date(2000, 0, 1)}
          endMonth={new Date(2100, 11, 31)}
          disabled={[
            { before: new Date(2000, 0, 1) },
            { after: new Date(2100, 11, 31) },
          ]}
          formatters={{
            formatCaption: (date) => format(date, 'LLLL yyyy', { locale: ka }),
            formatWeekdayName: (date) => shortWeekdays[date.getDay()] ?? '',
          }}
          labels={{
            labelNext: () => 'შემდეგი თვე',
            labelPrevious: () => 'წინა თვე',
            labelNav: () => 'თვეების ნავიგაცია',
            labelGrid: (date) => format(date, 'LLLL yyyy', { locale: ka }),
            labelWeekday: (date) => format(date, 'EEEE', { locale: ka }),
            labelDayButton: (date) =>
              format(date, 'EEEE, d MMMM yyyy', { locale: ka }),
          }}
          onSelect={(day) => {
            if (!day) return
            const parsed = timesheetMonthSchema.safeParse(
              format(day, 'yyyy-MM'),
            )
            if (!parsed.success) return
            onChange({ ...search, month: parsed.data, page: 0 })
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
export function CompanyTimesheetSummary({
  totals,
}: {
  totals: TimesheetResult['totals']
}) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border shadow-card xl:grid-cols-4">
      {[
        ['აღრიცხული დრო', formatWorkedTime(totals.seconds)],
        ['დღის ჩანაწერები', String(totals.days)],
        [
          'დამტკიცებული დამატებითი დრო',
          formatWorkedTime(totals.approvedOutsideSeconds),
        ],
        ['განხილვის მოლოდინში', String(totals.pending)],
      ].map(([label, value]) => (
        <div
          key={label}
          className="flex flex-col justify-between gap-1.5 bg-card p-3.5 md:gap-2 md:p-5"
        >
          <dt className="text-caption md:text-sm">{label}</dt>
          <dd className="text-lg font-semibold tracking-tight tabular-nums md:text-2xl">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
