import type { ReactNode } from 'react'
import { Badge } from '#/components/ui/badge'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import type { AttendancePayrollDailySummary } from '#/features/payroll/attendance-payroll.types'
import { formatSalary } from '#/features/payroll/salary.presentation'
import {
  DayBreakdownRows,
  buildDailyBreakdownRows,
} from '#/features/payroll/components/attendance-payroll-day-breakdown'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import type { SalaryKind } from '../review-sheet.summary'
import { ReviewEntryCard, ReviewEntryCardHeader } from './review-entry-card'

function workedDayBorderClass(day: AttendancePayrollDailySummary): string {
  if (day.fulfilledShift) {
    return 'border-badge-green-foreground/35 dark:border-badge-green-foreground/35'
  }
  if (day.scheduleKind === 'day_off') {
    return 'border-badge-blue-foreground/40 dark:border-badge-blue-foreground/35'
  }
  return 'border-border'
}

function WorkedDayBadge({ day }: { day: AttendancePayrollDailySummary }) {
  if (day.fulfilledShift) return <Badge variant="green">სრული ცვლა</Badge>
  if (day.scheduleKind === 'day_off') {
    return <Badge variant="blue">დასვენების დღე</Badge>
  }
  return <Badge variant="secondary">დაფიქსირებული დრო</Badge>
}

/** A day with recorded work but nothing to review, shown so worked time stays visible. */
export function WorkedDayCard({
  day,
  rates,
  salaryKind,
  autoRestDayBonusEnabled,
  personal = false,
  sessionSpans,
}: {
  day: AttendancePayrollDailySummary
  rates: RateRules
  salaryKind: SalaryKind
  autoRestDayBonusEnabled: boolean
  /** Addresses the employee directly on their own salary page. */
  personal?: boolean
  /** Strips for sessions that cross midnight into or out of this day. */
  sessionSpans?: ReactNode
}) {
  const isRestDay = day.scheduleKind === 'day_off'
  const rows = buildDailyBreakdownRows(day, salaryKind, rates, false)
  // A fixed salary already covers the day, so an empty amount reads as "fixed rate" rather than missing pay.
  const emptyAmountLabel = salaryKind === 'monthly' ? 'ფიქს. ტარიფი' : '-'

  return (
    <ReviewEntryCard
      date={day.date}
      borderClassName={workedDayBorderClass(day)}
    >
      <ReviewEntryCardHeader
        date={day.date}
        badges={
          <>
            <WorkedDayBadge day={day} />
            {day.scheduledSeconds > 0 ? (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                განრიგი: {formatWorkedTime(day.scheduledSeconds)}
              </span>
            ) : null}
          </>
        }
        description={
          salaryKind === 'monthly' && isRestDay && !autoRestDayBonusEnabled ? (
            <p className="text-xs text-muted-foreground">
              {personal
                ? 'დასვენების დღის ავტომატური ბონუსი თქვენთვის გამორთულია'
                : 'დასვენების დღის ავტომატური ბონუსი ამ თანამშრომლისთვის გამორთულია'}
            </p>
          ) : null
        }
        aside={
          <>
            <p className="text-sm font-medium text-muted-foreground">
              {day.earnedMinor > 0
                ? formatSalary({ amountMinor: day.earnedMinor })
                : emptyAmountLabel}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatWorkedTime(day.totalWorkedSeconds)}
            </p>
          </>
        }
      />
      {sessionSpans}
      <DayBreakdownRows
        rows={rows}
        totalSeconds={day.totalWorkedSeconds}
        totalAmountMinor={day.earnedMinor > 0 ? day.earnedMinor : null}
        totalNote={emptyAmountLabel}
        showTotal={rows.length > 1}
        compact
      />
    </ReviewEntryCard>
  )
}
