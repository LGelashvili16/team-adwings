import { IconCalendarWeek } from '@tabler/icons-react'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { formatCalendarWeekOption } from '#/features/payroll/attendance-payroll.calendar'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'

const ALL_WEEKS = 'all'

/** Parses a select value: null means "all weeks", undefined means an unrecognized value to ignore. */
function parseWeekValue(value: string | null): number | null | undefined {
  if (!value || value === ALL_WEEKS) return null
  const weekNumber = Number(value)
  return Number.isInteger(weekNumber) ? weekNumber : undefined
}

/** Pill-style select listing the month's Monday-Sunday weeks, with "all weeks" first. */
export function CalendarWeekSelect({
  weeks,
  activeWeek,
  onSelect,
  ariaLabel,
  id,
  triggerClassName,
  iconClassName = 'size-3.5 shrink-0 text-muted-foreground',
}: {
  weeks: readonly CalendarWeek[]
  activeWeek: CalendarWeek | null
  onSelect: (weekNumber: number | null) => void
  ariaLabel: string
  id?: string
  triggerClassName?: string
  iconClassName?: string
}) {
  return (
    <Select
      value={activeWeek ? String(activeWeek.weekNumber) : ALL_WEEKS}
      onValueChange={(value) => {
        const weekNumber = parseWeekValue(value)
        if (weekNumber !== undefined) onSelect(weekNumber)
      }}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        className={triggerClassName}
      >
        <IconCalendarWeek className={iconClassName} aria-hidden="true" />
        <SelectValue>
          {activeWeek ? formatCalendarWeekOption(activeWeek) : 'ყველა კვირა'}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value={ALL_WEEKS}>ყველა კვირა</SelectItem>
          {weeks.map((week) => (
            <SelectItem key={week.weekNumber} value={String(week.weekNumber)}>
              {formatCalendarWeekOption(week)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
