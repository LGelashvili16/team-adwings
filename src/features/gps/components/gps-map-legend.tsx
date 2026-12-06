import { IconGps } from '@tabler/icons-react'
import { Card, CardContent } from '#/components/ui/card'
import { cn } from '#/lib/utils'
import { GpsGeofenceSettings } from './gps-geofence-settings'

const gpsPinStates = [
  {
    id: 'fresh',
    label: 'აქტიური მდებარეობა',
    pinClassName: 'border-white bg-emerald-600 text-white dark:border-white/90',
  },
  {
    id: 'stale',
    label: 'ძველი მდებარეობა (30+ წთ)',
    pinClassName:
      'border-dashed border-amber-500/80 bg-card text-amber-700 dark:text-amber-400',
  },
] as const

const gpsBatteryDots = [
  { id: 'high', label: '51-100%', dotClassName: 'bg-emerald-500' },
  { id: 'medium', label: '21-50%', dotClassName: 'bg-amber-500' },
  { id: 'low', label: '0-20%', dotClassName: 'bg-red-500' },
  {
    id: 'unknown',
    label: 'უცნობია',
    dotClassName: 'bg-zinc-400 dark:bg-zinc-500',
  },
] as const

export function GpsMapLegendSections({ className }: { className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-stretch gap-3', className)}>
      <div
        role="group"
        aria-label="GPS მოწყობილობის სტატუსები"
        className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-border/60 bg-card/70 p-3"
      >
        <span className="text-caption font-medium">GPS მოწყობილობები</span>
        <div className="flex flex-wrap items-center gap-2">
          {gpsPinStates.map(({ id, label, pinClassName }) => (
            <span
              key={id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card py-1 pr-2.5 pl-1.5 text-xs font-medium text-foreground shadow-2xs"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full border-2 shadow-2xs',
                  pinClassName,
                )}
              >
                <IconGps className="size-icon-xs" />
              </span>
              {label}
            </span>
          ))}
        </div>
      </div>

      <div
        role="group"
        aria-label="ბატარეის ინდიკატორის ფერები"
        className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-border/60 bg-card/70 p-3"
      >
        <span className="text-caption font-medium">ბატარეის ინდიკატორი</span>
        <div className="flex flex-wrap items-center gap-2">
          {gpsBatteryDots.map(({ id, label, dotClassName }) => (
            <span
              key={id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-1 text-xs font-medium text-foreground shadow-2xs tabular-nums"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'size-2.5 shrink-0 rounded-full ring-2 ring-background',
                  dotClassName,
                )}
              />
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

export function GpsMapLegend({
  actorId,
  canManage,
}: {
  actorId: string
  canManage: boolean
}) {
  return (
    <Card size="sm" className="rounded-2xl shadow-card">
      <CardContent
        role="group"
        aria-label="რუკის ნიშნების განმარტება"
        className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 py-1"
      >
        <GpsMapLegendSections />
        <GpsGeofenceSettings actorId={actorId} canManage={canManage} />
      </CardContent>
    </Card>
  )
}
