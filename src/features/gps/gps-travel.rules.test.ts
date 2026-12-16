import { describe, expect, it } from 'vitest'
import {
  GPS_TRAVEL_TRIP_LIMIT_MS,
  buildTravelLegs,
  planTravelLeg,
  tbilisiShare,
} from './gps-travel.rules'
import type {
  OfficeCrossingAnchor,
  TravelPlanRules,
  VisitAnchor,
} from './gps-travel.rules'

// Times are Tbilisi (UTC+4) wall clock written as UTC instants.
const at = (time: string, day = '2026-12-10') =>
  new Date(`${day}T${time}:00+04:00`)
const office = { latitude: 41.7151, longitude: 44.8271 }
const point = (latitude: number, longitude: number) => ({
  latitude,
  longitude,
})
const exit = (
  id: string,
  time: string,
  day?: string,
): OfficeCrossingAnchor => ({
  crossingId: id,
  kind: 'exit',
  at: at(time, day),
  point: office,
})
const entry = (
  id: string,
  time: string,
  day?: string,
): OfficeCrossingAnchor => ({
  crossingId: id,
  kind: 'entry',
  at: at(time, day),
  point: office,
})
const visit = (
  id: string,
  from: string,
  to: string | null,
  site = point(41.6, 44.9),
): VisitAnchor => ({
  visitId: id,
  jobId: `job-${id}`,
  entryAt: at(from),
  exitAt: to === null ? null : at(to),
  point: site,
})
const rules: TravelPlanRules = {
  citySpeedKmh: 65,
  highwaySpeedKmh: 100,
  bufferMinutes: 0,
  roadFactorPercent: 130,
  reviewThresholdMinutes: 60,
}

describe('travel legs', () => {
  it('builds the outbound and return leg of a single job', () => {
    const legs = buildTravelLegs({
      crossings: [exit('out', '18:05'), entry('in', '23:10')],
      visits: [visit('a', '19:40', '21:30')],
      officePoint: office,
      now: at('23:30'),
    })
    expect(legs).toEqual([
      expect.objectContaining({
        originKind: 'office_exit',
        originCrossingId: 'out',
        destinationKind: 'visit_entry',
        destinationVisitId: 'a',
        crewVisitIds: ['a'],
        departedAt: at('18:05'),
        arrivedAt: at('19:40'),
        officeDistanceJobId: 'job-a',
      }),
      expect.objectContaining({
        originKind: 'visit_exit',
        originVisitId: 'a',
        destinationKind: 'office_entry',
        destinationCrossingId: 'in',
        crewVisitIds: ['a'],
        departedAt: at('21:30'),
        arrivedAt: at('23:10'),
        officeDistanceJobId: 'job-a',
      }),
    ])
    // About 15 km between the office and the site, straight line.
    expect(legs[0].straightLineMeters).toBeGreaterThan(14000)
    expect(legs[0].straightLineMeters).toBe(legs[1].straightLineMeters)
  })

  it('chains office -> A -> B -> C -> office into four legs, each earned by its destination crew', () => {
    const legs = buildTravelLegs({
      crossings: [exit('out', '18:00'), entry('in', '23:50')],
      visits: [
        visit('a', '18:40', '19:30', point(41.7, 44.9)),
        visit('b', '19:50', '20:40', point(41.75, 44.95)),
        visit('c', '21:10', '22:30', point(41.8, 45.0)),
      ],
      officePoint: office,
      now: at('23:55'),
    })
    expect(
      legs.map((leg) => [
        leg.originKind,
        leg.destinationKind,
        leg.crewVisitIds,
        leg.officeDistanceJobId,
      ]),
    ).toEqual([
      ['office_exit', 'visit_entry', ['a'], 'job-a'],
      ['visit_exit', 'visit_entry', ['b'], null],
      ['visit_exit', 'visit_entry', ['c'], null],
      ['visit_exit', 'office_entry', ['c'], 'job-c'],
    ])
  })

  it('treats overlapping zones as one stop whose crews travel once', () => {
    const legs = buildTravelLegs({
      crossings: [exit('out', '18:00'), entry('in', '22:00')],
      visits: [visit('a', '19:00', '20:00'), visit('b', '19:10', '20:30')],
      officePoint: office,
      now: at('22:10'),
    })
    expect(legs).toHaveLength(2)
    expect(legs[0]).toMatchObject({
      destinationVisitId: 'a',
      crewVisitIds: ['a', 'b'],
    })
    expect(legs[1]).toMatchObject({
      originVisitId: 'b',
      departedAt: at('20:30'),
      crewVisitIds: ['a', 'b'],
    })
  })

  it('waits while a stay is open or the return is still within the trip limit', () => {
    const open = buildTravelLegs({
      crossings: [exit('out', '18:00')],
      visits: [visit('a', '19:00', null)],
      officePoint: office,
      now: at('20:00'),
    })
    expect(open.map((leg) => leg.originKind)).toEqual(['office_exit'])

    const waiting = buildTravelLegs({
      crossings: [exit('out', '18:00')],
      visits: [visit('a', '19:00', '21:00')],
      officePoint: office,
      now: at('23:00'),
    })
    expect(waiting.map((leg) => leg.originKind)).toEqual(['office_exit'])
  })

  it('closes the trip without a return once the trip limit passes, or at the next office exit', () => {
    const exitAt = at('21:00')
    const parked = buildTravelLegs({
      crossings: [exit('out', '18:00')],
      visits: [visit('a', '19:00', '21:00')],
      officePoint: office,
      now: new Date(exitAt.getTime() + GPS_TRAVEL_TRIP_LIMIT_MS + 1000),
    })
    expect(parked[1]).toMatchObject({
      destinationKind: 'not_returned',
      arrivedAt: null,
      toPoint: office,
      officeDistanceJobId: 'job-a',
    })

    const nextMorning = buildTravelLegs({
      crossings: [exit('out', '18:00'), exit('out2', '09:00', '2026-12-11')],
      visits: [visit('a', '19:00', '21:00')],
      officePoint: office,
      now: at('09:30', '2026-12-11'),
    })
    expect(nextMorning[1].destinationKind).toBe('not_returned')
  })

  it('ignores a job inside the office zone, so the return goes to the last real job crew', () => {
    // Real case of 2026-12-13: a job created about 60 m from the office.
    const atOffice = visit('o', '01:00', '01:00', point(41.78206, 44.79307))
    atOffice.entryAt = at('00:30')
    const legs = buildTravelLegs({
      crossings: [exit('out', '01:00'), entry('in', '15:58')],
      visits: [
        atOffice,
        visit('g', '01:51', '15:28', point(41.6958, 44.7966)),
        { ...visit('o2', '15:58', '17:23', point(41.78206, 44.79307)) },
      ],
      officePoint: point(41.782573, 44.793243),
      officeRadiusMeters: 100,
      now: at('23:00'),
    })
    expect(
      legs.map((leg) => [
        leg.originKind,
        leg.destinationKind,
        leg.crewVisitIds,
      ]),
    ).toEqual([
      ['office_exit', 'visit_entry', ['g']],
      ['visit_exit', 'office_entry', ['g']],
    ])
  })

  it('pays no leg for an office round trip without a job', () => {
    expect(
      buildTravelLegs({
        crossings: [exit('out', '12:00'), entry('in', '13:00')],
        visits: [],
        officePoint: office,
        now: at('14:00'),
      }),
    ).toEqual([])
  })
})

describe('Tbilisi share of a leg', () => {
  it('is 1 inside the city, 0 outside it and a part for a leg leaving it', () => {
    expect(tbilisiShare(office, point(41.79, 44.81))).toBe(1)
    expect(tbilisiShare(point(41.98, 44.11), point(42.25, 42.7))).toBe(0)
    // Office to Gori: the first part of the straight line is in Tbilisi.
    const share = tbilisiShare(office, point(41.98, 44.11))
    expect(share).toBeGreaterThan(0.1)
    expect(share).toBeLessThan(0.5)
  })
})

describe('travel plan', () => {
  const plan = (overrides: Partial<Parameters<typeof planTravelLeg>[0]>) =>
    planTravelLeg({
      from: null,
      to: null,
      straightLineMeters: 50000,
      overrideMeters: null,
      route: null,
      departedAt: at('18:05'),
      arrivedAt: at('18:45'),
      rules,
      ...overrides,
    })

  it('uses the road route and pays the actual time when the crew is faster', () => {
    expect(plan({ route: { meters: 41000, seconds: 45 * 60 } })).toEqual({
      distanceSource: 'route',
      plannedMeters: 41000,
      plannedSeconds: 45 * 60,
      actualSeconds: 40 * 60,
      paidSeconds: 40 * 60,
      flags: [],
    })
  })

  it('pays the planned time for a detour home and flags it beyond the review threshold', () => {
    const detour = plan({
      route: { meters: 41000, seconds: 45 * 60 },
      arrivedAt: at('21:05'),
    })
    expect(detour.paidSeconds).toBe(45 * 60)
    expect(detour.flags).toEqual(['over_planned'])
  })

  it('without a route, plans the road at 65 km/h inside Tbilisi and 100 km/h outside it', () => {
    // 10 km straight inside the city is 13 km by road: 12 minutes at 65 km/h.
    expect(
      plan({
        from: office,
        to: point(41.79, 44.81),
        straightLineMeters: 10000,
        arrivedAt: at('19:00'),
      }),
    ).toMatchObject({
      distanceSource: 'computed',
      plannedMeters: 13000,
      plannedSeconds: 12 * 60,
    })
    // 50 km straight outside it (points unknown count as outside) is 65 km: 39 minutes at 100 km/h.
    expect(plan({ arrivedAt: at('20:00') })).toMatchObject({
      plannedMeters: 65000,
      plannedSeconds: 39 * 60,
      paidSeconds: 39 * 60,
    })
  })

  it('uses HR distance at the route speed, or at the highway speed without a route', () => {
    expect(
      plan({
        overrideMeters: 60000,
        route: { meters: 40000, seconds: 40 * 60 },
        arrivedAt: at('20:00'),
      }),
    ).toMatchObject({
      distanceSource: 'hr_override',
      plannedMeters: 60000,
      plannedSeconds: 60 * 60,
    })
    expect(
      plan({ overrideMeters: 120000, arrivedAt: at('21:00') }),
    ).toMatchObject({ plannedSeconds: 72 * 60 })
  })

  it('adds the buffer when the company sets one', () => {
    expect(
      plan({
        route: { meters: 41000, seconds: 45 * 60 },
        arrivedAt: at('20:00'),
        rules: { ...rules, bufferMinutes: 10 },
      }).plannedSeconds,
    ).toBe(55 * 60)
  })

  it('pays the planned return when the vehicle never came back', () => {
    expect(
      plan({ route: { meters: 41000, seconds: 45 * 60 }, arrivedAt: null }),
    ).toMatchObject({
      actualSeconds: null,
      paidSeconds: 45 * 60,
      flags: ['not_returned'],
    })
  })

  it('pays nothing until a job without coordinates gets a distance', () => {
    expect(plan({ straightLineMeters: null })).toMatchObject({
      distanceSource: 'unknown',
      plannedMeters: null,
      paidSeconds: 0,
      flags: ['no_distance'],
    })
  })
})
