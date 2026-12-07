import { IconClock, IconX } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import {
  formatCalendarWeekRange,
  formatGeorgianWeekdayDate,
} from '#/features/payroll/attendance-payroll.calendar'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import { attendancePayrollPeriodLabels } from '#/features/payroll/attendance-payroll.presentation'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import { describeEarnedTotal } from '../review-sheet.summary'
import type { ReviewSheetScope } from '../review-sheet.view'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import { BandMetricGrid } from './band-metric-grid'
import { WeekDayStrip } from './week-day-strip'

function describeScope(
  scope: ReviewSheetScope,
  activeWeek: CalendarWeek | null,
  period: AttendancePayrollPeriod,
): string {
  if (scope.selectedDay)
    return formatGeorgianWeekdayDate(scope.selectedDay.date)
  if (activeWeek) {
    return `კვირა ${activeWeek.weekNumber} · ${formatCalendarWeekRange(activeWeek)}`
  }
  return attendancePayrollPeriodLabels[period]
}

export function ReviewSummaryStrip({
  scope,
  activeWeek,
  period,
  selectedDate,
  hasSalary,
  rates,
  onToggleDate,
  onClearDate,
}: {
  scope: ReviewSheetScope
  activeWeek: CalendarWeek | null
  period: AttendancePayrollPeriod
  /** Raw selected day from the filters; highlights the week strip even before the slice contains it. */
  selectedDate: string | null
  hasSalary: boolean
  rates: RateRules
  onToggleDate: (date: string) => void
  onClearDate: () => void
}) {
  const { breakdown, selectedDay, sliced } = scope
  const earnedTotal = describeEarnedTotal({
    breakdown,
    isPartialScope: activeWeek !== null || selectedDay !== null,
    activeKind: scope.activeSalaryKind,
  })

  return (
    <section
      aria-label="დარიცხვის შეჯამება"
      className="flex flex-col gap-3 border-b bg-muted/20 p-4 sm:px-6 sm:py-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              ჯამი · {describeScope(scope, activeWeek, period)}
            </span>
            {selectedDay ? (
              <button
                type="button"
                onClick={onClearDate}
                className="inline-flex items-center gap-1 rounded-full border border-input bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <IconX className="size-3" aria-hidden="true" />
                მთელი კვირა
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-baseline gap-2.5 tabular-nums">
            <span className="text-metric">{earnedTotal}</span>
            {breakdown.totalWorkedSeconds > 0 ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <IconClock className="size-3.5" aria-hidden="true" />
                {formatWorkedTime(breakdown.totalWorkedSeconds)}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {hasSalary && breakdown.scheduledShiftDays > 0 ? (
            <Badge variant="outline" className="tabular-nums">
              სრული ცვლა: {breakdown.fulfilledShiftDays}/
              {breakdown.scheduledShiftDays}
            </Badge>
          ) : null}
          {sliced.needsReviewCount > 0 ? (
            <Badge variant="yellow" className="sm:hidden">
              გადასამოწმებელია ({sliced.needsReviewCount})
            </Badge>
          ) : null}
        </div>
      </div>

      <BandMetricGrid
        breakdown={breakdown}
        gpsVisits={scope.gpsVisits}
        hasSalary={hasSalary}
        rates={rates}
        restDayPercent={
          scope.activeSalaryKind === 'monthly'
            ? rates.fixedRestDayBonusPercent
            : rates.hourlyRestDayPercent
        }
      />

      {activeWeek ? (
        <WeekDayStrip
          week={activeWeek}
          dailyByDate={scope.dailyByDate}
          selectedDate={selectedDate}
          onToggleDate={onToggleDate}
        />
      ) : null}
    </section>
  )
}
