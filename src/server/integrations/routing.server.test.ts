import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  requestTravelRoute,
  requestTravelRouteLine,
  travelRouteProviders,
} from './routing.server'
import type { RoutingProvider } from './routing.server'

vi.mock('@tanstack/react-start/server-only', () => ({}))

const office = { latitude: 41.7151, longitude: 44.8271 }
const site = { latitude: 41.7, longitude: 44.79 }

afterEach(() => {
  vi.unstubAllEnvs()
})

function provider(
  name: RoutingProvider['name'],
  answer: 'route' | 'fail',
  meters = 9100,
  /** The road line it draws; null when it cannot (for example OSRM without route geometry). */
  line: Array<[number, number]> | null = null,
): RoutingProvider {
  return {
    name,
    request: vi.fn(() =>
      answer === 'route'
        ? Promise.resolve({ meters, seconds: 900 })
        : Promise.reject(new Error('down')),
    ),
    requestLine: vi.fn(() =>
      answer === 'route' && line
        ? Promise.resolve({ route: { meters, seconds: 900 }, line })
        : Promise.reject(new Error('no line')),
    ),
  }
}

describe('travel route providers', () => {
  it('lists OSRM before Geoapify, each only when configured', () => {
    vi.stubEnv('ROUTING_OSRM_URL', '')
    vi.stubEnv('GEOAPIFY_API_KEY', '')
    expect(travelRouteProviders()).toEqual([])
    vi.stubEnv('GEOAPIFY_API_KEY', 'test_key_1234567890')
    expect(travelRouteProviders().map((item) => item.name)).toEqual([
      'geoapify',
    ])
    vi.stubEnv('ROUTING_OSRM_URL', 'http://osrm:5000')
    expect(travelRouteProviders().map((item) => item.name)).toEqual([
      'osrm',
      'geoapify',
    ])
  })

  it('takes OSRM when it answers and does not ask Geoapify', async () => {
    const osrm = provider('osrm', 'route', 8800)
    const geoapify = provider('geoapify', 'route')
    await expect(
      requestTravelRoute([osrm, geoapify], office, site),
    ).resolves.toEqual({
      provider: 'osrm',
      route: { meters: 8800, seconds: 900 },
    })
    expect(geoapify.request).not.toHaveBeenCalled()
  })

  it('falls back to Geoapify when OSRM is down, and gives up when both are', async () => {
    const geoapify = provider('geoapify', 'route')
    await expect(
      requestTravelRoute([provider('osrm', 'fail'), geoapify], office, site),
    ).resolves.toEqual({
      provider: 'geoapify',
      route: { meters: 9100, seconds: 900 },
    })
    await expect(
      requestTravelRoute(
        [provider('osrm', 'fail'), provider('geoapify', 'fail')],
        office,
        site,
      ),
    ).resolves.toBeNull()
    await expect(requestTravelRoute([], office, site)).resolves.toBeNull()
  })
})

describe('route with its road line', () => {
  const road: Array<[number, number]> = [
    [44.8271, 41.7151],
    [44.79, 41.7],
  ]

  it('returns the first provider that draws the road line', async () => {
    await expect(
      requestTravelRouteLine(
        [provider('osrm', 'route', 8800, road)],
        office,
        site,
      ),
    ).resolves.toEqual({
      provider: 'osrm',
      route: { meters: 8800, seconds: 900 },
      line: road,
    })
  })

  it('asks Geoapify for the line when OSRM still runs without route geometry', async () => {
    const answer = await requestTravelRouteLine(
      [
        provider('osrm', 'route', 8800),
        provider('geoapify', 'route', 9100, road),
      ],
      office,
      site,
    )
    expect(answer).toEqual({
      provider: 'geoapify',
      route: { meters: 9100, seconds: 900 },
      line: road,
    })
  })

  it('keeps the exact distance without a line when no provider can draw one', async () => {
    await expect(
      requestTravelRouteLine([provider('osrm', 'route', 8800)], office, site),
    ).resolves.toEqual({
      provider: 'osrm',
      route: { meters: 8800, seconds: 900 },
      line: null,
    })
  })

  it('returns null when every provider is down', async () => {
    await expect(
      requestTravelRouteLine([provider('osrm', 'fail')], office, site),
    ).resolves.toBeNull()
  })
})
