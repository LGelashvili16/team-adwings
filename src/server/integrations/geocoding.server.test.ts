// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { geocodingConfiguration } from './geocoding.server'

vi.mock('@tanstack/react-start/server-only', () => ({}))
const apiKey = 'test-key-0123456789abcdef'
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
function settings(values: Record<string, string>) {
  for (const name of [
    'GEOCODING_ENABLED',
    'GEOCODING_PROVIDER',
    'GEOCODING_FALLBACK_PROVIDER',
    'GEOCODING_BASE_URL',
    'GEOAPIFY_API_KEY',
  ])
    vi.stubEnv(name, values[name] ?? '')
}
describe('geocoding configuration', () => {
  it('defaults to the public Photon server with its one-second spacing', () => {
    settings({})
    const config = geocodingConfiguration()
    expect(config.enabled).toBe(true)
    expect(config.providers).toEqual([
      expect.objectContaining({
        name: 'photon',
        identity: 'https://photon.komoot.io',
        requestIntervalMs: 1100,
      }),
    ])
  })
  it('uses our own Photon first and Geoapify as the fallback without exposing the key', () => {
    settings({
      GEOCODING_BASE_URL: 'http://photon:2322/',
      GEOCODING_FALLBACK_PROVIDER: 'geoapify',
      GEOAPIFY_API_KEY: apiKey,
    })
    const { providers } = geocodingConfiguration()
    expect(
      providers.map(({ name, identity, requestIntervalMs }) => ({
        name,
        identity,
        requestIntervalMs,
      })),
    ).toEqual([
      { name: 'photon', identity: 'http://photon:2322', requestIntervalMs: 0 },
      { name: 'geoapify', identity: 'geoapify:v1', requestIntervalMs: 250 },
    ])
    expect(JSON.stringify(providers)).not.toContain(apiKey)
  })
  it('turns search off and names only the invalid setting when Geoapify has no key', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    settings({ GEOCODING_PROVIDER: 'geoapify' })
    expect(geocodingConfiguration()).toEqual({ enabled: false, providers: [] })
    settings({
      GEOCODING_PROVIDER: 'photon',
      GEOCODING_FALLBACK_PROVIDER: 'photon',
    })
    expect(geocodingConfiguration().enabled).toBe(false)
    // Reported once per process so a broken setting does not flood the logs.
    expect(log).toHaveBeenCalledOnce()
    expect(log.mock.calls[0][0]).toContain('GEOAPIFY_API_KEY')
  })
})
