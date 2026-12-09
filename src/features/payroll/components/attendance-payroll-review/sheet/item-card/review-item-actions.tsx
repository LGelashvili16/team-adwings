import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  IconChevronDown,
  IconEdit,
  IconHistory,
  IconListCheck,
  IconX,
} from '@tabler/icons-react'
import { cn } from 'cn'
import { Button } from '#/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import { formatGeorgianDateTime } from '#/lib/date-format'
import type {
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
} from '#/features/payroll/attendance-payroll.types'
import { formatSalary } from '#/features/payroll/salary.presentation'
import { decisionActionLabels } from './review-item.presentation'

/**
 * Card footer: quiet facts on the left, history and the review action on the right. An item
 * that waits for review gets the primary button, so the next step stands out in a long month.
 */
export function ReviewItemActions({
  item,
  history,
  timezone,
  canReview,
  editing,
  onToggleEdit,
  meta,
}: {
  item: AttendancePayrollItem
  history: readonly AttendancePayrollDecisionRecord[]
  timezone: string
  canReview: boolean
  editing: boolean
  onToggleEdit: () => void
  /** Rate and schedule facts shown beside the actions. */
  meta?: ReactNode
}) {
  const [historyOpen, setHistoryOpen] = useState(false)
  if (!canReview && history.length === 0) {
    return meta ? <div>{meta}</div> : null
  }
  const awaitsReview = item.reviewStatus === 'needs_review'

  return (
    <Collapsible open={historyOpen} onOpenChange={setHistoryOpen}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-border/60 pt-3">
        <div className="min-w-0 flex-1 basis-52">{meta}</div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {history.length > 0 ? (
            <CollapsibleTrigger
              render={<Button type="button" variant="ghost" size="sm" />}
            >
              <IconHistory data-icon="inline-start" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">ისტორია</span>
              <span className="tabular-nums">({history.length})</span>
              <IconChevronDown
                className={cn(
                  'size-3.5 transition-transform',
                  historyOpen && 'rotate-180',
                )}
                aria-hidden="true"
              />
            </CollapsibleTrigger>
          ) : null}
          {canReview ? (
            <Button
              type="button"
              variant={
                editing ? 'secondary' : awaitsReview ? 'default' : 'outline'
              }
              depth={awaitsReview && !editing ? undefined : 'raised'}
              size="sm"
              aria-expanded={editing}
              onClick={onToggleEdit}
            >
              {editing ? (
                <IconX data-icon="inline-start" aria-hidden="true" />
              ) : awaitsReview ? (
                <IconListCheck data-icon="inline-start" aria-hidden="true" />
              ) : (
                <IconEdit data-icon="inline-start" aria-hidden="true" />
              )}
              {editing
                ? 'დახურვა'
                : awaitsReview
                  ? 'გადამოწმება'
                  : 'კორექტირება'}
            </Button>
          ) : null}
        </div>
      </div>
      {history.length > 0 ? (
        <CollapsibleContent className="mt-2">
          <DecisionHistoryList
            item={item}
            history={history}
            timezone={timezone}
          />
        </CollapsibleContent>
      ) : null}
    </Collapsible>
  )
}

function DecisionHistoryList({
  item,
  history,
  timezone,
}: {
  item: AttendancePayrollItem
  history: readonly AttendancePayrollDecisionRecord[]
  timezone: string
}) {
  const actionLabels = decisionActionLabels(item)
  return (
    <ul className="divide-y rounded-lg border bg-muted/20 text-xs">
      {history.map((entry) => (
        <li key={entry.version} className="flex flex-col gap-1 p-2.5">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-medium">{actionLabels[entry.action]}</span>
            <span className="text-muted-foreground">
              {entry.actorName} ·{' '}
              {formatGeorgianDateTime(entry.recordedAt, timezone)}
            </span>
          </div>
          {entry.overrideAmountMinor !== null ? (
            <span className="tabular-nums">
              შესწორებული თანხა:{' '}
              {formatSalary({ amountMinor: entry.overrideAmountMinor })}
            </span>
          ) : null}
          <span className="text-muted-foreground">{entry.reason}</span>
        </li>
      ))}
    </ul>
  )
}
