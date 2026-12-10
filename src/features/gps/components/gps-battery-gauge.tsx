import { motion, useReducedMotion } from 'motion/react'
import { cn } from '#/lib/utils'
import { isGpsBatteryCritical } from '../gps.rules'

// A nearly empty battery still shows a visible sliver instead of an invisible fill.
const minimumVisibleFill = 4

/**
 * Minimal battery outline whose solid fill follows the reported charge, in the style of a system
 * status battery. The fill settles with a critically damped spring; the accessible meter carries
 * the exact value.
 */
export function GpsBatteryGauge({
  percent,
  label,
  delay = 0,
  className,
}: {
  percent: number
  label: string
  delay?: number
  className?: string
}) {
  const reducedMotion = useReducedMotion()
  const level = Math.min(100, Math.max(0, Math.round(percent)))
  const critical = isGpsBatteryCritical(level)
  const visibleFill = level === 0 ? 0 : Math.max(minimumVisibleFill, level)

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={level}
      aria-valuetext={`${level}%`}
      className={cn('flex min-w-0 items-center gap-[2px]', className)}
    >
      <div className="h-6 min-w-0 flex-1 rounded-[0.45rem] border-[1.5px] border-foreground/25 p-[2px]">
        <motion.div
          aria-hidden="true"
          initial={{ width: reducedMotion ? `${visibleFill}%` : '0%' }}
          animate={{ width: `${visibleFill}%` }}
          transition={
            reducedMotion
              ? { duration: 0 }
              : { type: 'spring', bounce: 0, duration: 0.5, delay }
          }
          className={cn(
            'h-full rounded-[0.25rem]',
            // The badge red is very deep on white, so light mode uses the brighter shared destructive red.
            critical
              ? 'bg-destructive dark:bg-badge-red-foreground'
              : 'bg-badge-orange-foreground',
          )}
        />
      </div>
      <span
        aria-hidden="true"
        className="h-2 w-[3px] shrink-0 rounded-r-full bg-foreground/25"
      />
    </div>
  )
}
