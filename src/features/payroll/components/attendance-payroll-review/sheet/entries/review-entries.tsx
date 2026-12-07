import { useState } from 'react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import type { AttendancePayrollEmployeeDetail } from '#/features/payroll/attendance-payroll.types'
import type { ReviewDecisionTarget } from '../hooks/use-attendance-payroll-decision'
import { ReviewItemCard } from '../item-card/review-item-card'
import type { ReviewWeekEntry } from '../review-sheet.filters'
import { resolveDaySalaryKind } from '../review-sheet.summary'
import type { ReviewSheetScope } from '../review-sheet.view'
import { MixedSalaryNotice } from './mixed-salary-notice'
import { NoFilteredEntries, NoMonthEntries } from './review-empty-state'
import { ReviewWeekGroupSection } from './review-week-group'
import { WorkedDayCard } from './worked-day-card'

/** Scrollable body below the filters: salary notices, then week-grouped entries or an empty state. */
export function ReviewEntries({
  detail,
  scope,
  target,
  onResetFilters,
  onPendingChange,
}: {
  detail: AttendancePayrollEmployeeDetail
  scope: ReviewSheetScope
  target: ReviewDecisionTarget
  onResetFilters: () => void
  onPendingChange: (pending: boolean) => void
}) {
  // Only one decision form is open at a time so HR reviews items one by one.
  const [editingItemKey, setEditingItemKey] = useState<string | null>(null)

  const renderEntry = (entry: ReviewWeekEntry) => {
    if (entry.kind === 'worked_day') {
      return (
        <WorkedDayCard
          key={`worked:${entry.day.date}`}
          day={entry.day}
          rates={detail.rates}
          salaryKind={resolveDaySalaryKind(entry.day, scope.fallbackSalaryKind)}
          autoRestDayBonusEnabled={detail.autoRestDayBonusEnabled}
        />
      )
    }
    const { item } = entry
    return (
      <ReviewItemCard
        key={item.itemKey}
        target={target}
        timezone={detail.timezone}
        rates={detail.rates}
        item={item}
        daySummary={scope.dailyByDate.get(item.date) ?? null}
        dayGpsVisits={scope.sliced.gpsVisits.filter(
          (visit) => visit.workDate === item.date,
        )}
        history={detail.history[item.itemKey] ?? []}
        canReview={detail.canReview}
        editing={editingItemKey === item.itemKey}
        onToggleEdit={() =>
          setEditingItemKey((current) =>
            current === item.itemKey ? null : item.itemKey,
          )
        }
        onSaved={() => setEditingItemKey(null)}
        onPendingChange={onPendingChange}
      />
    )
  }

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-6">
      {detail.hasMixedSalaryKinds ? (
        <MixedSalaryNotice
          prorationComplete={detail.fixedProrationComplete}
          segments={detail.fixedProrationSegments}
          combinedBaseMinor={
            detail.proratedFixedMinor + detail.hourlyCalculatedMinor
          }
        />
      ) : null}

      {detail.canEditSelf ? (
        <Alert variant="info" role="status">
          <AlertDescription>
            საკუთარი გამოთვლების გადამოწმება ან შეცვლა დაუშვებელია.
          </AlertDescription>
        </Alert>
      ) : null}

      {detail.items.length === 0 && !scope.hasAnyWorkedDay ? (
        <NoMonthEntries />
      ) : scope.weekGroups.length === 0 ? (
        <NoFilteredEntries onReset={onResetFilters} />
      ) : (
        <div className="flex flex-col gap-5">
          {scope.weekGroups.map((group) => (
            <ReviewWeekGroupSection
              key={group.week.weekNumber}
              group={group}
              renderEntry={renderEntry}
            />
          ))}
        </div>
      )}
    </div>
  )
}
