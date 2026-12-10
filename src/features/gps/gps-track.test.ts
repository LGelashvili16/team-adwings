import { expect, it } from 'vitest'
import { gpsHistoryRange } from './gps.schemas'
import {
  buildGpsTrack,
  gpsPlaybackFrame,
  summarizeGpsActivity,
} from './gps-track'

it('accepts up to seven inclusive calendar days', () => {
  expect(
    gpsHistoryRange.safeParse({ from: '2026-11-27', to: '2026-12-03' }).success,
  ).toBe(true)
  expect(
    gpsHistoryRange.safeParse({ from: '2026-11-27', to: '2026-12-04' }).success,
  ).toBe(false)
  expect(
    gpsHistoryRange.safeParse({ from: '2026-11-27', to: '2026-11-26' }).success,
  ).toBe(false)
})

it('does not draw a continuous track through invalid fixes or long gaps', () => {
  const fix = (minute: number, longitude: number, valid = true) => ({
    fixAt: new Date(minute * 60_000),
    longitude,
    latitude: 41,
    valid,
  })
  expect(
    buildGpsTrack([
      fix(0, 44),
      fix(5, 45),
      fix(6, 0, false),
      fix(7, 46),
      fix(13, 47),
    ]),
  ).toEqual([
    [
      [44, 41],
      [45, 41],
    ],
    [[46, 41]],
    [[47, 41]],
  ])
})

// About 0.0012 degrees of longitude is 100 m at Tbilisi's latitude.
const at = (
  minute: number,
  longitude: number,
  speedKmh: number,
  valid = true,
) => ({
  fixAt: new Date(Date.UTC(2026, 11, 10, 8) + minute * 60_000),
  latitude: 41.7,
  longitude,
  speedKmh,
  valid,
})

it('splits a route into trips and stops and ignores traffic pauses', () => {
  const summary = summarizeGpsActivity(
    [
      at(0, 44.8, 0),
      at(4, 44.8, 0),
      at(8, 44.8, 0),
      at(9, 44.81, 40),
      at(10, 44.82, 40),
      // A one-minute traffic light stays part of the trip.
      at(11, 44.82, 0),
      at(12, 44.83, 40),
      at(13, 44.84, 30),
      at(14, 44.84, 0),
      at(18, 44.84, 0),
      at(22, 44.84, 0),
    ],
    5 * 60_000,
  )
  expect(summary.activities.map((activity) => activity.kind)).toEqual([
    'stop',
    'trip',
    'stop',
  ])
  expect(summary.stopCount).toBe(2)
  expect(summary.movingMs).toBe(6 * 60_000)
  expect(summary.stoppedMs).toBe(16 * 60_000)
  expect(summary.maxSpeedKmh).toBe(40)
  expect(summary.distanceKm).toBeGreaterThan(3)
  expect(summary.distanceKm).toBeLessThan(3.6)
  expect(summary.averageSpeedKmh).toBeCloseTo(summary.distanceKm * 10)
})

it('treats parked reporting gaps as stops and drops drift and invalid fixes', () => {
  const summary = summarizeGpsActivity(
    [
      at(0, 44.8, 0),
      // Twenty quiet minutes at the same place are still one stop.
      at(20, 44.8, 0),
      // A speed spike that moves 20 m is drift inside the stop.
      at(21, 44.8002, 9),
      at(22, 44.8, 0),
      at(23, 10, 0, false),
      at(30, 44.8, 0),
    ],
    5 * 60_000,
  )
  expect(summary.activities).toEqual([
    expect.objectContaining({
      kind: 'stop',
      startAt: at(0, 0, 0).fixAt,
      endAt: at(30, 0, 0).fixAt,
    }),
  ])
  expect(summary.distanceKm).toBe(0)
})

it('does not count a reporting gap that ends elsewhere', () => {
  const summary = summarizeGpsActivity(
    [at(0, 44.8, 0), at(10, 44.8, 0), at(40, 44.9, 0), at(50, 44.9, 0)],
    5 * 60_000,
  )
  expect(summary.activities).toHaveLength(2)
  expect(summary.stoppedMs).toBe(20 * 60_000)
  expect(summary.movingMs).toBe(0)
})

it('interpolates playback between fixes and waits across unrecorded jumps', () => {
  const fixes = [at(0, 44.8, 20), at(1, 44.82, 40), at(30, 45, 0)]
  const start = fixes[0].fixAt.getTime()
  expect(gpsPlaybackFrame([], start)).toBeNull()
  const middle = gpsPlaybackFrame(fixes, start + 30_000)
  expect(middle?.longitude).toBeCloseTo(44.81)
  expect(middle?.speedKmh).toBeCloseTo(30)
  expect(middle?.bearing).toBeCloseTo(90, 0)
  expect(gpsPlaybackFrame(fixes, start + 10 * 60_000)).toEqual({
    latitude: 41.7,
    longitude: 44.82,
    speedKmh: 0,
    bearing: null,
  })
  expect(gpsPlaybackFrame(fixes, start - 1)?.longitude).toBe(44.8)
  expect(gpsPlaybackFrame(fixes, start + 99 * 60_000)?.longitude).toBe(45)
})
