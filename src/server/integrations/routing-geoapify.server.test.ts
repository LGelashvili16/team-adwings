import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  RoutingUnavailableError,
  geoapifyRoutingKey,
  requestGeoapifyRoute,
} from './routing-geoapify.server'

vi.mock('@tanstack/react-start/server-only', () => ({}))

const office = { latitude: 41.7151, longitude: 44.8271 }
const site = { latitude: 41.6417, longitude: 41.6367 }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Geoapify routing', () => {
  it('reads the road distance and drive time of the first route', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          features: [{ properties: { distance: 372456.4, time: 16230.6 } }],
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(
      requestGeoapifyRoute('test_key_1234567890', office, site),
    ).resolves.toEqual({ meters: 372456, seconds: 16231 })
    const url = new URL(fetchMock.mock.calls[0][0] as URL)
    expect(url.pathname).toBe('/v1/routing')
    expect(url.searchParams.get('waypoints')).toBe(
      '41.7151,44.8271|41.6417,41.6367',
    )
    expect(url.searchParams.get('mode')).toBe('drive')
  })

  it('turns provider errors and malformed answers into a safe unavailable error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: 503 })),
    )
    await expect(
      requestGeoapifyRoute('test_key_1234567890', office, site),
    ).rejects.toBeInstanceOf(RoutingUnavailableError)
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ features: [] }), { status: 200 }),
        ),
    )
    await expect(
      requestGeoapifyRoute('test_key_1234567890', office, site),
    ).rejects.toBeInstanceOf(RoutingUnavailableError)
  })

  it('uses only a well-formed key', () => {
    vi.stubEnv('GEOAPIFY_API_KEY', '')
    expect(geoapifyRoutingKey()).toBeNull()
    vi.stubEnv('GEOAPIFY_API_KEY', 'bad key')
    expect(geoapifyRoutingKey()).toBeNull()
    vi.stubEnv('GEOAPIFY_API_KEY', 'test_key_1234567890')
    expect(geoapifyRoutingKey()).toBe('test_key_1234567890')
  })
})
