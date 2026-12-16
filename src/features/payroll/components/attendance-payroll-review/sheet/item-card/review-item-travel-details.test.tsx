import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PAYROLL_RATE_RULES } from '#/features/payroll/rates/payroll-rates.rules'
import { GpsTravelDetails } from './review-item-travel-details'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'

const api = vi.hoisted(() => ({
  save: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('#/features/gps/gps-travel.functions', () => ({
  saveJobTravelDistanceFn: api.save,
}))
// The query key modules import server-function wrappers; only their keys are used here.
vi.mock('#/features/payroll/attendance-payroll.functions', () => ({}))
vi.mock('#/features/payroll/monthly.functions', () => ({}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('sonner', () => ({ toast: { success: api.success, error: api.error } }))

const jobId = '019a4fb0-1234-7000-8000-0000000000a1'

function travelItem(
  travel: Partial<NonNullable<AttendancePayrollItem['formula']['travel']>> = {},
): AttendancePayrollItem {
  return {
    itemKey: 'gps_travel:leg-1',
    itemKind: 'gps_travel',
    date: '2026-11-17',
    title: 'GPS გზა · ოფისი → ბანერის მონტაჟი (2026-11-17)',
    note: '',
    sourceHash: 'hash',
    calculatedSeconds: 54 * 60,
    effectiveSeconds: 54 * 60,
    calculatedAmountMinor: 1800,
    effectiveAmountMinor: 1800,
    flags: [],
    reviewStatus: 'needs_review',
    stage: 'salary',
    formula: {
      hourlyRateMinor: 2000,
      overlapSeconds: 10 * 60,
      overlappingSessions: [
        {
          id: 'day',
          workDate: '2026-11-17',
          startedAt: '2026-11-17T06:00:00.000Z',
          endedAt: '2026-11-17T14:15:00.000Z',
          overlapSeconds: 600,
        },
      ],
      travel: {
        legId: 'leg-1',
        originKind: 'office_exit',
        destinationKind: 'visit_entry',
        fromJobTitle: null,
        toJobTitle: 'ბანერის მონტაჟი',
        departedAt: '2026-11-17T14:05:00.000Z',
        arrivedAt: '2026-11-17T15:20:00.000Z',
        distanceSource: 'computed',
        straightLineMeters: 50000,
        routeMeters: null,
        routeProvider: null,
        plannedMeters: 65000,
        plannedSeconds: 54 * 60,
        actualSeconds: 75 * 60,
        paidSeconds: 54 * 60,
        scheduledSeconds: 0,
        officeDistanceJobId: jobId,
        overrideMeters: null,
        ...travel,
      },
    },
    decision: null,
  }
}

function renderDetails(item: AttendancePayrollItem, reviewer = true) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GpsTravelDetails
        item={item}
        rates={DEFAULT_PAYROLL_RATE_RULES}
        timezone="Asia/Tbilisi"
        distanceActorId={reviewer ? 'hr' : null}
      />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  api.save.mockResolvedValue({
    ok: true,
    value: { effectiveMonth: '2026-11', distanceMeters: 85000 },
  })
})

describe('GPS travel review details', () => {
  it('shows the route, the plan, the paid time and the clock-in time it replaces', () => {
    renderDetails(travelItem())
    expect(screen.getByText('ოფისი')).toBeVisible()
    expect(screen.getByText('ბანერის მონტაჟი')).toBeVisible()
    expect(screen.getByText('18:05 - 19:20')).toBeVisible()
    expect(screen.getByText('65 კმ')).toBeVisible()
    expect(screen.getByText('სწორი ხაზით')).toBeVisible()
    const facts = screen.getByText('დაგეგმილი').closest('dl')!
    expect(within(facts).getByText('ანაზღაურებადი')).toBeVisible()
    expect(screen.getByText(/ჩანაცვლდება/)).toBeVisible()
  })

  it('marks a vehicle that never returned and the part inside the schedule', () => {
    renderDetails(
      travelItem({
        originKind: 'visit_exit',
        destinationKind: 'not_returned',
        fromJobTitle: 'ბანერის მონტაჟი',
        toJobTitle: null,
        arrivedAt: null,
        actualSeconds: null,
        scheduledSeconds: 1800,
      }),
    )
    expect(screen.getByText('ოფისში არ დაბრუნებულა')).toBeVisible()
    expect(screen.getByText('გასვლა 18:05')).toBeVisible()
    expect(screen.queryByText(/მიმდინარე/)).toBeNull()
    expect(screen.getByText('უცნობია')).toBeVisible()
    expect(
      screen.getByText(/მას ფიქსირებული ხელფასი ანაზღაურებს/),
    ).toBeVisible()
  })

  it('lets a GPS reviewer set the distance from the office, and hides it from others', async () => {
    const user = userEvent.setup()
    renderDetails(travelItem())
    await user.click(screen.getByRole('button', { name: 'მანძილი' }))
    const input = await screen.findByLabelText('გზის სიგრძე ერთი მიმართულებით')
    expect(screen.getByText(/ავტომატური: 65 კმ/)).toBeVisible()

    await user.type(input, '1200')
    await user.click(screen.getByRole('button', { name: 'შენახვა' }))
    expect(
      await screen.findByText(
        'მიუთითეთ მანძილი 0.1-დან 1000 კმ-მდე, არაუმეტეს ერთი ათწილადი ნიშნისა.',
      ),
    ).toBeVisible()
    expect(api.save).not.toHaveBeenCalled()

    await user.clear(input)
    await user.type(input, '85')
    await user.click(screen.getByRole('button', { name: 'შენახვა' }))
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith({
        data: { jobId, distanceKm: 85, reason: '' },
      }),
    )
    expect(api.success).toHaveBeenCalledTimes(1)
  })

  it('credits OpenStreetMap and the routing service only when a road route was used', () => {
    renderDetails(
      travelItem({
        distanceSource: 'route',
        routeMeters: 13000,
        routeProvider: 'osrm',
        plannedMeters: 13000,
      }),
    )
    expect(screen.getByText('გზის მარშრუტი')).toBeVisible()
    expect(screen.getByRole('link', { name: '© OpenStreetMap' })).toHaveAttribute(
      'href',
      'https://www.openstreetmap.org/copyright',
    )
    expect(screen.getByRole('link', { name: 'OSRM' })).toBeVisible()
    cleanup()

    renderDetails(travelItem())
    expect(screen.queryByRole('link', { name: '© OpenStreetMap' })).toBeNull()
  })

  it('offers no distance action to someone who only reads payroll', () => {
    renderDetails(travelItem(), false)
    expect(screen.queryByRole('button', { name: 'მანძილი' })).toBeNull()
  })
})
