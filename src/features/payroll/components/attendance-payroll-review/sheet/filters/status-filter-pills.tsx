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
  { status: 'needs_review', label: 'გადასამოწმებელია' },
  { status: 'ready', label: 'მზადაა' },
  { status: 'decided', label: 'გადაწყვეტილი' },
]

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
      className="flex flex-wrap items-center gap-1.5"
    >
      {statusPillOptions.map(({ status, label }) => (
        <StatusFilterPill
          key={status}
          label={label}
          count={counts[status]}
          active={value === status}
          showAttentionDot={status === 'needs_review'}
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
  showAttentionDot,
  onSelect,
}: {
  label: string
  count: number
  active: boolean
  /** Marks outstanding review work while the pill is not already selected. */
  showAttentionDot: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onSelect}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
        active
          ? 'border-primary bg-primary text-primary-foreground shadow-control-raised'
          : 'border-input bg-card text-foreground hover:bg-muted/70',
      )}
    >
      {showAttentionDot && count > 0 && !active ? (
        <span
          className="size-1.5 rounded-full bg-badge-yellow-foreground"
          aria-hidden="true"
        />
      ) : null}
      <span>{label}</span>{' '}
      <span
        className={cn(
          'tabular-nums',
          active ? 'text-primary-foreground/80' : 'text-muted-foreground',
        )}
      >
        ({count})
      </span>
    </button>
  )
}
