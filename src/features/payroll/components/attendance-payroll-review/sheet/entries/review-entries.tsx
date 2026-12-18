import { isGpsItemKind } from '#/features/payroll/attendance-payroll/gps-counted.rules'
import { useState } from 'react'
import { IconChevronDown } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import type {
  AttendancePayrollEmployeeDetail,
  SplitAttendanceSession,
} from '#/features/payroll/attendance-payroll.types'
import type { ReviewDecisionTarget } from '../hooks/use-attendance-payroll-decision'
import { useAttendanceTimeCorrections } from '../hooks/use-attendance-time-corrections'
import { useReviewDayNavigation } from '../hooks/use-review-day-navigation'
import { ReviewItemCard } from '../item-card/review-item-card'
import { BulkDecisionDialog } from '../reasons/bulk-decision-dialog'
import { ReviewReasonGroups } from '../reasons/review-reason-groups'
import type { ReviewReasonGroup } from '../review-sheet.reasons'
import type { ReviewDayGroup } from '../review-sheet.days'
import { WORKED_DAY_LABEL } from '../review-sheet.days'
import type { ReviewWeekEntry } from '../review-sheet.filters'
import { resolveDaySalaryKind } from '../review-sheet.summary'
import type { ReviewSheetScope } from '../review-sheet.view'
import { SessionSpanStrip } from '../session-span/session-span-strip'
import { buildSessionSpanView } from '../session-span/session-span.presentation'
import { NoFilteredEntries, NoMonthEntries } from './review-empty-state'
import { ReviewProgress } from './review-progress'
import { ReviewSheetNotices } from './review-sheet-notices'
import { ReviewWeekGroupSection } from './review-week-group'
import { WorkedDayCard } from './worked-day-card'

/**
 * Scrollable body below the filters: salary notices, review progress, then the month's days
 * grouped by week. Each day is one row; opening it shows that day's cards.
 */
export function ReviewEntries({
  detail,
  scope,
  target,
  onResetFilters,
  onShowAll,
  busy,
  onPendingChange,
  canCorrectAttendance = false,
}: {
  detail: AttendancePayrollEmployeeDetail
  scope: ReviewSheetScope
  target: ReviewDecisionTarget
  onResetFilters: () => void
  /** Switches the status filter to every entry. */
  onShowAll: () => void
  /** True while any decision saves. */
  busy: boolean
  onPendingChange: (pending: boolean) => void
  /** The actor may correct or review attendance somewhere; the server decides per session. */
  canCorrectAttendance?: boolean
}) {
  const timeCorrections = useAttendanceTimeCorrections({
    target,
    enabled: canCorrectAttendance,
    splitSessionsByDate: scope.splitSessionsByDate,
  })
  const days = scope.weekDays.flatMap((week) => week.days)
  const navigation = useReviewDayNavigation({ days })
  // Only one decision form is open at a time so HR reviews items one by one.
  const [editingItemKey, setEditingItemKey] = useState<string | null>(null)
  const [bulkGroup, setBulkGroup] = useState<ReviewReasonGroup | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)

  // Only sessions an item actually prices, so a day's other items stay plain.
  const sessionsFor = (entry: ReviewWeekEntry) => {
    const daySplitSessions = scope.splitSessionsByDate.get(entry.date) ?? []
    if (entry.kind === 'worked_day') return daySplitSessions
    return daySplitSessions.filter((session) =>
      entry.item.formula.sessionIds?.includes(session.id),
    )
  }

  const renderSessionSpans = (
    date: string,
    sessions: readonly SplitAttendanceSession[],
  ) => {
    const views = sessions.flatMap((session) => {
      const view = buildSessionSpanView(session, date, detail.timezone)
      return view ? [view] : []
    })
    if (views.length === 0) return null
    return views.map((view) => (
      <SessionSpanStrip
        key={view.sessionId}
        view={view}
        isDateVisible={(other) => scope.visibleDates.has(other)}
        onRevealDate={navigation.revealDate}
      />
    ))
  }

  const renderDay = (day: ReviewDayGroup) => {
    // A session priced by several items of the day is drawn once, on its first card.
    const shownSessionIds = new Set<string>()
    return day.entries.map((entry, index) => {
      const sessions = sessionsFor(entry).filter(
        (session) => !shownSessionIds.has(session.id),
      )
      for (const session of sessions) shownSessionIds.add(session.id)
      const sessionSpans = renderSessionSpans(entry.date, sessions)
      // Only the day's first card carries the attendance time correction menu.
      const headerActions =
        index === 0 ? timeCorrections.renderDayActions(entry.date) : null

      if (entry.kind === 'worked_day') {
        return (
          <WorkedDayCard
            key={`worked:${entry.day.date}`}
            day={entry.day}
            title={WORKED_DAY_LABEL}
            rates={detail.rates}
            salaryKind={resolveDaySalaryKind(
              entry.day,
              scope.fallbackSalaryKind,
            )}
            autoRestDayBonusEnabled={detail.autoRestDayBonusEnabled}
            sessionSpans={sessionSpans}
            headerActions={headerActions}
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
          canReview={
            isGpsItemKind(item.itemKind)
              ? detail.canReviewGps
              : detail.canReview
          }
          editing={editingItemKey === item.itemKey}
          onToggleEdit={() =>
            setEditingItemKey((current) =>
              current === item.itemKey ? null : item.itemKey,
            )
          }
          onSaved={() => {
            setEditingItemKey(null)
            navigation.advanceAfterDecision(item)
          }}
          onPendingChange={onPendingChange}
          sessionSpans={sessionSpans}
          headerActions={headerActions}
        />
      )
    })
  }

  const hiddenDoneCount =
    scope.status === 'needs_review' ? scope.statusCounts.done : 0

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-6">
      <ReviewSheetNotices detail={detail} />

      <ReviewProgress
        decided={scope.progress.decided}
        total={scope.progress.total}
      />

      <ReviewReasonGroups
        groups={scope.reasonGroups}
        disabled={busy}
        onDecide={(group) => {
          setBulkGroup(group)
          setBulkOpen(true)
        }}
      />

      {detail.items.length === 0 && !scope.hasAnyWorkedDay ? (
        <NoMonthEntries />
      ) : scope.weekDays.length === 0 ? (
        <NoFilteredEntries onReset={onResetFilters} />
      ) : (
        <div className="flex flex-col gap-5">
          {scope.weekDays.map((week) => (
            <ReviewWeekGroupSection
              key={week.group.week.weekNumber}
              week={week}
              expandedDate={navigation.expandedDate}
              onExpandedDateChange={navigation.setExpandedDate}
              renderDay={renderDay}
            />
          ))}
        </div>
      )}

      {hiddenDoneCount > 0 ? (
        <Button
          type="button"
          variant="ghost"
          className="self-center text-muted-foreground"
          onClick={onShowAll}
        >
          <IconChevronDown data-icon="inline-start" aria-hidden="true" />
          მზადაა ჩანაწერების ჩვენება ({hiddenDoneCount})
        </Button>
      ) : null}
      {timeCorrections.recordSheet}
      <BulkDecisionDialog
        open={bulkOpen}
        group={bulkGroup}
        target={target}
        busy={busy}
        onClose={() => setBulkOpen(false)}
        onPendingChange={onPendingChange}
      />
    </div>
  )
}
