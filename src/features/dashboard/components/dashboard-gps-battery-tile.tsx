import { Link } from '@tanstack/react-router'
import { Badge } from '#/components/ui/badge'
import { GpsBatteryGauge } from '#/features/gps/components/gps-battery-gauge'
import { formatGpsFixAge, isGpsBatteryCritical } from '#/features/gps/gps.rules'
import { cn } from '#/lib/utils'

/** Fields both audiences receive; only GPS readers also get the reported identifier. */
export type LowBatteryTileDevice = {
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
 * classes for the tile at position i, up to gpsLowBatteryListLimit tiles.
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

const tileSurface =
  'flex h-full flex-col gap-3 rounded-xl border border-border/60 bg-muted/20 p-3.5'

function TileBody({
  device,
  percent,
  critical,
  now,
  delay,
}: {
  device: LowBatteryTileDevice
  percent: number
  critical: boolean
  now: number
  delay: number
}) {
  // Fall back to the battery report itself when the registry has no contact time yet.
  const contactAt = device.lastContactAt ?? device.batteryReportedAt
  return (
    <>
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
        <Badge variant={critical ? 'red' : 'orange'} className="shrink-0">
          {critical ? 'კრიტიკული' : 'მალე დაჯდება'}
        </Badge>
      </div>

      <div className="flex items-center gap-3">
        <GpsBatteryGauge
          percent={percent}
          label={`${device.name}: ბატარეის დონე`}
          delay={delay}
          className="w-24 max-w-full"
        />
        <span
          aria-hidden="true"
          className="flex shrink-0 items-baseline text-2xl leading-none font-semibold tracking-[-0.02em] text-foreground tabular-nums"
        >
          {percent}
          <span className="ml-px text-sm font-medium text-muted-foreground">
            %
          </span>
        </span>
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
export function LowBatteryDeviceTile({
  device,
  linkToHistory,
  now,
  delay,
  className,
}: {
  device: LowBatteryTileDevice
  linkToHistory: boolean
  now: number
  delay: number
  className: string
}) {
  const percent = Math.min(100, Math.max(0, device.batteryPercent))
  const critical = isGpsBatteryCritical(percent)
  const body = (
    <TileBody
      device={device}
      percent={percent}
      critical={critical}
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
