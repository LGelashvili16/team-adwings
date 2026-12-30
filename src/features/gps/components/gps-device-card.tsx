import { IconGauge, IconSatellite } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { Card } from '#/components/ui/card'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import { formatGeorgianDateTime } from '#/lib/date-format'
import { cn } from '#/lib/utils'
import { formatGpsFixAge, gpsTrackerLabel, isGpsFixStale } from '../gps.rules'
import { gpsTimeZone } from '../gps.schemas'
import { GpsBatteryLevel } from './gps-battery-level'
import { GpsDeviceActions } from './gps-device-actions'
import type { GpsMapDevice } from '../gps.queries'

type TrackerState = 'live' | 'stale' | 'off'

/** Same colors and label as the tracker's map pin, so a card and its pin read as one object. */
const pinStyle: Record<TrackerState, string> = {
  live: 'border-white bg-emerald-700 text-white dark:border-white/90',
  stale:
    'border-dashed border-amber-500/80 bg-card text-amber-700 dark:text-amber-400',
  off: 'border-border bg-muted text-muted-foreground',
}

function trackerState(device: GpsMapDevice, now: number): TrackerState {
  if (!device.enabled || !device.position) return 'off'
  return isGpsFixStale(device.position.fixAt, now) ? 'stale' : 'live'
}

/** Only states the last contact date cannot show; the pin color marks an old position. */
function StatusBadge({ device, now }: { device: GpsMapDevice; now: number }) {
  if (!device.enabled) return <Badge variant="secondary">გამორთულია</Badge>
  if (!device.position)
    return <Badge variant="outline">მდებარეობა არ დაფიქსირებულა</Badge>
  return (
    <span className="sr-only">
      მდებარეობა: {formatGpsFixAge(device.position.fixAt, now)}
    </span>
  )
}

/** Live readings in one quiet strip: charge, speed and satellites in view. */
function Readings({ device }: { device: GpsMapDevice }) {
  const { position } = device
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-2.5 py-1.5 text-sm">
      <span className="inline-flex">
        <span className="sr-only">ბატარეა</span>
        <GpsBatteryLevel percent={device.batteryPercent} />
      </span>
      {position ? (
        <span className="flex items-center gap-1.5 font-medium tabular-nums">
          <IconGauge
            className="size-icon-md shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <span className="sr-only">სიჩქარე</span>
          {position.speedKmh.toLocaleString('ka-GE')} კმ/სთ
        </span>
      ) : null}
      {position?.satellites != null ? (
        <Tooltip>
          {/* The card is already a button, so the trigger renders as a span
              instead of a nested button. */}
          <TooltipTrigger
            render={
              <span className="flex cursor-help items-center gap-1.5 font-medium tabular-nums" />
            }
          >
            <IconSatellite
              className="size-icon-md shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="sr-only">თანამგზავრები</span>
            {position.satellites}
          </TooltipTrigger>
          <TooltipContent>თანამგზავრები: {position.satellites}</TooltipContent>
        </Tooltip>
      ) : null}
    </div>
  )
}

export function GpsDeviceCard({
  device,
  selected,
  onSelect,
  onEdit,
  onRemove,
  now,
}: {
  device: GpsMapDevice
  selected: boolean
  onSelect: (id: string) => void
  onEdit?: (device: GpsMapDevice) => void
  onRemove?: (device: GpsMapDevice) => void
  now: number
}) {
  const label = gpsTrackerLabel(device.name)
  const canFocus = Boolean(device.position && device.enabled)

  return (
    <li>
      <Card
        size="sm"
        className={cn(
          // Only pressing the body moves the card; the corner actions stay still.
          'relative gap-0 py-0 transition-[scale,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] has-[>button:active]:scale-[0.985] motion-reduce:has-[>button:active]:scale-100',
          canFocus && 'hover:ring-foreground/20',
          selected && 'ring-2 ring-primary hover:ring-primary',
        )}
      >
        <button
          type="button"
          disabled={!canFocus}
          aria-pressed={selected}
          onClick={() => onSelect(device.id)}
          className="flex w-full cursor-pointer flex-col gap-2.5 rounded-xl p-3 text-left transition-colors duration-150 outline-none hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default disabled:hover:bg-transparent"
        >
          <div className="flex w-full items-start gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-full border-2 leading-none font-bold tabular-nums',
                label.length > 2 ? 'text-xs' : 'text-base',
                pinStyle[trackerState(device, now)],
              )}
            >
              {label}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {/* The padding keeps long names clear of the corner actions. */}
              <span className="pr-16 text-sm font-semibold wrap-anywhere text-foreground">
                {device.name}
              </span>
              <div className="flex flex-wrap items-end justify-between gap-x-2 gap-y-1.5">
                <span className="flex flex-col gap-0.5 text-caption tabular-nums">
                  <span>ID: {device.reportedId}</span>
                  {device.phone ? (
                    <span>
                      <span className="sr-only">ტელეფონი: </span>
                      {device.phone}
                    </span>
                  ) : null}
                </span>
                <StatusBadge device={device} now={now} />
              </div>
            </div>
          </div>

          <Readings device={device} />

          <span className="flex w-full items-baseline justify-between gap-3 text-xs">
            <span className="shrink-0 text-muted-foreground">ბოლო კავშირი</span>
            <span className="min-w-0 truncate text-foreground/90 tabular-nums">
              {device.lastContactAt
                ? formatGeorgianDateTime(
                    device.lastContactAt.toISOString(),
                    gpsTimeZone,
                  )
                : 'არ დაფიქსირებულა'}
            </span>
          </span>
        </button>

        {/* Outside the card button, because a button cannot contain other controls. */}
        <GpsDeviceActions
          deviceId={device.id}
          name={device.name}
          onEdit={onEdit && (() => onEdit(device))}
          onRemove={onRemove && (() => onRemove(device))}
          className="absolute top-1.5 right-1"
        />
      </Card>
    </li>
  )
}
