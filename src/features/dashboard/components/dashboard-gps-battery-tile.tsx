import { Link } from '@tanstack/react-router'
import { motion, useReducedMotion } from 'motion/react'
import { Badge } from '#/components/ui/badge'
import { formatGpsFixAge, gpsBatteryState } from '#/features/gps/gps.rules'
import type { GpsBatteryState } from '#/features/gps/gps.rules'
import { cn } from '#/lib/utils'

/** Fields both audiences receive; only GPS readers also get the reported identifier. */
export type BatteryTileDevice = {
  id: string
  name: string
  reportedId?: string
  lastContactAt: Date | null
  batteryPercent: number
  batteryReportedAt: Date
}

/*
 * Wide cards show only the tiles that fit in one row. Tiles are 14rem wide with 0.75rem gaps, so
 * n tiles need n * 14 + (n - 1) * 0.75 rem of card width. When even two do not fit (narrower than
 * 28.75rem, i.e. phones), every tile stays visible in a native scroll-snap row instead, so people
 * swipe through them. Container queries decide this in CSS, which keeps SSR stable and removes
 * hidden tiles from the tab order. Literal class names let Tailwind see them. Index i holds the
 * classes for the tile at position i, up to gpsBatteryListLimit tiles.
 */
export const tileVisibility = [
  '',
  '',
  'hidden @max-[28.75rem]/gps-battery:block @min-[43.5rem]/gps-battery:block',
  'hidden @max-[28.75rem]/gps-battery:block @min-[58.25rem]/gps-battery:block',
  'hidden @max-[28.75rem]/gps-battery:block @min-[73rem]/gps-battery:block',
  'hidden @max-[28.75rem]/gps-battery:block @min-[87.75rem]/gps-battery:block',
] as const

/** Index k - 1 is shown exactly while k tiles fit in the row; index 0 also covers the swipe row. */
export const fittedCountVisibility = [
  '@min-[28.75rem]/gps-battery:hidden',
  'hidden @min-[28.75rem]/gps-battery:inline-flex @min-[43.5rem]/gps-battery:hidden',
  'hidden @min-[43.5rem]/gps-battery:inline-flex @min-[58.25rem]/gps-battery:hidden',
  'hidden @min-[58.25rem]/gps-battery:inline-flex @min-[73rem]/gps-battery:hidden',
  'hidden @min-[73rem]/gps-battery:inline-flex @min-[87.75rem]/gps-battery:hidden',
  'hidden @min-[87.75rem]/gps-battery:inline-flex',
] as const

// A nearly empty tracker still shows a visible sliver instead of an invisible fill.
const minimumVisibleFill = 6

/*
 * Badge text colors are too deep for a fill, so critical uses the brighter destructive red, low the
 * vivid orange used by the calendar tile, and charged the emerald of the GPS registry gauge.
 */
const batteryTone = {
  critical: {
    badge: 'red',
    label: 'კრიტიკული',
    fill: 'from-destructive/80 to-destructive dark:from-badge-red-foreground/80 dark:to-badge-red-foreground',
    glow: 'bg-destructive/15 dark:bg-badge-red-foreground/15',
  },
  low: {
    badge: 'orange',
    label: 'დასამუხტი',
    fill: 'from-badge-orange-vivid/85 to-badge-orange-vivid',
    glow: 'bg-badge-orange-foreground/15',
  },
  charged: {
    badge: 'green',
    label: 'დამუხტული',
    fill: 'from-emerald-500/85 to-emerald-500 dark:from-badge-green-foreground/80 dark:to-badge-green-foreground',
    glow: 'bg-emerald-500/10 dark:bg-badge-green-foreground/10',
  },
} as const satisfies Record<
  GpsBatteryState,
  { badge: string; label: string; fill: string; glow: string }
>

/**
 * Battery indicator: a rounded battery body with a terminal cap and one continuous fill that
 * follows the reported charge. The meter role carries the exact value for assistive technology.
 */
function GpsBatteryIndicator({
  percent,
  state,
  label,
  delay,
}: {
  percent: number
  state: GpsBatteryState
  label: string
  delay: number
}) {
  const reducedMotion = useReducedMotion()
  const visibleFill = percent === 0 ? 0 : Math.max(minimumVisibleFill, percent)
  return (
    <div className="flex w-20 shrink-0 items-center gap-[2px]">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent}%`}
        className="h-8 min-w-0 flex-1 rounded-[0.55rem] border-2 border-foreground/20 p-[3px]"
      >
        <div className="relative size-full overflow-hidden rounded-[0.3rem] bg-muted/70">
          <motion.div
            aria-hidden="true"
            initial={{ scaleX: reducedMotion ? 1 : 0 }}
            animate={{ scaleX: 1 }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { type: 'spring', bounce: 0, duration: 0.5, delay }
            }
            style={{ width: `${visibleFill}%` }}
            className={cn(
              'absolute inset-y-0 left-0 origin-left rounded-[inherit] bg-linear-to-b',
              batteryTone[state].fill,
            )}
          />
        </div>
      </div>
      {/* Battery terminal cap. */}
      <span
        aria-hidden="true"
        className="h-3 w-1 shrink-0 rounded-r-sm bg-foreground/20"
      />
    </div>
  )
}

const tileSurface =
  'relative isolate flex h-full flex-col gap-3 overflow-hidden rounded-xl border border-border/60 bg-muted/20 p-3.5'

function TileBody({
  device,
  percent,
  state,
  now,
  delay,
}: {
  device: BatteryTileDevice
  percent: number
  state: GpsBatteryState
  now: number
  delay: number
}) {
  const tone = batteryTone[state]
  // Fall back to the battery report itself when the registry has no contact time yet.
  const contactAt = device.lastContactAt ?? device.batteryReportedAt
  return (
    <>
      {/* Soft status glow in the top corner; purely decorative. */}
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -top-10 -right-10 -z-10 size-32 rounded-full blur-2xl',
          tone.glow,
        )}
      />
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold text-foreground">
            {device.name}
          </span>
          {device.reportedId ? (
            <span className="text-caption truncate tabular-nums">
              ID: {device.reportedId}
            </span>
          ) : null}
        </div>
        <Badge variant={tone.badge} className="shrink-0">
          {tone.label}
        </Badge>
      </div>

      <div className="flex items-center justify-between gap-3">
        <span
          aria-hidden="true"
          className="flex items-baseline text-4xl leading-none font-semibold tracking-[-0.03em] text-foreground tabular-nums"
        >
          {percent}
          <span className="ml-0.5 text-base font-medium text-muted-foreground">
            %
          </span>
        </span>
        <GpsBatteryIndicator
          percent={percent}
          state={state}
          label={`${device.name}: ბატარეის დონე`}
          delay={delay}
        />
      </div>

      <span className="truncate text-xs text-muted-foreground tabular-nums">
        ბოლო კავშირი: {formatGpsFixAge(contactAt, now)}
      </span>
    </>
  )
}

/**
 * GPS readers get a tile linking to the tracker's history, with instant press feedback.
 * Crew members get a static tile: they may not open GPS telemetry.
 */
export function BatteryDeviceTile({
  device,
  linkToHistory,
  now,
  delay,
  className,
}: {
  device: BatteryTileDevice
  linkToHistory: boolean
  now: number
  delay: number
  className: string
}) {
  const percent = Math.min(100, Math.max(0, Math.round(device.batteryPercent)))
  const state = gpsBatteryState(percent)
  const body = (
    <TileBody
      device={device}
      percent={percent}
      state={state}
      now={now}
      delay={delay}
    />
  )

  return (
    <li
      className={cn(
        // In the swipe row a tile takes most of the width so the next one peeks in.
        'w-56 max-w-full min-w-0 shrink-0 snap-start @max-[28.75rem]/gps-battery:w-[85%] @max-[28.75rem]/gps-battery:only:w-full',
        className,
      )}
    >
      {linkToHistory ? (
        <Link
          to="/manage/gps/$deviceId"
          params={{ deviceId: device.id }}
          search={{}}
          aria-label={`${device.name}: ბატარეა ${percent}%, მდებარეობის ისტორიის ნახვა`}
          className={cn(
            tileSurface,
            'transition-[background-color,scale] duration-150 ease-out hover:bg-muted/45 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.98] motion-reduce:active:scale-100',
          )}
        >
          {body}
        </Link>
      ) : (
        <div className={tileSurface}>{body}</div>
      )}
    </li>
  )
}
