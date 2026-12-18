import type { ReviewReasonGroup } from '../review-sheet.reasons'
import { ReasonGroupTile } from './reason-group-tile'

/**
 * Waiting items that share a kind and reason, as a grid of tiles that each decide their items
 * together. It sits above the day list so repeated cases, such as many automatically closed
 * sessions, take one decision instead of one per day.
 */
export function ReviewReasonGroups({
  groups,
  disabled,
  onDecide,
}: {
  groups: readonly ReviewReasonGroup[]
  /** True while a decision saves. */
  disabled: boolean
  onDecide: (group: ReviewReasonGroup) => void
}) {
  if (groups.length === 0) return null
  const itemCount = groups.reduce((sum, group) => sum + group.items.length, 0)

  return (
    <section
      aria-labelledby="review-reason-groups"
      className="flex flex-col gap-2"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-1">
        <h3
          id="review-reason-groups"
          className="text-label font-semibold text-foreground"
        >
          მსგავსი შემთხვევები
        </h3>
        <p className="text-caption tabular-nums">
          {itemCount} ჩანაწერი · {groups.length} ჯგუფი
        </p>
      </div>
      {/* A lone last tile in a two-column row takes the full width instead of leaving a gap. */}
      <ul className="grid gap-2 sm:grid-cols-2">
        {groups.map((group) => (
          <li
            key={group.key}
            className="flex sm:[&:last-child:nth-child(odd)]:col-span-2"
          >
            <ReasonGroupTile
              group={group}
              disabled={disabled}
              onDecide={onDecide}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
