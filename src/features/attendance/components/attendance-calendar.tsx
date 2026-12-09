import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import type { PropsBase } from 'react-day-picker'
import { Calendar } from '#/components/ui/calendar'
import { attendanceWeek } from '../attendance.rules'

const civilDate = (value: string) => new Date(`${value}T12:00:00`)
const FIRST_DAY = new Date(2000, 0, 1)

/**
 * Georgian attendance calendar bounded by the company-local `today`. In week mode a click on any
 * day chooses its whole Monday-Sunday week: the selected week shows as a range and hovering or
 * focusing a day highlights the week it would choose.
 */
export function AttendanceCalendar({
  date,
  today,
  week = false,
  onSelect,
}: {
  date: string
  today: string
  week?: boolean
  /** Receives the clicked civil date; the caller maps it to its period. */
  onSelect: (date: string) => void
}) {
  const selectedWeek = attendanceWeek(date)
  const shared: PropsBase = {
    weekStartsOn: 1,
    locale: ka,
    className: 'w-full',
    defaultMonth: civilDate(date),
    today: civilDate(today),
    startMonth: FIRST_DAY,
    endMonth: civilDate(today),
    disabled: [{ before: FIRST_DAY }, { after: civilDate(today) }],
    formatters: {
      formatCaption: (day: Date) => format(day, 'LLLL yyyy', { locale: ka }),
      formatWeekdayName: (day: Date) => format(day, 'EEEEEE', { locale: ka }),
    },
    labels: {
      labelNext: () => 'შემდეგი თვე',
      labelPrevious: () => 'წინა თვე',
      labelNav: () => 'თვეების ნავიგაცია',
      labelGrid: (day: Date) => format(day, 'LLLL yyyy', { locale: ka }),
      labelDayButton: (day: Date) =>
        format(day, 'EEEE, d MMMM yyyy', { locale: ka }),
    },
  }
  if (!week)
    return (
      <Calendar
        {...shared}
        mode="single"
        selected={civilDate(date)}
        onSelect={(day) => {
          if (day) onSelect(format(day, 'yyyy-MM-dd'))
        }}
      />
    )
  return (
    <Calendar
      {...shared}
      mode="range"
      selected={{
        from: civilDate(selectedWeek.start),
        to: civilDate(selectedWeek.end),
      }}
      // react-day-picker would grow or shrink the range; a click always picks its whole week.
      onSelect={(_range, day) => onSelect(format(day, 'yyyy-MM-dd'))}
      // Each grid row is one Monday-Sunday week (`weekStartsOn: 1`), so the row itself previews
      // the week a hovered or keyboard-focused enabled day would choose. Pure CSS keeps the
      // calendar from re-rendering, and remounting its day buttons, on every pointer move.
      classNames={{
        week: 'mt-2 flex w-full rounded-(--cell-radius) transition-colors duration-(--duration-normal) motion-reduce:transition-none has-[button:enabled:hover]:bg-primary/15 has-[button:enabled:focus-visible]:bg-primary/15',
      }}
    />
  )
}
