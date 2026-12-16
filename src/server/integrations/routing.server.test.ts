import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestTravelRoute, travelRouteProviders } from './routing.server'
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
): RoutingProvider {
  return {
    name,
    request: vi.fn(() =>
      answer === 'route'
        ? Promise.resolve({ meters, seconds: 900 })
        : Promise.reject(new Error('down')),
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
      requestTravelRoute(
        [provider('osrm', 'fail'), geoapify],
        office,
        site,
      ),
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
