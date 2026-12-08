// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GeocodingUnavailableError } from './geocoding-http.server'
import { requestGeoapify } from './geocoding-geoapify.server'

vi.mock('@tanstack/react-start/server-only', () => ({}))
const apiKey = 'test-key-0123456789abcdef'
const street = {
  place_id: `51${'a'.repeat(200)}`,
  lon: 44.74512,
  lat: 41.71983,
  street: 'უნივერსიტეტის ქუჩა',
  city: 'თბილისი',
  country_code: 'ge',
  result_type: 'street',
}
afterEach(() => vi.unstubAllGlobals())
describe('Geoapify adapter', () => {
  it('searches inside Georgia in Georgian and maps street results', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(Response.json({ results: [street] }))
    vi.stubGlobal('fetch', fetcher)
    const result = await requestGeoapify(
      apiKey,
      { kind: 'search', q: 'უნივერსიტეტის' },
      'default',
    )
    const url = fetcher.mock.calls[0][0] as URL
    expect(url.origin).toBe('https://api.geoapify.com')
    expect(url.pathname).toBe('/v1/geocode/search')
    expect(url.searchParams.get('text')).toBe('უნივერსიტეტის')
    expect(url.searchParams.get('lang')).toBe('ka')
    expect(url.searchParams.get('format')).toBe('json')
    expect(url.searchParams.get('filter')).toBe(
      'countrycode:ge|rect:39.9,41,46.8,43.7',
    )
    expect(fetcher.mock.calls[0][1]).toMatchObject({ redirect: 'error' })
    expect(result).toEqual([
      {
        sourceId: expect.stringMatching(/^G:[0-9a-f]{32}$/),
        longitude: 44.74512,
        latitude: 41.71983,
        name: 'უნივერსიტეტის ქუჩა',
        street: 'უნივერსიტეტის ქუჩა',
        city: 'თბილისი',
        houseNumber: '',
        countryCode: 'GE',
        isStreet: true,
      },
    ])
  })
  it('gives the same place the same identity in both languages for reverse lookups', async () => {
    const building = {
      ...street,
      place_id: '51building',
      result_type: 'building',
      housenumber: '12',
    }
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ results: [building] }))
      .mockResolvedValueOnce(
        Response.json({
          results: [
            { ...building, street: 'University Street', city: 'Tbilisi' },
          ],
        }),
      )
    vi.stubGlobal('fetch', fetcher)
    const position = {
      kind: 'reverse',
      longitude: 44.8,
      latitude: 41.7,
    } as const
    const [local] = await requestGeoapify(apiKey, position, 'default')
    const [english] = await requestGeoapify(apiKey, position, 'en')
    const url = fetcher.mock.calls[1][0] as URL
    expect(url.pathname).toBe('/v1/geocode/reverse')
    expect(url.searchParams.get('lang')).toBe('en')
    expect(url.searchParams.get('lat')).toBe('41.7')
    expect(local.sourceId).toBe(english.sourceId)
    expect(local).toMatchObject({ isStreet: false, houseNumber: '12' })
  })
  it('treats rate limits as provider failures and a rejected key as a plain failure', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(Response.json({ features: [] }))
    vi.stubGlobal('fetch', fetcher)
    const failure = () =>
      requestGeoapify(apiKey, { kind: 'search', q: 'Tbilisi' }, 'en').catch(
        (error: unknown) => error,
      )
    for (const providerFailure of [true, false, false]) {
      const error = await failure()
      expect(error).toBeInstanceOf(GeocodingUnavailableError)
      expect((error as GeocodingUnavailableError).providerFailure).toBe(
        providerFailure,
      )
      // The key travels only in the request URL, never in the error.
      expect(String(error)).not.toContain(apiKey)
    }
  })
})
