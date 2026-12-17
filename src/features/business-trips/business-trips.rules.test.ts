import { describe, expect, it } from 'vitest'
import {
  addTripDays,
  dateRangesOverlap,
  fullRouteTotal,
  memberDrives,
  requiredTripDrives,
  stopIndexOn,
  tripDates,
  tripRangeOn,
  tripShapeIssue,
} from './business-trips.rules'

// Office -> Kutaisi (from 11 January) -> Batumi (from 13 January) -> office, the plan's example.
const stops = [
  { id: 'kutaisi', arrivalDate: '2027-01-11' },
  { id: 'batumi', arrivalDate: '2027-01-13' },
]

describe('trip dates', () => {
  it('lists every day of a trip, both ends included, across a month end', () => {
    expect(tripDates('2027-01-30', '2027-02-02')).toEqual([
      '2027-01-30',
      '2027-01-31',
      '2027-02-01',
      '2027-02-02',
    ])
    expect(addTripDays('2027-01-31', 1)).toBe('2027-02-01')
  })

  it('finds the trip a person is on that day, both ends included', () => {
    const ranges = [
      { title: 'ქუთაისი', startDate: '2027-01-04', endDate: '2027-01-05' },
      { title: 'ბათუმი', startDate: '2027-01-08', endDate: '2027-01-10' },
    ]
    expect(tripRangeOn(ranges, '2027-01-08')?.title).toBe('ბათუმი')
    expect(tripRangeOn(ranges, '2027-01-10')?.title).toBe('ბათუმი')
    expect(tripRangeOn(ranges, '2027-01-05')?.title).toBe('ქუთაისი')
    expect(tripRangeOn(ranges, '2027-01-06')).toBeNull()
    // An attendance cache saved before trips were added has no ranges at all.
    expect(tripRangeOn(undefined, '2027-01-08')).toBeNull()
  })

  it('finds overlapping ranges, a shared last and first day included', () => {
    const trip = { startDate: '2027-01-08', endDate: '2027-01-10' }
    expect(
      dateRangesOverlap(trip, {
        startDate: '2027-01-10',
        endDate: '2027-01-12',
      }),
    ).toBe(true)
    expect(
      dateRangesOverlap(trip, {
        startDate: '2027-01-11',
        endDate: '2027-01-12',
      }),
    ).toBe(false)
  })
})

describe('drives of a person (decision 19)', () => {
  it('pays the office drive, each move between stops on its arrival day, and the return', () => {
    expect(
      memberDrives(stops, { startDate: '2027-01-11', endDate: '2027-01-15' }),
    ).toEqual([
      { fromStopId: null, toStopId: 'kutaisi', date: '2027-01-11' },
      { fromStopId: 'kutaisi', toStopId: 'batumi', date: '2027-01-13' },
      { fromStopId: 'batumi', toStopId: null, date: '2027-01-15' },
    ])
  })

  it('starts a late joiner at the stop the crew is at on their first day', () => {
    expect(
      memberDrives(stops, { startDate: '2027-01-13', endDate: '2027-01-15' }),
    ).toEqual([
      { fromStopId: null, toStopId: 'batumi', date: '2027-01-13' },
      { fromStopId: 'batumi', toStopId: null, date: '2027-01-15' },
    ])
  })

  it('brings an early leaver back from the stop they were at on their last day', () => {
    expect(
      memberDrives(stops, { startDate: '2027-01-11', endDate: '2027-01-12' }),
    ).toEqual([
      { fromStopId: null, toStopId: 'kutaisi', date: '2027-01-11' },
      { fromStopId: 'kutaisi', toStopId: null, date: '2027-01-12' },
    ])
  })

  it('pays a one-day trip there and back on the same day', () => {
    const one = [{ id: 'batumi', arrivalDate: '2027-01-08' }]
    expect(
      memberDrives(one, { startDate: '2027-01-08', endDate: '2027-01-08' }),
    ).toEqual([
      { fromStopId: null, toStopId: 'batumi', date: '2027-01-08' },
      { fromStopId: 'batumi', toStopId: null, date: '2027-01-08' },
    ])
  })

  it('drives through every stop reached on one day', () => {
    const sameDay = [
      { id: 'batumi', arrivalDate: '2027-01-11' },
      { id: 'kutaisi', arrivalDate: '2027-01-11' },
    ]
    expect(
      memberDrives(sameDay, { startDate: '2027-01-11', endDate: '2027-01-11' }),
    ).toEqual([
      { fromStopId: null, toStopId: 'batumi', date: '2027-01-11' },
      { fromStopId: 'batumi', toStopId: 'kutaisi', date: '2027-01-11' },
      { fromStopId: 'kutaisi', toStopId: null, date: '2027-01-11' },
    ])
  })

  it('joins a late person where the crew already is on a day without an arrival', () => {
    expect(
      memberDrives(stops, { startDate: '2027-01-12', endDate: '2027-01-15' }),
    ).toEqual([
      { fromStopId: null, toStopId: 'kutaisi', date: '2027-01-12' },
      { fromStopId: 'kutaisi', toStopId: 'batumi', date: '2027-01-13' },
      { fromStopId: 'batumi', toStopId: null, date: '2027-01-15' },
    ])
  })

  it('uses the later of two stops reached on the same day', () => {
    const sameDay = [
      { id: 'kutaisi', arrivalDate: '2027-01-11' },
      { id: 'batumi', arrivalDate: '2027-01-11' },
    ]
    expect(stopIndexOn(sameDay, '2027-01-11')).toBe(1)
  })

  it('routes each distinct drive once, however many people make it', () => {
    const drives = requiredTripDrives(stops, [
      { startDate: '2027-01-11', endDate: '2027-01-15' },
      { startDate: '2027-01-11', endDate: '2027-01-15' },
      { startDate: '2027-01-13', endDate: '2027-01-15' },
    ])
    expect(drives).toHaveLength(4)
    expect(drives).toContainEqual({ fromStopId: null, toStopId: 'batumi' })
  })
})

describe('trip shape', () => {
  const trip = {
    startDate: '2027-01-11',
    endDate: '2027-01-15',
    stops,
    members: [
      { employeeId: 'a', startDate: '2027-01-11', endDate: '2027-01-15' },
    ],
  }

  it('accepts a valid trip', () => {
    expect(tripShapeIssue(trip)).toBeNull()
  })

  it('refuses stops out of order, a first stop after the start and people outside the dates', () => {
    expect(tripShapeIssue({ ...trip, stops: [stops[1], stops[0]] })).toBe(
      'პირველ ადგილზე ჩასვლის თარიღი მივლინების დაწყების დღეა.',
    )
    expect(
      tripShapeIssue({
        ...trip,
        stops: [stops[0], { id: 'x', arrivalDate: '2027-01-10' }],
      }),
    ).toBe('ადგილების თარიღები თანმიმდევრობით უნდა იყოს.')
    expect(
      tripShapeIssue({
        ...trip,
        members: [
          { employeeId: 'a', startDate: '2027-01-10', endDate: '2027-01-15' },
        ],
      }),
    ).toBe('თანამშრომლის თარიღები მივლინების თარიღებში უნდა იყოს.')
  })

  it('refuses the same person twice and a trip longer than 93 days', () => {
    expect(
      tripShapeIssue({ ...trip, members: [trip.members[0], trip.members[0]] }),
    ).toBe('ერთი თანამშრომელი მივლინებაში ორჯერ ვერ დაემატება.')
    expect(tripShapeIssue({ ...trip, endDate: '2027-04-20' })).toBe(
      'მივლინება 93 დღეზე გრძელი ვერ იქნება.',
    )
  })
})

describe('full route total', () => {
  const trip = { startDate: '2027-01-11', endDate: '2027-01-15' }
  const drive = (
    fromStopId: string | null,
    toStopId: string | null,
    km: number,
    minutes: number,
  ) => ({ fromStopId, toStopId, meters: km * 1000, seconds: minutes * 60 })
  const fullRoute = [
    drive(null, 'kutaisi', 230, 210),
    drive('kutaisi', 'batumi', 150, 150),
    drive('batumi', null, 348, 282),
  ]

  it('adds the drives out, between the stops and back, in any stored order', () => {
    expect(fullRouteTotal(trip, stops, [...fullRoute].reverse())).toEqual({
      meters: 728000,
      seconds: 642 * 60,
    })
  })

  it("leaves out a late joiner's own drive and counts a corrected drive as corrected", () => {
    const corrected = [
      fullRoute[0],
      drive('kutaisi', 'batumi', 160, 180),
      fullRoute[2],
      drive(null, 'batumi', 348, 282),
    ]
    expect(fullRouteTotal(trip, stops, corrected)).toEqual({
      meters: 738000,
      seconds: 672 * 60,
    })
  })

  it('has no total while a drive of the full route is not stored or there are no stops', () => {
    expect(fullRouteTotal(trip, stops, fullRoute.slice(1))).toBeNull()
    expect(fullRouteTotal(trip, [], fullRoute)).toBeNull()
  })
})
