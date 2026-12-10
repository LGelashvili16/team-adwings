import type { ReactNode } from 'react'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { formatCalendarWeekHeading } from '#/features/payroll/attendance-payroll.calendar'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { ReviewWeekEntry, ReviewWeekGroup } from '../review-sheet.filters'
import type { SessionChainRun } from './session-chain'
import { SessionChainRunView } from './session-chain-run'

/** One calendar week of entries: heading and counts on the left, the week's totals on the right. */
export function ReviewWeekGroupSection({
  group,
  runs,
  renderEntry,
}: {
  group: ReviewWeekGroup
  /** The week's entries in order, with cards of one overnight session in the same run. */
  runs: readonly SessionChainRun<ReviewWeekEntry>[]
  renderEntry: (entry: ReviewWeekEntry) => ReactNode
}) {
  const heading = formatCalendarWeekHeading(group.week)

  return (
    <section aria-label={heading} className="flex flex-col gap-2.5">
      <header className="flex items-end justify-between gap-3 px-1">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="text-label font-semibold text-foreground">
            {heading}
          </h3>
          <p className="text-caption flex flex-wrap items-center gap-x-1.5 tabular-nums">
            <span>{group.entries.length} ჩანაწერი</span>
            {group.needsReviewCount > 0 ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-badge-yellow-foreground">
                  <span
                    className="size-1.5 rounded-full bg-badge-yellow-foreground"
                    aria-hidden="true"
                  />
                  {group.needsReviewCount} გადასამოწმებელი
                </span>
              </>
            ) : null}
          </p>
        </div>
        {group.totalAmountMinor > 0 || group.totalSeconds > 0 ? (
          <div className="flex shrink-0 flex-col items-end gap-0.5 tabular-nums">
            {group.totalAmountMinor > 0 ? (
              <span className="text-label font-semibold text-foreground">
                {formatSalary({ amountMinor: group.totalAmountMinor })}
              </span>
            ) : null}
            {group.totalSeconds > 0 ? (
              <span className="text-caption">
                {formatWorkedTime(group.totalSeconds)}
              </span>
            ) : null}
          </div>
        ) : null}
      </header>
      <div className="flex flex-col gap-3">
        {runs.map((run) => (
          <SessionChainRunView
            key={run.entries.map(entryKey).join(',')}
            run={run}
            entryKey={entryKey}
            renderEntry={renderEntry}
          />
        ))}
      </div>
    </section>
  )
}

function entryKey(entry: ReviewWeekEntry) {
  return entry.kind === 'item' ? entry.item.itemKey : `worked:${entry.date}`
}
