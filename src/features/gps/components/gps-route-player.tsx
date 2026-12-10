import {
  IconGauge,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
} from '@tabler/icons-react'
import { AppSelect } from '#/components/common/app-select'
import { Button } from '#/components/ui/button'
import { Label } from '#/components/ui/label'
import { Slider } from '#/components/ui/slider'
import { Switch } from '#/components/ui/switch'
import { formatGpsClock, formatGpsSpeed } from '../gps-history.format'
import { gpsPlaybackRates } from '../hooks/use-gps-playback'
import type { GpsPlaybackFrame } from '../gps-track'
import type { useGpsPlayback } from '../hooks/use-gps-playback'

const rateLabels = {
  '60': '1 წთ / წამში',
  '300': '5 წთ / წამში',
  '900': '15 წთ / წამში',
  '3600': '1 სთ / წამში',
} satisfies Record<(typeof gpsPlaybackRates)[number], string>
const rateItems = gpsPlaybackRates.map((value) => ({
  value,
  label: rateLabels[value],
}))

/** Play, scrub and pace controls under the route map. */
export function GpsRoutePlayer({
  period,
  trips,
  playback,
  frame,
  withDay,
}: {
  period: { startMs: number; endMs: number }
  trips: Array<{ startMs: number; endMs: number }>
  playback: ReturnType<typeof useGpsPlayback>
  frame: GpsPlaybackFrame | null
  withDay: boolean
}) {
  const span = Math.max(1, period.endMs - period.startMs)
  const position = playback.time ?? period.endMs
  const PlayIcon = playback.playing
    ? IconPlayerPauseFilled
    : IconPlayerPlayFilled
  return (
    <section
      aria-label="მარშრუტის დაკვრა"
      className="relative z-10 flex shrink-0 flex-col gap-2 border-t bg-card px-3 py-2.5 sm:absolute sm:right-12 sm:bottom-3 sm:left-3 sm:rounded-2xl sm:border sm:bg-background/85 sm:shadow-popover sm:backdrop-blur-xl sm:backdrop-saturate-150 md:px-4 md:py-3"
    >
      <div className="flex items-center gap-3">
        <Button
          type="button"
          depth="raised"
          size="icon-lg"
          className="shrink-0 rounded-full"
          aria-label={playback.playing ? 'პაუზა' : 'მარშრუტის დაკვრა'}
          title={playback.playing ? 'პაუზა' : 'მარშრუტის დაკვრა'}
          onClick={playback.playing ? playback.pause : playback.play}
        >
          <PlayIcon aria-hidden="true" />
        </Button>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Slider
            min={period.startMs}
            max={period.endMs}
            step={1000}
            value={position}
            thumbLabel="დაკვრის პოზიცია"
            getAriaValueText={(value) =>
              formatGpsClock(value, { withDay, seconds: true })
            }
            onValueChange={(value) => playback.seek(value)}
          />
          {/* Trip bands beneath the scrubber show where the movement is. */}
          <div
            aria-hidden="true"
            className="relative h-1 overflow-hidden rounded-full bg-muted/60"
          >
            {trips.map((trip) => (
              <span
                key={trip.startMs}
                className="absolute inset-y-0 min-w-0.5 rounded-full bg-primary/45"
                style={{
                  left: `${((trip.startMs - period.startMs) / span) * 100}%`,
                  width: `${((trip.endMs - trip.startMs) / span) * 100}%`,
                }}
              />
            ))}
          </div>
          <div className="flex justify-between text-caption tabular-nums">
            <span>{formatGpsClock(period.startMs, { withDay })}</span>
            <span>{formatGpsClock(period.endMs, { withDay })}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <output
          aria-live="off"
          className="flex min-w-0 items-center gap-3 text-sm tabular-nums"
        >
          <span className="font-semibold">
            {formatGpsClock(position, { withDay, seconds: true })}
          </span>
          <span className="flex items-center gap-1 text-muted-foreground">
            <IconGauge className="size-icon-sm" aria-hidden="true" />
            {playback.time === null || !frame
              ? 'დაკვრა არ დაწყებულა'
              : formatGpsSpeed(frame.speedKmh)}
          </span>
        </output>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          {playback.canSkipStops && (
            <div className="flex items-center gap-2">
              <Switch
                id="gps-playback-trips-only"
                checked={playback.tripsOnly}
                onCheckedChange={playback.setTripsOnly}
              />
              <Label htmlFor="gps-playback-trips-only" className="text-sm">
                გაჩერებების გამოტოვება
              </Label>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Label htmlFor="gps-playback-rate" className="sr-only">
              დაკვრის სიჩქარე
            </Label>
            <AppSelect
              id="gps-playback-rate"
              value={playback.rate}
              items={rateItems}
              triggerClassName="h-control-sm w-auto rounded-full px-3 text-xs data-[size=default]:h-control-sm"
              onChange={(value) => {
                const rate = gpsPlaybackRates.find((item) => item === value)
                if (rate) playback.setRate(rate)
              }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
