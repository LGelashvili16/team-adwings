import { afterEach, describe, expect, it, vi } from 'vitest'
import { RoutingUnavailableError } from './routing-geoapify.server'
import {
  osrmRoutingBaseUrl,
  requestOsrmRoute,
  requestOsrmRouteLine,
  thinRouteLine,
} from './routing-osrm.server'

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

  it('asks for the full GeoJSON line for the trip map and thins it', async () => {
    // A zigzag every point, about 100 m wide, so no point can be dropped without leaving the road.
    const coordinates = Array.from({ length: 3000 }, (_, index) => [
      44.8 - index / 1000,
      41.7 + (index % 2) / 1000,
    ])
    const fetchMock = vi.fn().mockResolvedValue(
      osrmAnswer({
        code: 'Ok',
        routes: [
          {
            distance: 372456.4,
            duration: 16230.6,
            geometry: { type: 'LineString', coordinates },
          },
        ],
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const answer = await requestOsrmRouteLine('http://osrm:5000', office, site)
    expect(answer.route).toEqual({ meters: 372456, seconds: 16231 })
    expect(answer.line.length).toBeLessThanOrEqual(2000)
    expect(answer.line[0]).toEqual(coordinates[0])
    expect(answer.line.at(-1)).toEqual(coordinates.at(-1))
    const url = new URL(fetchMock.mock.calls[0][0] as URL)
    expect(url.searchParams.get('overview')).toBe('full')
    expect(url.searchParams.get('geometries')).toBe('geojson')
    expect(url.searchParams.get('steps')).toBe('false')
    expect(
      thinRouteLine([
        [1, 2],
        [3, 4],
      ]),
    ).toEqual([
      [1, 2],
      [3, 4],
    ])
  })

  it('thins a line without cutting its corners', () => {
    // A straight road east, a right-angle turn, then a straight road north, 4000 points in all.
    const east = Array.from({ length: 2000 }, (_, index): [number, number] => [
      44.7 + index / 100_000,
      41.7,
    ])
    const corner = east.at(-1) ?? [0, 0]
    const north = Array.from({ length: 2000 }, (_, index): [number, number] => [
      corner[0],
      41.7 + (index + 1) / 100_000,
    ])
    const thinned = thinRouteLine([...east, ...north])
    expect(thinned.length).toBeLessThan(10)
    // The corner itself is kept, so the drawn line turns where the road turns.
    expect(thinned).toContainEqual(corner)
    expect(thinned[0]).toEqual(east[0])
    expect(thinned.at(-1)).toEqual(north.at(-1))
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
