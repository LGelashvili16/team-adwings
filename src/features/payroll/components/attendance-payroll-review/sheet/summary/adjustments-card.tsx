import { useState } from 'react'
import {
  IconAlertCircle,
  IconChevronDown,
  IconReceipt,
} from '@tabler/icons-react'
import { cn } from 'cn'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Badge } from '#/components/ui/badge'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import { Skeleton } from '#/components/ui/skeleton'
import { formatGeorgianDate } from '#/lib/date-format'
import { monthlyAdjustmentLabels } from '#/features/payroll/monthly.rules'
import { formatSalary } from '#/features/payroll/salary.presentation'
import {
  adjustmentKindIcons,
  signedAmount,
} from '#/features/payroll/components/adjustments-form/adjustment-list'
import type {
  ScopedAdjustmentLine,
  ScopedAdjustments,
} from '../review-sheet.adjustments'

/** What the sheet knows about the employee's manual lines for the visible scope. */
export type ReviewSheetAdjustments =
  /** The actor cannot read manual payroll lines; nothing is shown. */
  | { status: 'hidden' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: ScopedAdjustments }

const netLabel = (netMinor: number) =>
  `${netMinor > 0 ? '+' : netMinor < 0 ? '-' : ''}${formatSalary({ amountMinor: Math.abs(netMinor) })}`

/**
 * Bonuses, premiums, compensations and fines dated in the visible scope. Closed by default so
 * the day list stays in reach; the trigger already gives the count and the net effect on pay.
 */
export function AdjustmentsCard({
  adjustments,
}: {
  adjustments: Exclude<ReviewSheetAdjustments, { status: 'hidden' }>
}) {
  const [open, setOpen] = useState(false)

  if (adjustments.status === 'loading') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="ბონუსები და ჯარიმები იტვირთება"
      >
        <Skeleton className="h-14 rounded-xl" aria-hidden="true" />
      </div>
    )
  }
  if (adjustments.status === 'error') {
    return (
      <Alert variant="destructive">
        <IconAlertCircle aria-hidden="true" />
        <AlertDescription>{adjustments.message}</AlertDescription>
      </Alert>
    )
  }

  const { lines, netMinor } = adjustments.value
  if (lines.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-dashed px-3 py-2.5">
        <AdjustmentsIconTile />
        <p className="text-caption">
          ამ პერიოდში ბონუსები, პრემიები და ჯარიმები არ არის
        </p>
      </div>
    )
  }

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="overflow-hidden rounded-xl border bg-card"
    >
      <CollapsibleTrigger className="group/adjustments flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
        {/* The icon gives way on phones so the title keeps its width. */}
        <AdjustmentsIconTile className="hidden sm:flex" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-label">ბონუსები, პრემიები და ჯარიმები</span>
          <span className="text-caption tabular-nums">
            {lines.length} ჩანაწერი
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span
            className={cn(
              'text-label font-semibold tabular-nums',
              netMinor < 0 && 'text-badge-red-foreground',
            )}
          >
            {netLabel(netMinor)}
          </span>
          <span className="text-caption">ჯამზე გავლენა</span>
        </span>
        <IconChevronDown
          className="size-icon-md shrink-0 text-muted-foreground transition-transform group-data-[panel-open]/adjustments:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="divide-y border-t">
          {lines.map((line, index) => (
            // Lines have no identity of their own; their order is stable for one revision.
            <AdjustmentLineRow key={index} line={line} />
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
}

function AdjustmentsIconTile({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted/60 text-muted-foreground',
        className,
      )}
    >
      <IconReceipt className="size-icon-md" aria-hidden="true" />
    </span>
  )
}

function AdjustmentLineRow({ line }: { line: ScopedAdjustmentLine }) {
  const KindIcon = adjustmentKindIcons[line.kind]
  return (
    <li className="flex items-start gap-3 px-3 py-2.5">
      <KindIcon
        className="mt-0.5 size-icon-md shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-label">
            {monthlyAdjustmentLabels[line.kind]}
          </span>
          {line.date ? (
            <time dateTime={line.date} className="text-caption tabular-nums">
              {formatGeorgianDate(line.date)}
            </time>
          ) : (
            <Badge variant="orange">თარიღის გარეშე</Badge>
          )}
        </div>
        {line.reason ? (
          <p className="text-caption wrap-anywhere">{line.reason}</p>
        ) : null}
        {!line.countsInTotal ? (
          <p className="text-caption">
            საბოლოო ანგარიშსწორების ნაწილია, ჯამში არ შედის
          </p>
        ) : null}
      </div>
      <span
        className={cn(
          'shrink-0 text-label tabular-nums',
          line.kind === 'fine' && 'text-badge-red-foreground',
          !line.countsInTotal && 'text-muted-foreground',
        )}
      >
        {signedAmount(line.kind, line.amountMinor)}
      </span>
    </li>
  )
}
