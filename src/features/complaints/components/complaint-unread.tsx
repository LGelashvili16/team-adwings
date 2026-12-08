import { cn } from 'cn'
import { AvatarBadge } from '#/components/ui/avatar'
import type { ComplaintUnread } from '../complaints.rules'
import {
  complaintUnreadDotClasses,
  complaintUnreadLabels,
} from '../complaints.presentation'

const kinds: Array<ComplaintUnread> = ['complaint', 'activity']

/**
 * Status dot on the complainant avatar's top-right corner, not a count. Render it inside
 * the (decorative) Avatar and pair it with ComplaintUnreadLabel, which carries the meaning.
 */
export function ComplaintUnreadDot({ kind }: { kind: ComplaintUnread }) {
  return (
    <AvatarBadge
      data-complaint-unread={kind}
      className={cn(
        'top-0 right-0 bottom-auto bg-blend-normal ring-card',
        complaintUnreadDotClasses[kind],
      )}
    />
  )
}
export function ComplaintUnreadLabel({ kind }: { kind: ComplaintUnread }) {
  return <span className="sr-only">{complaintUnreadLabels[kind]}:</span>
}

/** Explains the dot colours present on the current page; hidden when nothing is unread. */
export function ComplaintUnreadLegend({
  present,
}: {
  present: ReadonlySet<ComplaintUnread>
}) {
  const shown = kinds.filter((kind) => present.has(kind))
  if (!shown.length) return null
  return (
    <ul
      aria-label="წაუკითხავი საჩივრების აღნიშვნები"
      className="text-caption flex flex-wrap items-center gap-x-4 gap-y-1"
    >
      {shown.map((kind) => (
        <li key={kind} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn(
              'size-2 shrink-0 rounded-full',
              complaintUnreadDotClasses[kind],
            )}
          />
          {complaintUnreadLabels[kind]}
        </li>
      ))}
    </ul>
  )
}
