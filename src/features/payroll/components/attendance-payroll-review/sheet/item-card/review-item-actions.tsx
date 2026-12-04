import { useState } from 'react'
import { IconCheck, IconChevronDown, IconHistory } from '@tabler/icons-react'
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

/** Footer row with the review toggle and the collapsible decision history. */
export function ReviewItemActions({
  item,
  history,
  timezone,
  canReview,
  editing,
  onToggleEdit,
}: {
  item: AttendancePayrollItem
  history: readonly AttendancePayrollDecisionRecord[]
  timezone: string
  canReview: boolean
  editing: boolean
  onToggleEdit: () => void
}) {
  const [historyOpen, setHistoryOpen] = useState(false)
  if (!canReview && history.length === 0) return null

  return (
    <Collapsible open={historyOpen} onOpenChange={setHistoryOpen}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
        {canReview ? (
          <Button
            type="button"
            variant={editing ? 'secondary' : 'outline'}
            depth="raised"
            size="sm"
            onClick={onToggleEdit}
          >
            <IconCheck data-icon="inline-start" aria-hidden="true" />
            {editing ? 'დახურვა' : 'გადამოწმება / კორექტირება'}
          </Button>
        ) : (
          <span />
        )}
        {history.length > 0 ? (
          <CollapsibleTrigger
            render={<Button type="button" variant="ghost" size="sm" />}
          >
            <IconHistory data-icon="inline-start" aria-hidden="true" />
            ისტორია ({history.length})
            <IconChevronDown
              className={cn(
                'size-3.5 transition-transform',
                historyOpen && 'rotate-180',
              )}
              aria-hidden="true"
            />
          </CollapsibleTrigger>
        ) : null}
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
