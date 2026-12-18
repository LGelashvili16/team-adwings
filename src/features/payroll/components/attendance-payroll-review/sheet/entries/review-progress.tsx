import { Progress } from '#/components/ui/progress'

/**
 * How far the visible scope's review has come: decided items against everything that needed a
 * decision.
 */
export function ReviewProgress({
  decided,
  total,
}: {
  decided: number
  total: number
}) {
  if (total === 0) return null
  const label = `${decided} / ${total} გადაწყვეტილი`
  return (
    <div className="flex items-center gap-3">
      <Progress
        value={Math.round((decided / total) * 100)}
        aria-label="გადამოწმების პროგრესი"
        getAriaValueText={() => label}
        className="min-w-0 flex-1"
      />
      <span className="text-caption shrink-0 font-medium tabular-nums">
        {label}
      </span>
    </div>
  )
}
