import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import {
  DashboardCrewGpsBatteryWidget,
  DashboardGpsBatteryWidget,
} from './dashboard-gps-battery-widget'
import { DashboardLeaveWidget } from './dashboard-leave-widget'
import { DashboardSalaryWidget } from './dashboard-salary-widget'
import { DEFAULT_PAYROLL_RATE_RULES } from '#/features/payroll/rates/payroll-rates.rules'
import type { MyLivePayroll } from '#/features/payroll/live-payroll.types'

const mocks = vi.hoisted(() => ({
  balance: vi.fn(),
  livePayroll: vi.fn(),
  batteryLevels: vi.fn(),
  crewBatteryLevels: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string
    children: ReactNode
    [key: string]: unknown
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))

vi.mock('#/features/leave/day-off-allowance.functions', () => ({
  getOwnDayOffBalance: mocks.balance,
}))

vi.mock('#/features/payroll/attendance-payroll.functions', () => ({
  getMyLivePayroll: mocks.livePayroll,
}))

vi.mock('#/features/gps/gps.functions', () => ({
  getGpsBatteryLevels: mocks.batteryLevels,
  getOwnJobGpsBatteryLevels: mocks.crewBatteryLevels,
}))

function renderWidget(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('DashboardLeaveWidget', () => {
  it('renders Day off and vacation balances with shrinking filled meters', async () => {
    mocks.balance.mockResolvedValue({
      ok: true,
      value: {
        annualDays: 4,
        remainingDays: 2,
        vacationAnnualDays: 24,
        vacationRemainingDays: 18,
        includedDayOffDays: 4,
        revision: 1,
        year: 2026,
        resetYearly: true,
      },
    })

    renderWidget(<DashboardLeaveWidget actorId="emp-1" />)

    const dayOffMeter = await screen.findByRole('meter', {
      name: 'Day off დღეები',
    })
    const vacationMeter = screen.getByRole('meter', {
      name: 'შვებულების დღეები',
    })

    expect(dayOffMeter).toHaveAttribute('aria-valuenow', '2')
    expect(dayOffMeter).toHaveAttribute('aria-valuemax', '4')
    expect(vacationMeter).toHaveAttribute('aria-valuenow', '18')
    expect(vacationMeter).toHaveAttribute('aria-valuemax', '24')
    expect(screen.getByText('გამოყენებულია 2 დღე')).toBeVisible()
    expect(screen.getByText('50%')).toBeVisible()
    expect(screen.getByText('გამოყენებულია 6 დღე')).toBeVisible()
    expect(screen.getByText('75%')).toBeVisible()
    expect(
      screen.getByRole('link', {
        name: 'Day off და შვებულების გვერდზე გადასვლა',
      }),
    ).toHaveAttribute('href', '/leave')
  })

  it('shows one used day off as consumed from the combined vacation total', async () => {
    mocks.balance.mockResolvedValue({
      ok: true,
      value: {
        annualDays: 3,
        remainingDays: 2,
        vacationAnnualDays: 24,
        vacationRemainingDays: 23,
        includedDayOffDays: 3,
        revision: 1,
        year: 2026,
        resetYearly: true,
      },
    })

    renderWidget(<DashboardLeaveWidget actorId="emp-1" />)

    const dayOffMeter = await screen.findByRole('meter', {
      name: 'Day off დღეები',
    })
    expect(dayOffMeter).toHaveAttribute('aria-valuenow', '2')
    expect(dayOffMeter).toHaveAttribute('aria-valuemax', '3')
    expect(
      screen.getByRole('meter', { name: 'შვებულების დღეები' }),
    ).toHaveAttribute('aria-valuenow', '23')
    expect(screen.getAllByText('გამოყენებულია 1 დღე')).toHaveLength(2)
    expect(screen.getByText('(3 Day off)')).toBeVisible()
    expect(screen.getByText('მოიცავს 3 Day off-ს')).toHaveClass('sr-only')
  })

  it('shows an honest error alert and retries on click', async () => {
    const user = userEvent.setup()
    mocks.balance
      .mockResolvedValueOnce({ ok: false, message: 'შეცდომა' })
      .mockResolvedValueOnce({
        ok: true,
        value: {
          annualDays: 4,
          remainingDays: 4,
          vacationAnnualDays: 24,
          vacationRemainingDays: 24,
          includedDayOffDays: 4,
          revision: 0,
          year: 2026,
          resetYearly: true,
        },
      })

    renderWidget(<DashboardLeaveWidget actorId="emp-1" />)

    expect(
      await screen.findByText(
        'Day off და შვებულების მონაცემები ვერ ჩაიტვირთა.',
      ),
    ).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'ხელახლა ცდა' }))
    await waitFor(() =>
      expect(
        screen.getByRole('meter', { name: 'Day off დღეები' }),
      ).toHaveAttribute('aria-valuenow', '4'),
    )
    expect(screen.getAllByText('ხელმისაწვდომია')).toHaveLength(2)
  })
})

const liveMonth = (overrides: Partial<MyLivePayroll> = {}): MyLivePayroll => ({
  month: '2026-12',
  period: 'all',
  today: '2026-12-11',
  inProgress: true,
  final: false,
  salaryKind: 'monthly',
  hasMixedSalaryKinds: false,
  employment: 'confirmed',
  autoRestDayBonusEnabled: false,
  salaryMinor: 150000,
  extraWorkedSeconds: null,
  travelSeconds: 0,
  adjustments: {
    bonusMinor: 10000,
    premiumMinor: 12000,
    fineMinor: 3000,
    undatedCount: 0,
  },
  totalMinor: 169000,
  hourlyPayableSeconds: 0,
  workedSeconds: 80 * 3600,
  breakdown: {
    standardSeconds: 80 * 3600,
    standardAmountMinor: 150000,
    fulfilledShiftDays: 8,
    scheduledShiftDays: 23,
    scheduledShiftSeconds: 23 * 9 * 3600,
    eveningSeconds: 0,
    eveningAmountMinor: 0,
    nightSeconds: 0,
    nightAmountMinor: 0,
    restDaySeconds: 0,
    restDayAmountMinor: 0,
    gpsSeconds: 0,
    gpsAmountMinor: 0,
    pendingGpsSeconds: 0,
    pendingGpsAmountMinor: 0,
    gpsWaitingCount: 0,
    totalWorkedSeconds: 80 * 3600,
    totalEarnedMinor: 150000,
    fixedBaseNeedsConfirmation: false,
  },
  needsReviewCount: 0,
  unpaidLeaveDays: 0,
  days: [],
  rates: DEFAULT_PAYROLL_RATE_RULES,
  ...overrides,
})

describe('DashboardSalaryWidget', () => {
  it('shows the current month as earned so far, with bonuses, premiums and fines counted at once', async () => {
    mocks.livePayroll.mockResolvedValue({ ok: true, value: liveMonth() })

    renderWidget(<DashboardSalaryWidget actorId="emp-1" />)

    expect(await screen.findByText('დეკემბერი 2026')).toBeVisible()
    expect(mocks.livePayroll).toHaveBeenCalledWith({
      data: { period: 'all' },
    })
    expect(screen.getByText('წინასწარი')).toBeVisible()
    expect(screen.getByText(/^1\s690,00 ₾$/)).toBeVisible()
    expect(screen.getByText('გამომუშავებული ამ დრომდე')).toBeVisible()
    expect(screen.getByText(/^1\s500,00 ₾$/)).toBeVisible()
    expect(screen.getByText('ბონუსები')).toBeVisible()
    expect(screen.getByText('+100,00 ₾')).toBeVisible()
    expect(screen.getByText('პრემიები')).toBeVisible()
    expect(screen.getByText('+120,00 ₾')).toBeVisible()
    expect(screen.getByText('-30,00 ₾')).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'ხელფასის გვერდზე გადასვლა' }),
    ).toHaveAttribute('href', '/payroll')
  })

  it('marks a reviewed past month as final and shows the manual bonus', async () => {
    mocks.livePayroll.mockResolvedValue({
      ok: true,
      value: liveMonth({
        inProgress: false,
        final: true,
        adjustments: {
          bonusMinor: 5000,
          premiumMinor: 0,
          fineMinor: 0,
          undatedCount: 0,
        },
        totalMinor: 155000,
      }),
    })

    renderWidget(<DashboardSalaryWidget actorId="emp-1" />)

    expect(await screen.findByText('საბოლოო')).toBeVisible()
    expect(screen.getByText('თვის ჯამი')).toBeVisible()
    expect(screen.getByText('+50,00 ₾')).toBeVisible()
    // Nothing recorded reads as a plain zero, not as an addition or a deduction.
    expect(screen.getAllByText('0,00 ₾')).toHaveLength(2)
  })

  it('explains a missing salary and items waiting for review instead of a partial total', async () => {
    mocks.livePayroll.mockResolvedValue({
      ok: true,
      value: liveMonth({
        salaryKind: null,
        salaryMinor: null,
        totalMinor: null,
        needsReviewCount: 2,
      }),
    })

    renderWidget(<DashboardSalaryWidget actorId="emp-2" />)

    expect(
      await screen.findByText('ხელფასი არ არის განსაზღვრული'),
    ).toBeVisible()
    expect(screen.getByText('გადამოწმებაშია (2)')).toBeVisible()
    expect(screen.getByText('ჯამი ჯერ ვერ გამოითვლება')).toBeVisible()
  })

  it('reports a failed load in Georgian and retries', async () => {
    const user = userEvent.setup()
    mocks.livePayroll
      .mockResolvedValueOnce({ ok: false, message: 'ხელფასი ვერ ჩაიტვირთა.' })
      .mockResolvedValueOnce({ ok: true, value: liveMonth() })

    renderWidget(<DashboardSalaryWidget actorId="emp-1" />)

    expect(await screen.findByText('ხელფასი ვერ ჩაიტვირთა.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'ხელახლა ცდა' }))
    expect(await screen.findByText(/^1\s690,00 ₾$/)).toBeVisible()
  })
})

describe('DashboardGpsBatteryWidget', () => {
  const recent = new Date(Date.now() - 5 * 60_000)

  it('lists trackers with critical, low and charged states and links to history', async () => {
    mocks.batteryLevels.mockResolvedValue({
      total: 8,
      devices: [
        {
          id: 'gps-1',
          name: 'ფურგონი 1',
          reportedId: '009590038494',
          lastContactAt: recent,
          batteryPercent: 7,
          batteryReportedAt: recent,
        },
        {
          id: 'gps-2',
          name: 'ფურგონი 2',
          reportedId: '009590038495',
          lastContactAt: null,
          batteryPercent: 18,
          batteryReportedAt: recent,
        },
        {
          id: 'gps-3',
          name: 'ფურგონი 3',
          reportedId: '009590038496',
          lastContactAt: recent,
          batteryPercent: 86,
          batteryReportedAt: recent,
        },
      ],
    })

    renderWidget(<DashboardGpsBatteryWidget actorId="admin-1" />)

    const critical = await screen.findByRole('meter', {
      name: 'ფურგონი 1: ბატარეის დონე',
    })
    expect(critical).toHaveAttribute('aria-valuenow', '7')
    expect(
      screen.getByRole('meter', { name: 'ფურგონი 2: ბატარეის დონე' }),
    ).toHaveAttribute('aria-valuenow', '18')
    expect(screen.getByText('GPS მოწყობილობების ბატარეა')).toBeVisible()
    // Below 10% is red and critical; 10-20% is orange and needs charging; above is charged.
    expect(screen.getByText('კრიტიკული')).toBeVisible()
    expect(screen.getByText('დასამუხტი')).toBeVisible()
    expect(screen.getByText('დამუხტული')).toBeInTheDocument()
    expect(screen.getAllByText('ბოლო კავშირი: 5 წუთის წინ')).toHaveLength(3)
    expect(
      screen.getByRole('link', {
        name: 'ფურგონი 1: ბატარეა 7%, მდებარეობის ისტორიის ნახვა',
      }),
    ).toHaveAttribute('href', '/manage/gps/$deviceId')
    // One link per possible row size; CSS container queries show the one matching the fitted
    // tiles. The phone swipe row reaches all three listed tiles and the two-tile row leaves one
    // more out, so the remaining four variants count 5 here.
    expect(
      screen.getAllByRole('link', { name: 'და კიდევ 6 მოწყობილობა' }),
    ).toHaveLength(1)
    const more = screen.getAllByRole('link', {
      name: 'და კიდევ 5 მოწყობილობა',
    })
    expect(more).toHaveLength(5)
    expect(more[0]).toHaveAttribute('href', '/manage/gps')
  })

  it('stays visible with an empty state when no tracker has reported a battery level', async () => {
    mocks.batteryLevels.mockResolvedValue({
      total: 0,
      devices: [],
    })

    renderWidget(<DashboardGpsBatteryWidget actorId="admin-1" />)

    expect(
      await screen.findByText(
        'GPS მოწყობილობებს ბატარეის მონაცემი ჯერ არ გამოუგზავნიათ',
      ),
    ).toBeVisible()
    expect(screen.getByText('GPS მოწყობილობების ბატარეა')).toBeVisible()
  })

  it('shows an error alert and retries on click', async () => {
    mocks.batteryLevels
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ total: 0, devices: [] })

    renderWidget(<DashboardGpsBatteryWidget actorId="admin-1" />)

    expect(
      await screen.findByText(
        'GPS მოწყობილობების ბატარეის მონაცემები ვერ ჩაიტვირთა.',
      ),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'ხელახლა ცდა' }))
    expect(
      await screen.findByText(
        'GPS მოწყობილობებს ბატარეის მონაცემი ჯერ არ გამოუგზავნიათ',
      ),
    ).toBeVisible()
  })
})

describe('DashboardCrewGpsBatteryWidget', () => {
  it('shows own-job trackers as static tiles without telemetry links or identifiers', async () => {
    const recent = new Date(Date.now() - 5 * 60_000)
    mocks.crewBatteryLevels.mockResolvedValue({
      total: 3,
      devices: [
        {
          id: 'gps-7',
          name: 'ეკიპაჟის GPS',
          lastContactAt: recent,
          batteryPercent: 8,
          batteryReportedAt: recent,
        },
      ],
    })

    renderWidget(<DashboardCrewGpsBatteryWidget actorId="worker-1" />)

    expect(
      await screen.findByRole('meter', { name: 'ეკიპაჟის GPS: ბატარეის დონე' }),
    ).toHaveAttribute('aria-valuenow', '8')
    expect(screen.getByText('თქვენი GPS მოწყობილობების ბატარეა')).toBeVisible()
    expect(screen.getByText('კრიტიკული')).toBeVisible()
    expect(screen.queryByText(/^ID:/)).not.toBeInTheDocument()
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', '/jobs')
    expect(screen.getAllByText('და კიდევ 2 მოწყობილობა')).toHaveLength(6)
    expect(mocks.batteryLevels).not.toHaveBeenCalled()
  })

  it('renders nothing when no tracker is on the crew member open jobs', async () => {
    mocks.crewBatteryLevels.mockResolvedValue({ total: 0, devices: [] })

    const { container } = renderWidget(
      <DashboardCrewGpsBatteryWidget actorId="worker-1" />,
    )

    await waitFor(() => expect(mocks.crewBatteryLevels).toHaveBeenCalled())
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})
