import type { ReactNode } from 'react'
import { IconAlertTriangle } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import {
  attendancePayrollFlagLabels,
  attendancePayrollKindLabels,
  attendancePayrollStatusPresentation,
} from '#/features/payroll/attendance-payroll.presentation'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
} from '#/features/payroll/attendance-payroll.types'
import { DayBreakdownRows } from '#/features/payroll/components/attendance-payroll-day-breakdown'
import type { RateRules } from '#/features/payroll/rates/payroll-rates.rules'
import { ReviewDecisionForm } from '../decision-form/review-decision-form'
import {
  ReviewEntryCard,
  ReviewEntryCardHeader,
} from '../entries/review-entry-card'
import type { ReviewDecisionTarget } from '../hooks/use-attendance-payroll-decision'
import { isGpsItem } from '../review-sheet.filters'
import { ReviewItemActions } from './review-item-actions'
import { ReviewItemAmount } from './review-item-amount'
import { ReviewItemFormulaNotes } from './review-item-formula-notes'
import { GpsZoneDetails, HourlyGpsCarveNote } from './review-item-gps-details'
import {
  buildReviewItemBreakdownRows,
  decisionActionLabels,
  resolveReviewItemDisplay,
  reviewCardBorderClass,
  reviewItemSubtitle,
} from './review-item.presentation'

export function ReviewItemCard({
  target,
  timezone,
  rates,
  item,
  daySummary,
  dayGpsVisits,
  history,
  canReview,
  editing,
  onToggleEdit,
  onSaved,
  onPendingChange,
  sessionSpans,
}: {
  target: ReviewDecisionTarget
  timezone: string
  /** Rules that apply to the reviewed month, for band windows. */
  rates: RateRules
  item: AttendancePayrollItem
  daySummary: AttendancePayrollDailySummary | null
  dayGpsVisits: readonly EmployeeGpsZoneVisit[]
  history: readonly AttendancePayrollDecisionRecord[]
  canReview: boolean
  editing: boolean
  onToggleEdit: () => void
  onSaved: () => void
  onPendingChange: (pending: boolean) => void
  /** Strips for sessions of this item that cross midnight. */
  sessionSpans?: ReactNode
}) {
  const status = attendancePayrollStatusPresentation[item.reviewStatus]
  const display = resolveReviewItemDisplay(item)
  const breakdownRows = buildReviewItemBreakdownRows(item, display, rates)
  const subtitle = reviewItemSubtitle(item)
  const carvedGpsSeconds = item.formula.carvedGpsSeconds ?? 0
  const showHourlyGpsNote =
    item.itemKind === 'hourly_earning' &&
    (carvedGpsSeconds > 0 || dayGpsVisits.length > 0)

  return (
    <ReviewEntryCard
      date={item.date}
      borderClassName={reviewCardBorderClass(item.reviewStatus)}
    >
      <ReviewEntryCardHeader
        date={item.date}
        badges={
          <>
            <Badge variant={status.variant}>{status.label}</Badge>
            <Badge variant="outline">
              {attendancePayrollKindLabels[item.itemKind]}
            </Badge>
            {daySummary?.fulfilledShift &&
            item.itemKind === 'hourly_earning' ? (
              <Badge variant="green">სრული ცვლა</Badge>
            ) : null}
          </>
        }
        description={
          subtitle ? (
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          ) : null
        }
        aside={<ReviewItemAmount item={item} display={display} />}
      />

      {item.flags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {item.flags.map((flag) => (
            <Badge key={flag} variant="orange">
              <IconAlertTriangle data-icon="inline-start" aria-hidden="true" />
              {attendancePayrollFlagLabels[flag]}
            </Badge>
          ))}
        </div>
      ) : null}

      {sessionSpans}

      {isGpsItem(item) ? (
        <GpsZoneDetails
          item={item}
          dayGpsVisits={dayGpsVisits}
          timezone={timezone}
        />
      ) : null}

      {showHourlyGpsNote ? (
        <HourlyGpsCarveNote
          carvedGpsSeconds={carvedGpsSeconds}
          dayGpsVisits={dayGpsVisits}
        />
      ) : null}

      {breakdownRows.length > 0 ? (
        <DayBreakdownRows
          rows={breakdownRows}
          totalSeconds={display.seconds ?? undefined}
          totalAmountMinor={display.amountMinor}
          showTotal={breakdownRows.length > 1 || display.isOverridden}
          compact
        />
      ) : null}

      <ReviewItemFormulaNotes item={item} daySummary={daySummary} />

      {item.decision && !display.isFlagged ? (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">
            {decisionActionLabels(item)[item.decision.action]}
          </span>{' '}
          · {item.decision.actorName} · {item.decision.reason}
        </p>
      ) : null}

      <ReviewItemActions
        item={item}
        history={history}
        timezone={timezone}
        canReview={canReview}
        editing={editing}
        onToggleEdit={onToggleEdit}
      />

      {canReview && editing ? (
        <ReviewDecisionForm
          target={target}
          item={item}
          onSaved={onSaved}
          onPendingChange={onPendingChange}
        />
      ) : null}
    </ReviewEntryCard>
  )
}
