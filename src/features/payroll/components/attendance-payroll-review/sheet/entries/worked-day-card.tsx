import type { ReactNode } from 'react'
import { IconCircleCheck } from '@tabler/icons-react'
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
import { MyPayrollDayNotice } from '../../../my-live-payroll/my-payroll-day-notice'
import {
  EntryMeta,
  EntryTimePanel,
  ReviewEntryCard,
  ReviewEntryCardHeader,
} from './review-entry-card'
import type { ReviewEntryTone } from './review-entry-card'

function workedDayTone(day: AttendancePayrollDailySummary): ReviewEntryTone {
  if (day.fulfilledShift) return 'settled'
  if (day.scheduleKind === 'day_off') return 'rest'
  return 'neutral'
}

/** A day with recorded work but nothing to review, shown so worked time stays visible. */
export function WorkedDayCard({
  day,
  rates,
  salaryKind,
  autoRestDayBonusEnabled,
  personal = false,
  title,
  sessionSpans,
  headerActions,
}: {
  day: AttendancePayrollDailySummary
  /** Heading in place of the date, for a card listed under its day. */
  title?: string
  rates: RateRules
  salaryKind: SalaryKind
  autoRestDayBonusEnabled: boolean
  /** Addresses the employee directly on their own salary page. */
  personal?: boolean
  /** Strips for sessions that cross midnight into or out of this day. */
  sessionSpans?: ReactNode
  /** Menu in the card header, such as the day's attendance time correction. */
  headerActions?: ReactNode
}) {
  const isRestDay = day.scheduleKind === 'day_off'
  // On their own page a fixed-salary employee sees hours only: no rates or automatic amounts.
  const hoursOnly = personal && salaryKind === 'monthly'
  const rows = hoursOnly
    ? []
    : buildDailyBreakdownRows(day, salaryKind, rates, false)
  // A fixed salary already covers the day, so an empty amount reads as "fixed rate" rather than missing pay.
  const emptyAmountLabel = salaryKind === 'monthly' ? 'ფიქს. ტარიფი' : '-'
  const bonusDisabled =
    salaryKind === 'monthly' && isRestDay && !autoRestDayBonusEnabled

  return (
    <ReviewEntryCard
      date={day.date}
      tone={
        personal && day.needsReviewCount > 0 ? 'attention' : workedDayTone(day)
      }
    >
      <ReviewEntryCardHeader
        date={day.date}
        title={title}
        actions={headerActions}
        meta={
          <>
            {isRestDay ? (
              <Badge variant="blue">დასვენების დღე</Badge>
            ) : (
              <span>დაფიქსირებული დრო</span>
            )}
            {day.fulfilledShift ? <FulfilledShiftMark /> : null}
            {personal && day.needsReviewCount > 0 ? (
              <Badge variant="yellow">გადამოწმებაშია</Badge>
            ) : null}
          </>
        }
        aside={
          <>
            <p
              className={
                day.earnedMinor > 0
                  ? 'text-card-title font-semibold'
                  : 'text-label text-muted-foreground'
              }
            >
              {day.earnedMinor > 0
                ? formatSalary({ amountMinor: day.earnedMinor })
                : emptyAmountLabel}
            </p>
            <p className="text-caption">
              {formatWorkedTime(day.totalWorkedSeconds)}
            </p>
          </>
        }
      />
      <EntryTimePanel sessionSpans={sessionSpans}>
        {rows.length > 0 ? (
          <DayBreakdownRows rows={rows} embedded compact />
        ) : null}
      </EntryTimePanel>
      <EntryMeta>
        {day.scheduledSeconds > 0 ? (
          <span>განრიგი: {formatWorkedTime(day.scheduledSeconds)}</span>
        ) : null}
        {hoursOnly && day.extraWorkedSeconds ? (
          <span>განრიგზე მეტი: {formatWorkedTime(day.extraWorkedSeconds)}</span>
        ) : null}
        {bonusDisabled && !hoursOnly ? (
          <span>
            {personal
              ? 'დასვენების დღის ავტომატური ბონუსი თქვენთვის გამორთულია'
              : 'დასვენების დღის ავტომატური ბონუსი ამ თანამშრომლისთვის გამორთულია'}
          </span>
        ) : null}
      </EntryMeta>
      {personal ? <MyPayrollDayNotice day={day} /> : null}
    </ReviewEntryCard>
  )
}

/** A scheduled shift that was worked in full; quiet text rather than another badge. */
export function FulfilledShiftMark() {
  return (
    <span className="inline-flex items-center gap-1 font-medium text-badge-green-foreground">
      <IconCircleCheck className="size-icon-xs" aria-hidden="true" />
      სრული ცვლა
    </span>
  )
}
