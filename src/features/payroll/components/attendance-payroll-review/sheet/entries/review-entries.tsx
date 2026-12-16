import { isGpsItemKind } from '#/features/payroll/attendance-payroll/gps-counted.rules'
import { useState } from 'react'
import { Alert, AlertDescription } from '#/components/ui/alert'
import type {
  AttendancePayrollEmployeeDetail,
  SplitAttendanceSession,
} from '#/features/payroll/attendance-payroll.types'
import type { ReviewDecisionTarget } from '../hooks/use-attendance-payroll-decision'
import { ReviewItemCard } from '../item-card/review-item-card'
import type { ReviewWeekEntry } from '../review-sheet.filters'
import { resolveDaySalaryKind } from '../review-sheet.summary'
import type { ReviewSheetScope } from '../review-sheet.view'
import { SessionSpanStrip } from '../session-span/session-span-strip'
import { buildSessionSpanView } from '../session-span/session-span.presentation'
import { MixedSalaryNotice } from './mixed-salary-notice'
import { NoFilteredEntries, NoMonthEntries } from './review-empty-state'
import { ReviewWeekGroupSection } from './review-week-group'
import { chainEntriesBySession, sessionChainKey } from './session-chain'
import { WorkedDayCard } from './worked-day-card'
import { useAttendanceTimeCorrections } from '../hooks/use-attendance-time-corrections'

/** Scrollable body below the filters: salary notices, then week-grouped entries or an empty state. */
export function ReviewEntries({
  detail,
  scope,
  target,
  onResetFilters,
  onPendingChange,
  canCorrectAttendance = false,
}: {
  detail: AttendancePayrollEmployeeDetail
  scope: ReviewSheetScope
  target: ReviewDecisionTarget
  onResetFilters: () => void
  onPendingChange: (pending: boolean) => void
  /** The actor may correct or review attendance somewhere; the server decides per session. */
  canCorrectAttendance?: boolean
}) {
  const timeCorrections = useAttendanceTimeCorrections({
    target,
    enabled: canCorrectAttendance,
    splitSessionsByDate: scope.splitSessionsByDate,
  })
  // A day can have several cards (for example hourly pay and a GPS item); only its first one
  // carries the time correction menu.
  const firstEntryKeyByDate = new Map<string, string>()
  for (const group of scope.weekGroups)
    for (const entry of group.entries)
      if (!firstEntryKeyByDate.has(entry.date))
        firstEntryKeyByDate.set(entry.date, entryKey(entry))
  const dayActions = (entry: ReviewWeekEntry) =>
    firstEntryKeyByDate.get(entry.date) === entryKey(entry)
      ? timeCorrections.renderDayActions(entry.date)
      : null
  // Only one decision form is open at a time so HR reviews items one by one.
  const [editingItemKey, setEditingItemKey] = useState<string | null>(null)

  // Only sessions an item actually prices, so a day's other items stay plain.
  const sessionsFor = (entry: ReviewWeekEntry) => {
    const daySplitSessions = scope.splitSessionsByDate.get(entry.date) ?? []
    if (entry.kind === 'worked_day') return daySplitSessions
    return daySplitSessions.filter((session) =>
      entry.item.formula.sessionIds?.includes(session.id),
    )
  }
  const chainedGroups = scope.weekGroups.map((group) => ({
    group,
    ...chainEntriesBySession(group.entries, sessionsFor),
  }))
  const chainLinks = new Set(chainedGroups.flatMap(({ links }) => [...links]))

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
        isDateChained={(other) =>
          chainLinks.has(sessionChainKey(date, other)) ||
          chainLinks.has(sessionChainKey(other, date))
        }
      />
    ))
  }

  const renderEntry = (entry: ReviewWeekEntry) => {
    if (entry.kind === 'worked_day') {
      return (
        <WorkedDayCard
          key={`worked:${entry.day.date}`}
          day={entry.day}
          rates={detail.rates}
          salaryKind={resolveDaySalaryKind(entry.day, scope.fallbackSalaryKind)}
          autoRestDayBonusEnabled={detail.autoRestDayBonusEnabled}
          sessionSpans={renderSessionSpans(entry.date, sessionsFor(entry))}
          headerActions={dayActions(entry)}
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
          isGpsItemKind(item.itemKind) ? detail.canReviewGps : detail.canReview
        }
        editing={editingItemKey === item.itemKey}
        onToggleEdit={() =>
          setEditingItemKey((current) =>
            current === item.itemKey ? null : item.itemKey,
          )
        }
        onSaved={() => setEditingItemKey(null)}
        onPendingChange={onPendingChange}
        sessionSpans={renderSessionSpans(item.date, sessionsFor(entry))}
        headerActions={dayActions(entry)}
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

      {!detail.hasMixedSalaryKinds && detail.fixedBase?.unpaidLeaveDays ? (
        <Alert variant="info" role="status">
          <AlertDescription>
            უხელფასო შვებულება: {detail.fixedBase.unpaidLeaveDays} სამუშაო დღე.
            ფიქსირებული ხელფასი ანაზღაურებადი სამუშაო დღეების პროპორციულად
            შემცირდა.
          </AlertDescription>
        </Alert>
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
          {chainedGroups.map(({ group, runs }) => (
            <ReviewWeekGroupSection
              key={group.week.weekNumber}
              group={group}
              runs={runs}
              renderEntry={renderEntry}
            />
          ))}
        </div>
      )}
      {timeCorrections.recordSheet}
    </div>
  )
}

function entryKey(entry: ReviewWeekEntry) {
  return entry.kind === 'worked_day'
    ? `worked:${entry.day.date}`
    : entry.item.itemKey
}
