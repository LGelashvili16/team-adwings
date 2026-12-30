import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { AttendanceGpsZonePanel } from './attendance-gps-zone-panel'
import type { AttendanceOverview } from '../attendance.types'

function overview(
  salaryKind: AttendanceOverview['salaryKind'],
  gpsZone: AttendanceOverview['gpsZone'],
): AttendanceOverview {
  return {
    serverNow: '2026-11-17T07:30:00.000Z',
    approvedLeave: null,
    businessTrip: null,
    remoteWorkday: false,
    restDayClockInAllowed: true,
    clockBlock: null,
    clockBlockExempt: false,
    nightLock: null,
    restPeriod: null,
    workday: {
      date: '2026-11-17',
      timezone: 'Asia/Tbilisi',
      kind: 'scheduled',
      effectiveFrom: '2026-11-01',
      start: '10:00',
      end: '19:00',
      startsAt: '2026-11-17T06:00:00.000Z',
      endsAt: '2026-11-17T15:00:00.000Z',
    },
    openSession: null,
    lastSessionId: null,
    today: null,
    recent: [],
    recentAbsences: [],
    salaryKind,
    gpsZone,
    week: { seconds: 0, days: 0, lateSeconds: 0, daily: [] },
  }
}

const inside = {
  jobTitle: 'ვაკის ობიექტი',
  enteredAt: '2026-11-17T05:15:00.000Z',
}

it('shows an hourly employee the zone status, job and entry time without a counter', () => {
  render(<AttendanceGpsZonePanel overview={overview('hourly', inside)} />)
  const panel = screen.getByRole('region', { name: 'GPS ზონა' })
  expect(panel).toHaveTextContent('ზონაშია')
  expect(screen.getByText('ვაკის ობიექტი')).toBeInTheDocument()
  expect(screen.getByText('09:15')).toHaveAttribute(
    'datetime',
    '2026-11-17T05:15:00.000Z',
  )
  expect(screen.queryByRole('timer')).not.toBeInTheDocument()
})

it.each([
  ['a monthly employee inside a zone', overview('monthly', inside)],
  ['an employee without a salary agreement', overview(null, inside)],
  ['an hourly employee outside every zone', overview('hourly', null)],
])('stays hidden for %s', (_label, value) => {
  render(<AttendanceGpsZonePanel overview={value} />)
  expect(
    screen.queryByRole('region', { name: 'GPS ზონა' }),
  ).not.toBeInTheDocument()
})
