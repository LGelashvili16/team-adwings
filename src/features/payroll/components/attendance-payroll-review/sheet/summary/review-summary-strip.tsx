import type { ReactNode } from 'react'
import { IconCircleCheck, IconClock, IconX } from '@tabler/icons-react'
import { cn } from 'cn'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import {
  formatCalendarWeekRange,
  formatGeorgianWeekdayDate,
} from '#/features/payroll/attendance-payroll.calendar'
import type { CalendarWeek } from '#/features/payroll/attendance-payroll.calendar'
import { attendancePayrollPeriodLabels } from '#/features/payroll/attendance-payroll.presentation'
import type { AttendancePayrollPeriod } from '#/features/payroll/attendance-payroll.types'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'
import { describeEarnedTotal } from '../review-sheet.summary'
import type { ReviewSheetScope } from '../review-sheet.view'
import { AdjustmentsCard } from './adjustments-card'
import type { ReviewSheetAdjustments } from './adjustments-card'
import { BandMetricGrid } from './band-metric-grid'
import { TotalComposition } from './total-composition'
import { MonthDayCalendar } from './month-day-calendar'
import { ReviewCalendarCard } from './review-calendar-card'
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

/** One persistent state for the visible scope: what still waits for review, or that it is clear. */
function ReviewStateBadge({
  needsReviewCount,
  totalItems,
}: {
  needsReviewCount: number
  totalItems: number
}) {
  if (needsReviewCount > 0) {
    return <Badge variant="yellow">{needsReviewCount} გადასამოწმებელი</Badge>
  }
  if (totalItems > 0) return <Badge variant="green">მზადაა</Badge>
  return null
}

/**
 * Summary below the filters: the scope's total and how it is made up (attendance pay plus manual
 * lines), the pay bands behind the attendance part, the calendar with the month control, and the
 * lines. While the next month loads (`stale`), the previous month stays visible but dimmed.
 */
export function ReviewSummaryStrip({
  month,
  monthControl,
  stale,
  monthWeeks,
  scope,
  activeWeek,
  period,
  selectedDate,
  hasSalary,
  rates,
  adjustments,
  onToggleDate,
  onClearDate,
}: {
  /** The month the shown data belongs to; the previous one while the next loads. */
  month: string
  monthControl: ReactNode
  stale: boolean
  monthWeeks: readonly CalendarWeek[]
  scope: ReviewSheetScope
  activeWeek: CalendarWeek | null
  period: AttendancePayrollPeriod
  /** Raw selected day from the filters; highlights the week strip even before the slice contains it. */
  selectedDate: string | null
  hasSalary: boolean
  rates: RateRules
  adjustments: ReviewSheetAdjustments
  onToggleDate: (date: string) => void
  onClearDate: () => void
}) {
  const { breakdown, selectedDay, sliced } = scope
  const earnedMinor = breakdown.totalEarnedMinor
  const lines = adjustments.status === 'ready' ? adjustments.value : null
  // The grand total exists only when both parts are known; otherwise the attendance part leads.
  const totalMinor =
    lines !== null && earnedMinor !== null ? earnedMinor + lines.netMinor : null
  const headline =
    totalMinor !== null
      ? formatSalary({ amountMinor: totalMinor })
      : describeEarnedTotal({
          breakdown,
          isPartialScope: activeWeek !== null || selectedDay !== null,
          activeKind: scope.activeSalaryKind,
        })
  // Figures of the previous month can be read but not acted on while the next one loads.
  const staleProps = {
    inert: stale,
    className: cn(
      'flex flex-col gap-3 transition-opacity',
      stale && 'opacity-50',
    ),
  }

  return (
    <section
      aria-label="დარიცხვის შეჯამება"
      aria-busy={stale}
      className="flex flex-col gap-3 border-b bg-muted/20 p-4 sm:px-6"
    >
      <div {...staleProps}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-caption font-medium">
                {totalMinor !== null ? 'სულ' : 'დასწრებით'} ·{' '}
                {describeScope(scope, activeWeek, period)}
              </span>
              {selectedDay ? (
                <Button
                  type="button"
                  variant="outline"
                  depth="raised"
                  size="xs"
                  className="rounded-full"
                  onClick={onClearDate}
                >
                  <IconX data-icon="inline-start" aria-hidden="true" />
                  {activeWeek
                    ? 'მთელი კვირა'
                    : period === 'all'
                      ? 'მთელი თვე'
                      : 'მთელი ნახევარი'}
                </Button>
              ) : null}
            </div>
            <p className="text-metric">{headline}</p>
            <div className="text-caption flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
              {breakdown.totalWorkedSeconds > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <IconClock className="size-icon-sm" aria-hidden="true" />
                  <span className="sr-only">ნამუშევარი დრო: </span>
                  {formatWorkedTime(breakdown.totalWorkedSeconds)}
                </span>
              ) : null}
              {hasSalary && breakdown.scheduledShiftDays > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <IconCircleCheck
                    className="size-icon-sm"
                    aria-hidden="true"
                  />
                  სრული ცვლა: {breakdown.fulfilledShiftDays}/
                  {breakdown.scheduledShiftDays}
                </span>
              ) : null}
            </div>
          </div>
          <div className="shrink-0 pt-0.5">
            <ReviewStateBadge
              needsReviewCount={sliced.needsReviewCount}
              totalItems={sliced.totalItems}
            />
          </div>
        </div>

        {lines !== null && earnedMinor !== null && lines.lines.length > 0 ? (
          <TotalComposition earnedMinor={earnedMinor} adjustments={lines} />
        ) : null}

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
      </div>

      <ReviewCalendarCard monthControl={monthControl} stale={stale}>
        {activeWeek ? (
          <WeekDayStrip
            week={activeWeek}
            dailyByDate={scope.dailyByDate}
            selectedDate={selectedDate}
            onToggleDate={onToggleDate}
          />
        ) : (
          <MonthDayCalendar
            month={month}
            period={period}
            weeks={monthWeeks}
            dailyByDate={scope.dailyByDate}
            selectedDate={selectedDate}
            onToggleDate={onToggleDate}
          />
        )}
      </ReviewCalendarCard>

      {adjustments.status !== 'hidden' ? (
        <div {...staleProps}>
          <AdjustmentsCard adjustments={adjustments} />
        </div>
      ) : null}
    </section>
  )
}
