import { expect, it } from 'vitest'
import {
  formatGpsFixAge,
  gpsPinSpacing,
  gpsTrackerLabel,
  isGpsFixStale,
  spreadTrackerPins,
} from './gps.rules'

const now = Date.parse('2026-11-21T12:00:00Z')
const ago = (minutes: number) => new Date(now - minutes * 60_000)

it.each([
  [0, 'აქტიური'],
  [5, '5 წუთის წინ'],
  [125, '2 საათის წინ'],
  [3 * 24 * 60, '3 დღის წინ'],
])('describes a fix from %s minutes ago', (minutes, text) => {
  expect(formatGpsFixAge(ago(minutes), now)).toBe(text)
})

it('marks fixes older than thirty minutes as stale', () => {
  expect(isGpsFixStale(ago(30), now)).toBe(false)
  expect(isGpsFixStale(ago(31), now)).toBe(true)
})

it.each([
  ['GPS მოწყობილობა 4', '4'],
  ['Ford Transit AB-123-CD', '123'],
  ['ტრეკერი 9590089276', '276'],
  ['თეთრი ფურგონი', 'თფ'],
  ['ფურგონი', 'ფ'],
])('labels the pin of %s as %s', (name, label) => {
  expect(gpsTrackerLabel(name)).toBe(label)
})

it('leaves pins that do not overlap in place', () => {
  expect(
    spreadTrackerPins([
      { x: 0, y: 0 },
      { x: gpsPinSpacing, y: 0 },
      { x: 0, y: gpsPinSpacing },
    ]),
  ).toEqual([0, 0, 0])
})

it('spreads trackers at one spot into a row centered on it', () => {
  const [first, second, third] = spreadTrackerPins(
    Array.from({ length: 3 }, () => ({ x: 200, y: 80 })),
  )
  expect(second - first).toBeGreaterThanOrEqual(gpsPinSpacing - 2)
  expect(third - second).toBeGreaterThanOrEqual(gpsPinSpacing - 2)
  expect(Math.abs(first + second + third)).toBeLessThanOrEqual(2)
})

it('moves a tracker aside for a fixed pin and leaves a clear one in place', () => {
  const office = { x: 200, y: 80 }
  expect(
    spreadTrackerPins(
      [
        { x: 204, y: 80 },
        { x: 190, y: 80 + gpsPinSpacing },
      ],
      [office],
    ),
  ).toEqual([gpsPinSpacing - 4, 0])
})

it('lines trackers up on both sides of the fixed pin they share a spot with', () => {
  const spot = { x: 200, y: 80 }
  const offsets = spreadTrackerPins([spot, spot, spot, spot], [spot])
  expect(offsets.sort((a, b) => a - b)).toEqual([-100, -50, 50, 100])
})

it('never overlaps trackers squeezed between two fixed pins', () => {
  const between = { x: 60, y: 0 }
  const fixed = [0, 120]
  const xs = spreadTrackerPins(
    [between, between],
    fixed.map((x) => ({ x, y: 0 })),
  ).map((offset) => between.x + offset)
  expect(Math.abs(xs[0] - xs[1])).toBeGreaterThanOrEqual(gpsPinSpacing)
  for (const x of xs)
    for (const pin of fixed)
      expect(Math.abs(x - pin)).toBeGreaterThanOrEqual(gpsPinSpacing)
})

it('keeps a tracker at its real position when packed jobs leave no gap nearby', () => {
  const jobs = Array.from({ length: 11 }, (_, index) => ({
    x: index * 40,
    y: 0,
  }))
  expect(spreadTrackerPins([{ x: 200, y: 0 }], jobs)).toEqual([0])
})

it('keeps the left-to-right order of close trackers', () => {
  const points = [
    { x: 110, y: 0 },
    { x: 100, y: 10 },
  ]
  const [right, left] = spreadTrackerPins(points)
  expect(points[0].x + right).toBeGreaterThan(points[1].x + left)
  expect(right).toBeGreaterThan(0)
  expect(left).toBeLessThan(0)
})
