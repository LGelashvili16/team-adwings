import type { ReactNode } from 'react'
import { IconAlertTriangle, IconUserCheck } from '@tabler/icons-react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import {
  attendancePayrollActionLabels,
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
import { isDecidableItemKind } from '#/features/payroll/attendance-payroll/item-kinds.rules'
import {
  EntryMeta,
  EntryTimePanel,
  ReviewEntryCard,
  ReviewEntryCardHeader,
} from '../entries/review-entry-card'
import { FulfilledShiftMark } from '../entries/worked-day-card'
import type { ReviewDecisionTarget } from '../hooks/use-attendance-payroll-decision'
import { isGpsItem } from '../review-sheet.filters'
import { ReviewItemActions } from './review-item-actions'
import { ReviewItemAmount } from './review-item-amount'
import {
  ReviewItemFormulaNotes,
  reviewItemRateFacts,
} from './review-item-formula-notes'
import { GpsZoneDetails, HourlyGpsVisitNote } from './review-item-gps-details'
import { GpsTravelDetails } from './review-item-travel-details'
import {
  buildReviewItemBreakdownRows,
  resolveReviewItemDisplay,
  reviewCardTone,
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
  headerActions,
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
  /** Menu in the card header, such as the day's attendance time correction. */
  headerActions?: ReactNode
}) {
  const status = attendancePayrollStatusPresentation[item.reviewStatus]
  const display = resolveReviewItemDisplay(item)
  const breakdownRows = buildReviewItemBreakdownRows(item, display, rates)
  const subtitle = reviewItemSubtitle(item)
  const showHourlyGpsNote =
    item.itemKind === 'hourly_earning' && dayGpsVisits.length > 0

  const rateFacts = reviewItemRateFacts(item, daySummary)

  return (
    <ReviewEntryCard date={item.date} tone={reviewCardTone(item.reviewStatus)}>
      <ReviewEntryCardHeader
        date={item.date}
        // The card sits under its day row, so the kind names it instead of a repeated date.
        title={attendancePayrollKindLabels[item.itemKind]}
        actions={headerActions}
        meta={
          <>
            <Badge variant={status.variant}>{status.label}</Badge>
            {daySummary?.fulfilledShift &&
            item.itemKind === 'hourly_earning' ? (
              <FulfilledShiftMark />
            ) : null}
          </>
        }
        aside={<ReviewItemAmount item={item} display={display} />}
      />

      {subtitle ? <p className="text-caption -mt-1.5">{subtitle}</p> : null}

      {item.flags.length > 0 ? (
        <Alert variant="warning" role="note" className="py-1.5">
          <IconAlertTriangle aria-hidden="true" />
          <AlertDescription className="text-xs">
            <ul className="flex flex-col gap-0.5">
              {item.flags.map((flag) => (
                <li key={flag}>{attendancePayrollFlagLabels[flag]}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <EntryTimePanel sessionSpans={sessionSpans}>
        {breakdownRows.length > 0 ? (
          <DayBreakdownRows
            rows={breakdownRows}
            totalSeconds={display.seconds ?? undefined}
            totalAmountMinor={display.amountMinor}
            // The header already shows the day's amount; a total row only adds value when HR changed it.
            showTotal={display.isOverridden}
            embedded
            compact
          />
        ) : null}
      </EntryTimePanel>

      {item.formula.travel ? (
        <GpsTravelDetails
          item={item}
          rates={rates}
          timezone={timezone}
          distanceActorId={canReview ? target.actorId : null}
        />
      ) : isGpsItem(item) ? (
        <GpsZoneDetails
          item={item}
          dayGpsVisits={dayGpsVisits}
          timezone={timezone}
          crewActorId={canReview ? target.actorId : null}
        />
      ) : null}

      {showHourlyGpsNote ? (
        <HourlyGpsVisitNote
          dayGpsVisits={dayGpsVisits}
          carvedGpsSeconds={item.formula.carvedGpsSeconds ?? 0}
        />
      ) : null}

      <ReviewItemFormulaNotes item={item} />

      {item.decision && !display.isFlagged ? (
        <p className="text-caption flex items-start gap-1.5">
          <IconUserCheck
            className="mt-px size-icon-sm shrink-0"
            aria-hidden="true"
          />
          <span>
            <span className="font-medium text-foreground">
              {attendancePayrollActionLabels[item.decision.action]}
            </span>{' '}
            · {item.decision.actorName} · {item.decision.reason}
          </span>
        </p>
      ) : null}

      <ReviewItemActions
        item={item}
        history={history}
        timezone={timezone}
        // Business trip pay is changed by editing the trip, never by a review decision.
        canReview={canReview && isDecidableItemKind(item.itemKind)}
        editing={editing}
        onToggleEdit={onToggleEdit}
        meta={rateFacts.length > 0 ? <EntryMeta>{rateFacts}</EntryMeta> : null}
      />

      {canReview && editing && isDecidableItemKind(item.itemKind) ? (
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
