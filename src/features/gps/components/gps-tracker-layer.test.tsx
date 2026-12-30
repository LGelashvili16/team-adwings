import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { gpsPinSpacing } from '../gps.rules'
import { GpsTrackerLayer } from './gps-tracker-layer'
import type { ReactNode } from 'react'
import type { GpsLocatedDevice } from '../gps.queries'

const { map } = vi.hoisted(() => ({
  map: {
    on: vi.fn(),
    off: vi.fn(),
    easeTo: vi.fn(),
    getZoom: () => 14,
    // One pixel per thousandth of a degree keeps the expected shifts readable.
    project: ([x, y]: [number, number]) => ({ x: x * 1000, y: y * 1000 }),
  },
}))
vi.mock('#/components/ui/map', () => ({
  useMap: () => ({ map, loaded: true }),
  MapMarker: ({
    children,
    offsetX,
  }: {
    children: ReactNode
    offsetX: number
  }) => (
    <div data-testid="marker" data-offset={offsetX}>
      {children}
    </div>
  ),
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}))

const office = { longitude: 44.79, latitude: 41.78 }
const device: GpsLocatedDevice = {
  id: '019abb95-5882-78b2-94c1-83d1093b44ca',
  name: 'GPS 1',
  reportedId: '009590038494',
  phone: null,
  enabled: true,
  version: 1,
  lastContactAt: new Date('2026-12-30T09:00:00Z'),
  batteryPercent: 72,
  position: {
    ...office,
    fixAt: new Date('2026-12-30T09:00:00Z'),
    speedKmh: 0,
    satellites: 12,
  },
}

it('moves a tracker beside the host map pin and centers the moved pin when selected', () => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: true })
  const layer = (selectedId: string | null, fixedPins = [office]) => (
    <GpsTrackerLayer
      devices={[device]}
      selectedId={selectedId}
      onSelect={vi.fn()}
      fixedPins={fixedPins}
    />
  )
  const view = render(layer(null, []))
  const offset = () => screen.getByTestId('marker').dataset.offset
  const line = () => document.querySelector('[data-position-line]')
  expect(offset()).toBe('0')
  expect(line()).toBeNull()

  view.rerender(layer(null))
  expect(offset()).toBe(String(gpsPinSpacing))
  expect(line()).not.toBeNull()

  view.rerender(layer(device.id))
  expect(map.easeTo).toHaveBeenCalledWith(
    expect.objectContaining({
      center: [office.longitude, office.latitude],
      offset: [-gpsPinSpacing, 90],
    }),
  )
})
