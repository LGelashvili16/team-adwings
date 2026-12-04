import { useEffect, useId, useState } from 'react'
import { useForm } from '@tanstack/react-form'
import { addDays, addMonths, format } from 'date-fns'
import { ka } from 'date-fns/locale'
import {
  IconCalendar,
  IconChevronLeft,
  IconChevronRight,
} from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { Calendar } from '#/components/ui/calendar'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import { attendanceDayFormSchema } from '../company-attendance.schemas'
import { attendanceWeek } from '../attendance.rules'

const civilDate = (value: string) => new Date(`${value}T12:00:00`)

/** Civil dates are supplied by the server; browser-local "today" must not choose the work date. */
export function AttendanceDayPicker({
  date,
  today,
  onChange,
  weekly = false,
  monthly = false,
}: {
  date: string
  today: string
  onChange: (date: string) => void
  weekly?: boolean
  monthly?: boolean
}) {
  const week = attendanceWeek(date)
  const periodDate = (value: string) =>
    monthly
      ? `${value.slice(0, 7)}-01`
      : weekly
        ? attendanceWeek(value).start
        : value
  const step = weekly ? 7 : 1
  const anchor = periodDate(date)
  const currentAnchor = periodDate(today)
  const shift = (direction: number) =>
    format(
      monthly
        ? addMonths(civilDate(anchor), direction)
        : addDays(civilDate(anchor), direction * step),
      'yyyy-MM-dd',
    )
  const id = useId()
  const [open, setOpen] = useState(false)
  const form = useForm({
    defaultValues: { date },
    validators: {
      onChange: attendanceDayFormSchema,
      onSubmit: attendanceDayFormSchema,
    },
    onSubmit: ({ value }) => onChange(value.date),
  })
  useEffect(() => {
    form.reset({ date })
  }, [date, form])
  function select(value: string) {
    const selected = periodDate(value)
    form.setFieldValue(
      'date',
      selected < '2000-01-01' ? '2000-01-01' : selected,
    )
    void form.handleSubmit()
    setOpen(false)
  }
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="flex w-full flex-col gap-control-gap sm:w-auto sm:flex-row sm:flex-wrap sm:items-center"
    >
      <div className="flex w-full items-center gap-control-gap sm:w-auto">
        <Button
          type="button"
          variant="outline"
          depth="raised"
          size="icon"
          aria-label={monthly ? 'წინა თვე' : weekly ? 'წინა კვირა' : 'წინა დღე'}
          disabled={anchor <= '2000-01-01'}
          onClick={() => select(shift(-1))}
        >
          <IconChevronLeft aria-hidden="true" />
        </Button>
        <form.Field name="date">
          {(field) => (
            <Field
              data-invalid={!field.state.meta.isValid}
              className="min-w-0 flex-1 sm:w-auto sm:flex-none"
            >
              <FieldLabel htmlFor={id} className="sr-only">
                სამუშაო დღე
              </FieldLabel>
              <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger
                  id={id}
                  aria-label={
                    monthly
                      ? 'სამუშაო თვის არჩევა'
                      : weekly
                        ? 'სამუშაო კვირის არჩევა'
                        : 'სამუშაო დღის არჩევა'
                  }
                  aria-invalid={!field.state.meta.isValid}
                  aria-describedby={`${id}-error`}
                  render={
                    <Button
                      type="button"
                      variant="outline"
                      depth="raised"
                      className="h-control-md w-full min-w-0 tabular-nums sm:w-auto"
                    />
                  }
                >
                  <IconCalendar data-icon="inline-start" aria-hidden="true" />
                  <span className="truncate">
                    {monthly
                      ? format(civilDate(anchor), 'LLL yyyy', { locale: ka })
                      : weekly
                        ? `${format(civilDate(week.start), 'd MMM yyyy', { locale: ka })} - ${format(civilDate(week.end), 'd MMM yyyy', { locale: ka })}`
                        : format(civilDate(date), 'd MMM yyyy', { locale: ka })}
                  </span>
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
                    selected={civilDate(date)}
                    defaultMonth={civilDate(date)}
                    today={civilDate(today)}
                    startMonth={new Date(2000, 0, 1)}
                    endMonth={civilDate(today)}
                    disabled={[
                      { before: new Date(2000, 0, 1) },
                      { after: civilDate(today) },
                    ]}
                    formatters={{
                      formatCaption: (day) =>
                        format(day, 'LLLL yyyy', { locale: ka }),
                      formatWeekdayName: (day) =>
                        format(day, 'EEEEEE', { locale: ka }),
                    }}
                    labels={{
                      labelNext: () => 'შემდეგი თვე',
                      labelPrevious: () => 'წინა თვე',
                      labelNav: () => 'თვეების ნავიგაცია',
                      labelGrid: (day) =>
                        format(day, 'LLLL yyyy', { locale: ka }),
                      labelDayButton: (day) =>
                        format(day, 'EEEE, d MMMM yyyy', { locale: ka }),
                    }}
                    onSelect={(day) => {
                      if (day) select(format(day, 'yyyy-MM-dd'))
                    }}
                  />
                </PopoverContent>
              </Popover>
              <FieldError
                id={`${id}-error`}
                errors={field.state.meta.errors}
              />
            </Field>
          )}
        </form.Field>
        <Button
          type="button"
          variant="outline"
          depth="raised"
          size="icon"
          aria-label={
            monthly ? 'შემდეგი თვე' : weekly ? 'შემდეგი კვირა' : 'შემდეგი დღე'
          }
          disabled={anchor >= currentAnchor}
          onClick={() => select(shift(1))}
        >
          <IconChevronRight aria-hidden="true" />
        </Button>
      </div>
      <Button
        type="button"
        variant="outline"
        depth="raised"
        className="w-full sm:w-auto"
        disabled={anchor === currentAnchor}
        onClick={() => select(today)}
      >
        {monthly ? 'მიმდინარე თვე' : weekly ? 'მიმდინარე კვირა' : 'დღეს'}
      </Button>
    </form>
  )
}
