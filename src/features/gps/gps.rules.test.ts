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
