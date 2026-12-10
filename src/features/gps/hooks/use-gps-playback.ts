import { useEffect, useRef, useState } from 'react'

/** Playback speeds as multiples of real time. */
export const gpsPlaybackRates = ['60', '300', '900', '3600'] as const
export type GpsPlaybackRate = (typeof gpsPlaybackRates)[number]

type Span = { startMs: number; endMs: number }

/**
 * Replays a recorded period on a virtual clock. The clock lives in a ref so the animation frame
 * loop, scrubbing and timeline jumps all move the same value; React state mirrors it for render.
 * With `tripsOnly` the clock jumps over stops and reporting gaps to the next trip.
 */
export function useGpsPlayback({
  period,
  trips,
}: {
  period: Span | null
  trips: Span[]
}) {
  const [time, setTime] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [rate, setRateState] = useState<GpsPlaybackRate>('300')
  const [tripsOnly, setTripsOnlyState] = useState(trips.length > 0)
  const clock = useRef<number | null>(null)
  const frame = useRef<number | null>(null)
  const settings = useRef({ rate: 300, tripsOnly: trips.length > 0 })

  function skipToTrip(value: number) {
    if (!period || !settings.current.tripsOnly || trips.length === 0)
      return value
    const next = trips.find((trip) => value < trip.endMs)
    if (!next) return period.endMs
    return Math.max(value, next.startMs)
  }

  function cancelFrame() {
    if (frame.current !== null) cancelAnimationFrame(frame.current)
    frame.current = null
  }

  function pause() {
    cancelFrame()
    setPlaying(false)
  }

  function play() {
    if (!period) return
    cancelFrame()
    const resume = clock.current
    clock.current = skipToTrip(
      resume === null || resume >= period.endMs ? period.startMs : resume,
    )
    setTime(clock.current)
    setPlaying(true)
    let last = performance.now()
    const step = (now: number) => {
      const current = clock.current ?? period.startMs
      const next = skipToTrip(current + (now - last) * settings.current.rate)
      last = now
      clock.current = Math.min(next, period.endMs)
      setTime(clock.current)
      if (clock.current >= period.endMs) {
        frame.current = null
        setPlaying(false)
        return
      }
      frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }

  function seek(value: number) {
    if (!period) return
    clock.current = Math.min(period.endMs, Math.max(period.startMs, value))
    setTime(clock.current)
  }

  function setRate(value: GpsPlaybackRate) {
    settings.current.rate = Number(value)
    setRateState(value)
  }

  function setTripsOnly(value: boolean) {
    settings.current.tripsOnly = value
    setTripsOnlyState(value)
  }

  // The animation frame loop is a browser scheduler outside React; stop it when the player unmounts.
  useEffect(() => cancelFrame, [])

  return {
    time,
    playing,
    rate,
    tripsOnly,
    canSkipStops: trips.length > 0,
    play,
    pause,
    seek,
    setRate,
    setTripsOnly,
  }
}
