import { describe, expect, it } from 'vitest'
import { findJobTripStart } from './attendance-gps-departure.rules'
import type { GpsActivityFix } from '#/features/gps/gps-track'

type Point = { latitude: number; longitude: number }
const yard = { latitude: 41.7, longitude: 44.8 }
const shop = { latitude: 41.75, longitude: 44.85 }
const site = { latitude: 41.8, longitude: 44.9 }
const at = (clock: string) => new Date(`2026-12-15T${clock}:00Z`)

/** Parked fixes every 2 minutes, speed 0, always including the end time. */
function park(from: string, to: string, point: Point): GpsActivityFix[] {
  const fixes: GpsActivityFix[] = []
  const end = at(to).getTime()
  for (let t = at(from).getTime(); t < end; t += 120_000)
    fixes.push({ fixAt: new Date(t), valid: true, speedKmh: 0, ...point })
  fixes.push({ fixAt: new Date(end), valid: true, speedKmh: 0, ...point })
  return fixes
}
/** Driving fixes every 30 seconds at 40 km/h, moving in a straight line. */
function drive(from: string, to: string, a: Point, b: Point): GpsActivityFix[] {
  const start = at(from).getTime()
  const end = at(to).getTime()
  const fixes: GpsActivityFix[] = []
  for (let t = start + 30_000; t < end; t += 30_000) {
    const ratio = (t - start) / (end - start)
    fixes.push({
      fixAt: new Date(t),
      valid: true,
      speedKmh: 40,
      latitude: a.latitude + (b.latitude - a.latitude) * ratio,
      longitude: a.longitude + (b.longitude - a.longitude) * ratio,
    })
  }
  return fixes
}
const route = (...parts: GpsActivityFix[][]) => parts.flat()

describe('trip start of a job vehicle (GPS fallback)', () => {
  it('ends a short trip where the vehicle left its parking place', () => {
    expect(
      findJobTripStart({
        fixes: route(
          park('17:00', '19:30', yard),
          drive('19:30', '20:00', yard, site),
          park('20:00', '20:10', site),
        ),
        sessionStartedAt: at('19:00'),
        arrivedAt: at('20:05'),
      }),
    ).toEqual({ kind: 'closed', departedAt: at('19:30'), stops: [] })
  })

  it('keeps traffic pauses under 10 minutes inside a long trip', () => {
    const middle = { latitude: 41.76, longitude: 44.86 }
    expect(
      findJobTripStart({
        fixes: route(
          park('17:00', '19:30', yard),
          drive('19:30', '20:30', yard, middle),
          park('20:30', '20:36', middle),
          drive('20:36', '21:30', middle, site),
          park('21:30', '21:40', site),
        ),
        sessionStartedAt: at('19:00'),
        arrivedAt: at('21:35'),
      }),
    ).toEqual({ kind: 'closed', departedAt: at('19:30'), stops: [] })
  })

  it('walks back over a 20 minute shop stop and lists it for HR', () => {
    expect(
      findJobTripStart({
        fixes: route(
          park('17:00', '19:30', yard),
          drive('19:30', '19:45', yard, shop),
          park('19:45', '20:05', shop),
          drive('20:05', '20:30', shop, site),
          park('20:30', '20:40', site),
        ),
        sessionStartedAt: at('19:00'),
        arrivedAt: at('20:35'),
      }),
    ).toEqual({
      kind: 'closed',
      departedAt: at('19:30'),
      stops: [
        {
          startAt: at('19:45').toISOString(),
          endAt: at('20:05').toISOString(),
        },
      ],
    })
  })

  it('stops the walk at a park of an hour or more', () => {
    expect(
      findJobTripStart({
        fixes: route(
          park('17:00', '19:30', yard),
          drive('19:30', '19:45', yard, shop),
          park('19:45', '20:55', shop),
          drive('20:55', '21:20', shop, site),
          park('21:20', '21:30', site),
        ),
        sessionStartedAt: at('19:00'),
        arrivedAt: at('21:25'),
      }),
    ).toEqual({ kind: 'closed', departedAt: at('20:55'), stops: [] })
  })

  it('ends at the departure after a pickup when the vehicle drove before the session', () => {
    expect(
      findJobTripStart({
        fixes: route(
          park('17:00', '18:30', shop),
          drive('18:30', '18:55', shop, yard),
          park('18:55', '19:10', yard),
          drive('19:10', '19:40', yard, site),
          park('19:40', '19:50', site),
        ),
        sessionStartedAt: at('18:50'),
        arrivedAt: at('19:45'),
      }),
    ).toEqual({ kind: 'closed', departedAt: at('19:10'), stops: [] })
  })

  it('flags, without closing, a trip that started before the session', () => {
    expect(
      findJobTripStart({
        fixes: route(
          park('17:00', '18:30', yard),
          drive('18:30', '19:20', yard, site),
          park('19:20', '19:30', site),
        ),
        sessionStartedAt: at('19:00'),
        arrivedAt: at('19:25'),
      }),
    ).toEqual({ kind: 'flagged', reason: 'trip_before_session' })
  })

  it('flags a trip the tracker did not record', () => {
    expect(
      findJobTripStart({
        fixes: route(
          park('17:00', '19:30', yard),
          park('20:20', '20:30', site),
        ),
        sessionStartedAt: at('19:00'),
        arrivedAt: at('20:25'),
      }),
    ).toEqual({ kind: 'flagged', reason: 'no_clear_trip' })
  })

  it('flags a departure without a recorded standstill before it', () => {
    expect(
      findJobTripStart({
        fixes: route(
          drive('19:30', '20:00', yard, site),
          park('20:00', '20:10', site),
        ),
        sessionStartedAt: at('19:00'),
        arrivedAt: at('20:05'),
      }),
    ).toEqual({ kind: 'flagged', reason: 'no_clear_trip' })
  })
})
