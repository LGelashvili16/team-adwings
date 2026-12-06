import { useState } from 'react'
import { IconCalendarDue, IconX } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover'
import {
  formatJobDay,
  jobCalendarDate,
  jobCalendarDateString,
  jobsToday,
} from '../jobs.dates'
import { JobCalendar } from './job-calendar'

export function JobDeadlinePicker({
  value,
  onChange,
  onBlur,
  disabled,
  invalid,
  describedBy,
  required = false,
}: {
  value: string | null
  onChange: (date: string | null) => void
  onBlur: () => void
  disabled: boolean
  invalid: boolean
  describedBy?: string
  required?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        // Moving from the trigger into its calendar is still editing the same field.
        if (!next) onBlur()
      }}
    >
      <PopoverTrigger
        id="job-deadline"
        disabled={disabled}
        aria-invalid={invalid}
        aria-required={required}
        aria-describedby={describedBy}
        aria-label={value ? `ვადა: ${formatJobDay(value)}` : 'ვადა'}
        render={
          <Button
            type="button"
            variant="outline"
            depth="raised"
            className="w-full justify-start"
          />
        }
      >
        <IconCalendarDue data-icon="inline-start" aria-hidden="true" />
        {value ? formatJobDay(value) : 'თარიღის არჩევა'}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="max-h-[min(85dvh,var(--available-height))] w-auto max-w-[calc(100vw-2rem)] gap-3 overflow-y-auto rounded-xl p-3 shadow-popover"
      >
        <PopoverHeader>
          <PopoverTitle className="text-card-title">სამუშაოს ვადა</PopoverTitle>
        </PopoverHeader>
        <JobCalendar
          mode="single"
          required={required}
          className="[--cell-size:--spacing(9)] sm:[--cell-size:--spacing(10)]"
          defaultMonth={jobCalendarDate(value || jobsToday())}
          selected={value ? jobCalendarDate(value) : undefined}
          onSelect={(date: Date | undefined) => {
            onChange(date ? jobCalendarDateString(date) : null)
            setOpen(false)
            onBlur()
          }}
        />
        {!required ? (
          <Button
            type="button"
            variant="outline"
            depth="raised"
            disabled={!value}
            onClick={() => {
              onChange(null)
              setOpen(false)
              onBlur()
            }}
          >
            <IconX data-icon="inline-start" aria-hidden="true" />
            ვადის გასუფთავება
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
