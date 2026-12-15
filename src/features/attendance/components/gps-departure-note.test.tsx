import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { GpsDepartureNote } from './gps-departure-note'
import type { GpsDepartureInfo } from '../attendance.types'

const closed: GpsDepartureInfo = {
  trigger: 'job_arrival',
  outcome: 'closed',
  departedAt: '2026-12-15T15:30:00.000Z',
  flagReason: null,
  stops: [
    { startAt: '2026-12-15T15:45:00.000Z', endAt: '2026-12-15T16:05:00.000Z' },
  ],
  silentExit: false,
}

it('shows HR the departure and the stops on the way', () => {
  render(
    <GpsDepartureNote departure={closed} timezone="Asia/Tbilisi" showReview />,
  )
  expect(screen.getByText('GPS-ით დასრულდა')).toBeVisible()
  expect(
    screen.getByText('სამუშაოს მანქანა ობიექტისკენ 19:30-ზე დაიძრა.'),
  ).toBeVisible()
  expect(
    screen.getByRole('list', { name: 'გაჩერებები გზაში' }),
  ).toHaveTextContent('გაჩერება 19:45 - 20:05')
})

it('shows the employee the office exit without review details or flags', () => {
  const view = render(
    <GpsDepartureNote
      departure={{
        ...closed,
        trigger: 'office_exit',
        departedAt: '2026-12-15T15:40:00.000Z',
      }}
      timezone="Asia/Tbilisi"
      showReview={false}
    />,
  )
  expect(
    screen.getByText('სამუშაოს მანქანა ოფისიდან 19:40-ზე გავიდა.'),
  ).toBeVisible()
  expect(screen.queryByRole('list')).not.toBeInTheDocument()
  view.rerender(
    <GpsDepartureNote
      departure={{
        ...closed,
        outcome: 'flagged',
        departedAt: null,
        flagReason: 'trip_before_session',
      }}
      timezone="Asia/Tbilisi"
      showReview={false}
    />,
  )
  expect(screen.queryByText(/GPS/)).not.toBeInTheDocument()
})

it('warns HR when the exit was dated after the tracker fell silent', () => {
  render(
    <GpsDepartureNote
      departure={{
        ...closed,
        trigger: 'office_exit',
        stops: [],
        silentExit: true,
      }}
      timezone="Asia/Tbilisi"
      showReview
    />,
  )
  expect(screen.getByText(/ტრეკერი ოფისიდან გასვლის შემდეგ გაითიშა/)).toBeVisible()
})

it('tells HR why a flagged session stayed open', () => {
  render(
    <GpsDepartureNote
      departure={{
        ...closed,
        outcome: 'flagged',
        departedAt: null,
        flagReason: 'no_clear_trip',
        stops: [],
      }}
      timezone="Asia/Tbilisi"
      showReview
    />,
  )
  expect(screen.getByText('GPS: გასვლა გადასამოწმებელია')).toBeVisible()
  expect(screen.getByText(/გამგზავრების დრო ვერ დადგინდა/)).toBeVisible()
})
