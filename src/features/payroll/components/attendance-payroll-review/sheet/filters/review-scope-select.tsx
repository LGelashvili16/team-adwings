import { IconCalendarWeek } from '@tabler/icons-react'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import {
  formatCalendarWeekOption,
  formatCalendarWeekRange,
} from '#/features/payroll/attendance-payroll.calendar'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import { attendancePayrollPeriodSchema } from '#/features/payroll/attendance-payroll.schemas'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import { PayrollPeriodIcon } from '../../shared/payroll-period-icon'
import { REVIEW_SHEET_SELECT_CLASS } from './review-filter-styles'

const scopeLabels: Record<AttendancePayrollPeriod, string> = {
  all: 'მთელი თვე',
  first: '1-15 რიცხვი',
  second: '16-დან ბოლომდე',
}

type ScopeValue = `period:${AttendancePayrollPeriod}` | `week:${number}`

/** Reads a select value back; undefined for anything the menu never offered. */
function parseScopeValue(
  value: string | null,
):
  | { kind: 'period'; period: AttendancePayrollPeriod }
  | { kind: 'week'; week: number }
  | undefined {
  if (!value) return undefined
  const [kind, raw] = value.split(':')
  if (kind === 'period') {
    const period = attendancePayrollPeriodSchema.safeParse(raw)
    return period.success ? { kind, period: period.data } : undefined
  }
  const week = Number(raw)
  return kind === 'week' && Number.isInteger(week) ? { kind, week } : undefined
}

/**
 * One control for the part of the month in view: the whole month, a half, or a calendar week.
 * A week replaces the half, so offering both in one menu removes the old pair of controls that
 * silently overrode each other.
 */
export function ReviewScopeSelect({
  period,
  activeWeek,
  monthWeeks,
  onSelectPeriod,
  onSelectWeek,
}: {
  period: AttendancePayrollPeriod
  activeWeek: CalendarWeek | null
  monthWeeks: readonly CalendarWeek[]
  onSelectPeriod: (period: AttendancePayrollPeriod) => void
  onSelectWeek: (week: number) => void
}) {
  const value: ScopeValue = activeWeek
    ? `week:${activeWeek.weekNumber}`
    : `period:${period}`

  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const parsed = parseScopeValue(next)
        if (parsed?.kind === 'period') onSelectPeriod(parsed.period)
        if (parsed?.kind === 'week') onSelectWeek(parsed.week)
      }}
    >
      <SelectTrigger aria-label="პერიოდი" className={REVIEW_SHEET_SELECT_CLASS}>
        {activeWeek ? (
          <IconCalendarWeek
            className="size-icon-sm shrink-0"
            aria-hidden="true"
          />
        ) : (
          <PayrollPeriodIcon
            period={period}
            className="size-icon-sm shrink-0"
          />
        )}
        <SelectValue className="truncate">
          {activeWeek
            ? `კვირა ${activeWeek.weekNumber} · ${formatCalendarWeekRange(activeWeek)}`
            : scopeLabels[period]}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>თვე</SelectLabel>
          {attendancePayrollPeriodSchema.options.map((option) => (
            <SelectItem key={option} value={`period:${option}`}>
              {scopeLabels[option]}
            </SelectItem>
          ))}
        </SelectGroup>
        <SelectSeparator />
        <SelectGroup>
          <SelectLabel>კვირა</SelectLabel>
          {monthWeeks.map((week) => (
            <SelectItem key={week.weekNumber} value={`week:${week.weekNumber}`}>
              {formatCalendarWeekOption(week)}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
