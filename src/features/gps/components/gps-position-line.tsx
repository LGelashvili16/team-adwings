import { cn } from '#/lib/utils'

/**
 * Dashed line in the pin's color from a shifted pin's tip to the tracker's real position. It curves
 * below the pins, deeper for a larger shift, so lines that end at one spot stay apart.
 */
export function GpsPositionLine({
  offsetX,
  stale,
}: {
  offsetX: number
  stale: boolean
}) {
  const path = `M0 0 Q${-offsetX / 2} ${Math.abs(offsetX) / 2} ${-offsetX} 0`
  return (
    <svg
      aria-hidden="true"
      data-position-line
      className={cn(
        'pointer-events-none absolute bottom-0 left-1/2 size-px overflow-visible',
        stale
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-emerald-700 dark:text-emerald-400',
      )}
      fill="none"
      strokeLinecap="round"
    >
      {/* The solid backing keeps the dashes readable over roads and labels. */}
      <path d={path} className="stroke-background/80" strokeWidth="5" />
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="2.5"
        strokeDasharray="5 5"
      />
      <circle
        cx={-offsetX}
        r="5"
        fill="currentColor"
        className="stroke-background"
        strokeWidth="2"
      />
    </svg>
  )
}
