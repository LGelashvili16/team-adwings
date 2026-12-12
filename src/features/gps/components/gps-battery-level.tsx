import { cn } from '#/lib/utils'
import { gpsLowBatteryPercent, isGpsBatteryCritical } from '../gps.rules'

type BatteryTone = { text: string; fill: string }

/**
 * Follows the dashboard thresholds: below 10% is critical red, 20% or below needs charging (orange).
 * Text keeps a readable token while the fill uses the brighter shade, since vivid orange is too
 * light for small text on white.
 */
function gpsBatteryTone(percent: number | null): BatteryTone {
  if (percent === null) {
    return { text: 'text-muted-foreground', fill: 'bg-current' }
  }
  if (isGpsBatteryCritical(percent)) {
    return {
      text: 'text-destructive dark:text-badge-red-foreground',
      fill: 'bg-current',
    }
  }
  if (percent <= gpsLowBatteryPercent) {
    return {
      text: 'text-badge-orange-foreground',
      fill: 'bg-badge-orange-vivid',
    }
  }
  if (percent <= 50) {
    return { text: 'text-badge-yellow-foreground', fill: 'bg-current' }
  }
  return {
    text: 'text-emerald-600 dark:text-badge-green-foreground',
    fill: 'bg-emerald-500 dark:bg-current',
  }
}

export function GpsBatteryLevel({ percent }: { percent: number | null }) {
  const tone = gpsBatteryTone(percent)

  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 font-medium tabular-nums',
        tone.text,
      )}
    >
      <span aria-hidden="true" className="inline-flex shrink-0 items-center">
        <span className="block h-4 w-8 rounded-[0.3rem] border border-current p-0.5">
          <span
            className={cn('block h-full rounded-[0.12rem]', tone.fill)}
            style={{ width: `${percent ?? 0}%` }}
          />
        </span>
        <span className="h-1.5 w-0.5 rounded-r-sm bg-current" />
      </span>
      {percent === null ? 'უცნობია' : `${percent}%`}
    </span>
  )
}
