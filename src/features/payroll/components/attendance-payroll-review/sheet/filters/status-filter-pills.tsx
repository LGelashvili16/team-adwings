import { cn } from 'cn'
import type {
  ReviewSheetStatusCounts,
  ReviewSheetStatusFilter,
} from '../review-sheet.filters'

const statusPillOptions: ReadonlyArray<{
  status: ReviewSheetStatusFilter
  label: string
}> = [
  { status: 'all', label: 'ყველა' },
  { status: 'needs_review', label: 'გადასამოწმებელი' },
  { status: 'done', label: 'მზადაა' },
]

/**
 * Review-status filter: the main way through a month, so it leads the toolbar. Phones use tighter
 * padding so all three chips fit one row at touch height without sideways scrolling.
 */
export function StatusFilterPills({
  value,
  counts,
  onChange,
}: {
  value: ReviewSheetStatusFilter
  counts: ReviewSheetStatusCounts
  onChange: (status: ReviewSheetStatusFilter) => void
}) {
  return (
    <div
      role="group"
      aria-label="სტატუსის ფილტრი"
      className="flex flex-wrap items-center gap-1 sm:gap-1.5"
    >
      {statusPillOptions.map(({ status, label }) => (
        <StatusFilterPill
          key={status}
          label={label}
          count={counts[status]}
          active={value === status}
          highlightCount={status === 'needs_review'}
          onSelect={() => onChange(status)}
        />
      ))}
    </div>
  )
}

function StatusFilterPill({
  label,
  count,
  active,
  highlightCount,
  onSelect,
}: {
  label: string
  count: number
  active: boolean
  /** Tints a nonzero count yellow to flag outstanding review work while the pill is not selected. */
  highlightCount: boolean
  onSelect: () => void
}) {
  const attention = highlightCount && count > 0 && !active
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        'inline-flex h-9 min-w-0 items-center gap-1 rounded-full border pr-1 pl-2 text-xs font-medium transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:h-8 sm:gap-1.5 sm:pr-1.5 sm:pl-2.5',
        active
          ? 'border-primary bg-primary text-primary-foreground shadow-control-raised'
          : 'border-input bg-white text-foreground hover:bg-muted/70 dark:bg-input/30 dark:hover:bg-input/50',
      )}
    >
      <span className="min-w-0 truncate">{label}</span>
      <span
        className={cn(
          'min-w-5 shrink-0 rounded-full px-1 py-px sm:px-1.5 text-center tabular-nums',
          active
            ? 'bg-primary-foreground/20 text-primary-foreground'
            : attention
              ? 'bg-badge-yellow font-semibold text-badge-yellow-foreground'
              : 'bg-muted text-muted-foreground',
        )}
      >
        <span className="sr-only">(</span>
        {count}
        <span className="sr-only">)</span>
      </span>
    </button>
  )
}
