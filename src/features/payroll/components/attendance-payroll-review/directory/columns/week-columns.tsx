import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { Badge } from '#/components/ui/badge'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import {
  GEORGIAN_WEEKDAYS_SHORT,
  formatCalendarWeekRange,
  formatGeorgianDayMonthShort,
} from '#/features/payroll/attendance-payroll.calendar'
import type {
  CalendarWeek,
  CalendarWeekDay,
} from '#/features/payroll/attendance-payroll.calendar'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollReviewRow,
} from '#/features/payroll/attendance-payroll.types'
import { WeeklyDayBreakdownPopover } from '../../../attendance-payroll-day-breakdown'
import { AmountCell, CellNote, TwoLineHeader } from './column-cells'
import { reviewColumnHelper } from './review-columns.types'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import type { OpenEmployeeSheet } from './review-columns.types'

function DayStatus({
  row,
  day,
  rates,
  onOpen,
}: {
  row: AttendancePayrollReviewRow
  day: AttendancePayrollDailySummary
  rates: RateRules
  onOpen: OpenEmployeeSheet
}) {
  if (day.totalWorkedSeconds > 0) {
    return (
      <WeeklyDayBreakdownPopover
        employeeName={row.employeeName}
        salaryKind={
          day.salaryKind !== undefined ? day.salaryKind : row.salaryKind
        }
        day={day}
        rates={rates}
        onOpenSheetForDate={(date) => onOpen(row, undefined, date)}
      />
    )
  }
  if (day.hasMissingAttendance) {
    return (
      <Badge variant="yellow" className="w-fit">
        გამოუცხ.
      </Badge>
    )
  }
  return <CellNote>{day.scheduleKind === 'day_off' ? 'დასვ.' : '-'}</CellNote>
}

function DayGpsMarker({ day }: { day: AttendancePayrollDailySummary }) {
  if (!day.hasGps) return null
  return (
    <div className="flex flex-wrap items-center gap-1">
      {day.gpsVisits && day.gpsVisits.length > 0 ? (
        <GpsZoneVisitsPopover
          visits={day.gpsVisits}
          compact
          align="end"
          className="h-5 px-1.5 text-[11px]"
        />
      ) : (
        <span className="text-[11px] font-medium text-badge-purple-foreground">
          GPS
        </span>
      )}
    </div>
  )
}

function WeekDayCell({
  row,
  slot,
  rates,
  onOpen,
}: {
  row: AttendancePayrollReviewRow
  slot: CalendarWeekDay
  rates: RateRules
  onOpen: OpenEmployeeSheet
}) {
  if (!slot.date) {
    return (
      <span
        className="text-xs text-muted-foreground/50"
        aria-label="თვის მიღმა"
      >
        ·
      </span>
    )
  }
  const day = row.days?.find((entry) => entry.date === slot.date)
  if (!day) return <CellNote>-</CellNote>
  return (
    <div className="flex min-w-16 flex-col gap-0.5 tabular-nums">
      <DayStatus row={row} day={day} rates={rates} onOpen={onOpen} />
      <DayGpsMarker day={day} />
    </div>
  )
}

/** Monday-Sunday day columns and a week total for the selected calendar week. */
export function buildWeekColumns({
  week,
  rates,
  onOpen,
}: {
  week: CalendarWeek
  rates: RateRules
  onOpen: OpenEmployeeSheet
}) {
  const dayColumns = week.days.map((slot) =>
    reviewColumnHelper.display({
      id: `day-${slot.weekdayIndex}`,
      header: () => (
        <TwoLineHeader
          title={GEORGIAN_WEEKDAYS_SHORT[slot.weekdayIndex]}
          subtitle={slot.date ? formatGeorgianDayMonthShort(slot.date) : '-'}
          mutedTitle={slot.weekdayIndex >= 5}
        />
      ),
      cell: ({ row }) => (
        <WeekDayCell
          row={row.original}
          slot={slot}
          rates={rates}
          onOpen={onOpen}
        />
      ),
    }),
  )

  return [
    ...dayColumns,
    reviewColumnHelper.display({
      id: 'weekTotal',
      header: () => (
        <TwoLineHeader
          title="კვირის ჯამი"
          subtitle={formatCalendarWeekRange(week)}
        />
      ),
      cell: ({ row: { original: row } }) => {
        const { breakdown } = row
        return (
          <AmountCell
            amountMinor={breakdown.totalEarnedMinor}
            seconds={0}
            emphasis="semibold"
            emptyLabel={
              row.salaryKind === 'monthly' ? 'ფიქს. ტარიფი' : undefined
            }
            className="min-w-24"
          >
            {breakdown.totalWorkedSeconds > 0 ? (
              <span className="text-xs font-medium text-muted-foreground">
                {formatWorkedTime(breakdown.totalWorkedSeconds)}
              </span>
            ) : null}
            {row.salaryKind !== null && breakdown.scheduledShiftDays > 0 ? (
              <CellNote>
                სრული ცვლა: {breakdown.fulfilledShiftDays}/
                {breakdown.scheduledShiftDays}
              </CellNote>
            ) : null}
          </AmountCell>
        )
      },
    }),
  ]
}
