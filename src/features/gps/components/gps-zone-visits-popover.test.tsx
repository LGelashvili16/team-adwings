import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AnchorHTMLAttributes } from 'react'
import { GpsZoneVisitsPopover } from './gps-zone-visits-popover'
import type { EmployeeGpsZoneVisit } from '../gps-visit.types'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    search,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string
    search?: Record<string, unknown>
  }) => {
    const query = new URLSearchParams(
      Object.entries(search ?? {})
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, String(value)]),
    )
    return <a href={`${to}${query.size ? `?${query}` : ''}`} {...props} />
  },
}))

const sampleVisit: EmployeeGpsZoneVisit = {
  visitId: 'visit-1',
  jobId: '019a365d-37cc-7a5c-bfe1-1e0752235b68',
  jobTitle: 'საბურთალოს ბანერის მონტაჟი',
  workDate: '2026-11-21',
  timezone: 'Asia/Tbilisi',
  confirmedEntryAt: '2026-11-21T07:00:00.000Z',
  confirmedExitAt: '2026-11-21T09:00:00.000Z',
  onSiteSeconds: 7200,
  visitStatus: 'uncertain',
  note: 'ზონა სხვა სამუშაოს ემთხვევა.',
  payrollReviewStatus: 'needs_review',
  payrollAmountMinor: 5200,
}

describe('GpsZoneVisitsPopover', () => {
  it('opens detailed job info with date, entry/exit interval, duration, clock-in context and a reference amount, and stops parent row clicks', async () => {
    const parentClick = vi.fn()
    render(
      <div onClick={parentClick}>
        <GpsZoneVisitsPopover
          visits={[sampleVisit]}
          manualSession={{
            startedAt: '2026-11-21T05:00:00.000Z',
            endedAt: '2026-11-21T14:00:00.000Z',
            timezone: 'Asia/Tbilisi',
          }}
        />
      </div>,
    )

    const trigger = screen.getByRole('button', {
      name: /GPS ზონა: 02:00:00/,
    })
    fireEvent.click(trigger)

    expect(parentClick).not.toHaveBeenCalled()
    expect(
      await screen.findByText('GPS ზონაში გატარებული დრო'),
    ).toBeInTheDocument()
    const jobLink = screen.getByRole('link', {
      name: /საბურთალოს ბანერის მონტაჟი/,
    })
    expect(jobLink).toHaveAttribute(
      'href',
      '/jobs?pin=019a365d-37cc-7a5c-bfe1-1e0752235b68&view=list',
    )
    expect(screen.getByText(/11:00 - 13:00/)).toBeInTheDocument()
    expect(screen.getByText(/09:00 - 18:00/)).toBeInTheDocument()
    expect(screen.getByText('საჭიროებს გადამოწმებას')).toBeInTheDocument()
    expect(screen.getByText('ზონა სხვა სამუშაოს ემთხვევა.')).toBeInTheDocument()
    expect(screen.getByText('HR გადასამოწმებელია')).toBeInTheDocument()
    expect(screen.getByText('52,00 ₾')).toBeInTheDocument()
    expect(
      screen.getByText('GPS თანხა ხელფასს ემატება მხოლოდ დადასტურების შემდეგ.'),
    ).toBeInTheDocument()
  })
})
