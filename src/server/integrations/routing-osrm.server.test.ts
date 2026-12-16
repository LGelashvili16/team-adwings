import { afterEach, describe, expect, it, vi } from 'vitest'
import { RoutingUnavailableError } from './routing-geoapify.server'
import { osrmRoutingBaseUrl, requestOsrmRoute } from './routing-osrm.server'

vi.mock('@tanstack/react-start/server-only', () => ({}))

const office = { latitude: 41.7151, longitude: 44.8271 }
const site = { latitude: 41.6417, longitude: 41.6367 }

function osrmAnswer(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('OSRM routing', () => {
  it('asks for one car route in lon,lat order and reads its distance and time', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      osrmAnswer({
        code: 'Ok',
        routes: [{ distance: 372456.4, duration: 16230.6, legs: [] }],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(
      requestOsrmRoute('http://osrm:5000', office, site),
    ).resolves.toEqual({ meters: 372456, seconds: 16231 })
    const url = new URL(fetchMock.mock.calls[0][0] as URL)
    expect(url.origin).toBe('http://osrm:5000')
    expect(url.pathname).toBe(
      '/route/v1/driving/44.8271000,41.7151000;41.6367000,41.6417000',
    )
    expect(url.searchParams.get('overview')).toBe('false')
    expect(url.searchParams.get('skip_waypoints')).toBe('true')
  })

  it('turns errors, "no route" and malformed answers into a safe unavailable error', async () => {
    for (const response of [
      osrmAnswer({ code: 'NoRoute', message: 'Impossible route' }, 400),
      osrmAnswer({}, 503),
      osrmAnswer({ code: 'Ok', routes: [] }),
      osrmAnswer({ code: 'Ok', routes: [{ distance: 0, duration: 10 }] }),
    ]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
      await expect(
        requestOsrmRoute('http://osrm:5000', office, site),
      ).rejects.toBeInstanceOf(RoutingUnavailableError)
    }
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('down')))
    await expect(
      requestOsrmRoute('http://osrm:5000', office, site),
    ).rejects.toBeInstanceOf(RoutingUnavailableError)
  })

  it('uses only an empty setting or a plain http(s) origin', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubEnv('ROUTING_OSRM_URL', '')
    expect(osrmRoutingBaseUrl()).toBeNull()
    vi.stubEnv('ROUTING_OSRM_URL', 'http://osrm:5000')
    expect(osrmRoutingBaseUrl()).toBe('http://osrm:5000')
    vi.stubEnv('ROUTING_OSRM_URL', 'http://127.0.0.1:5000/')
    expect(osrmRoutingBaseUrl()).toBe('http://127.0.0.1:5000')
    for (const invalid of [
      'osrm:5000',
      'ftp://osrm:5000',
      'http://user:secret@osrm:5000',
      'http://osrm:5000/route',
      'http://osrm:5000?x=1',
    ]) {
      vi.stubEnv('ROUTING_OSRM_URL', invalid)
      expect(osrmRoutingBaseUrl()).toBeNull()
    }
    // The setting is named once in the log, never its value.
    expect(log).toHaveBeenCalledTimes(1)
    expect(String(log.mock.calls[0][0])).not.toContain('secret')
    log.mockRestore()
  })
})
