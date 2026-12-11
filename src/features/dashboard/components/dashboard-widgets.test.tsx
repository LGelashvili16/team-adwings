import { render, screen, waitFor, within } from '@testing-library/react'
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

const mocks = vi.hoisted(() => ({
  balance: vi.fn(),
  salary: vi.fn(),
  lowBattery: vi.fn(),
  crewLowBattery: vi.fn(),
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

vi.mock('#/features/payroll/salary.functions', () => ({
  getMySalary: mocks.salary,
}))

vi.mock('#/features/gps/gps.functions', () => ({
  getGpsLowBatteryDevices: mocks.lowBattery,
  getOwnJobGpsLowBatteryDevices: mocks.crewLowBattery,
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

describe('DashboardSalaryWidget', () => {
  it('renders current salary along with latest statement bonuses, premiums, and fines', async () => {
    mocks.salary.mockResolvedValue({
      ok: true,
      value: {
        employee: {
          userId: 'emp-1',
          name: 'ლადო',
          jobTitle: 'ინჟინერი',
          username: 'lado',
          status: 'active',
          version: 1,
          current: {
            version: 1,
            effectiveFrom: '2026-01-01',
            kind: 'monthly',
            amountBasis: 'net',
            amountMinor: 250000,
            currency: 'GEL',
          },
          next: null,
        },
        today: '2026-11-30',
        timezone: 'Asia/Tbilisi',
        history: [],
        total: 0,
        pageSize: 10,
        statements: {
          records: [
            {
              month: '2026-11',
              amountBasis: 'net',
              baseMinor: 250000,
              bonusMinor: 20000,
              premiumMinor: 10000,
              compensationMinor: 0,
              fineMinor: 5000,
              totalMinor: 275000,
            },
          ],
          total: 1,
          page: 1,
          pageSize: 10,
        },
      },
    })

    renderWidget(<DashboardSalaryWidget actorId="emp-1" />)

    expect(await screen.findByText('ნოემბერი 2026')).toBeVisible()
    expect(screen.getByText('2 750,00 ₾')).toBeVisible()
    expect(screen.getByText('+300,00 ₾')).toBeVisible()
    expect(screen.getByText('-50,00 ₾')).toBeVisible()
    // A single statement has no trend yet, so neither the chart nor the change badge appears.
    expect(
      screen.queryByRole('figure', { name: 'ბოლო თვეების გაცემული ხელფასი' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/წინა თვესთან შედარებით/)).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'ხელფასის გვერდზე გადასვლა' }),
    ).toHaveAttribute('href', '/payroll')
  })

  it('charts recent payouts and the change against the previous month', async () => {
    const statement = (month: string, totalMinor: number) => ({
      month,
      amountBasis: 'net' as const,
      baseMinor: totalMinor,
      bonusMinor: 0,
      premiumMinor: 0,
      compensationMinor: 0,
      fineMinor: 0,
      totalMinor,
    })
    mocks.salary.mockResolvedValue({
      ok: true,
      value: {
        employee: {
          userId: 'emp-1',
          name: 'ლადო',
          jobTitle: null,
          username: 'lado',
          status: 'active',
          version: 2,
          current: {
            version: 1,
            effectiveFrom: '2026-01-01',
            kind: 'monthly',
            amountBasis: 'net',
            amountMinor: 250000,
            currency: 'GEL',
          },
          next: {
            version: 2,
            effectiveFrom: '2027-01-01',
            kind: 'monthly',
            amountBasis: 'net',
            amountMinor: 280000,
            currency: 'GEL',
          },
        },
        today: '2026-11-30',
        timezone: 'Asia/Tbilisi',
        history: [],
        total: 0,
        pageSize: 10,
        statements: {
          records: [statement('2026-11', 264000), statement('2026-10', 240000)],
          total: 2,
          page: 1,
          pageSize: 10,
        },
      },
    })

    renderWidget(<DashboardSalaryWidget actorId="emp-1" />)

    const chart = await screen.findByRole('figure', {
      name: 'ბოლო თვეების გაცემული ხელფასი',
    })
    expect(within(chart).getAllByRole('listitem')).toHaveLength(2)
    expect(
      within(chart).getByRole('listitem', {
        name: /^ოქტომბერი 2026: 2\s400,00 ₾$/,
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('წინა თვესთან შედარებით +10%')).toHaveClass(
      'sr-only',
    )
    expect(screen.getByText('შემდეგი ცვლილება')).toBeVisible()
    expect(screen.getByText('2 800,00 ₾')).toBeVisible()
  })

  it('shows honest empty states when salary or statements are not yet recorded', async () => {
    mocks.salary.mockResolvedValue({
      ok: true,
      value: {
        employee: {
          userId: 'emp-2',
          name: 'ნინო',
          jobTitle: null,
          username: 'nino',
          status: 'active',
          version: 0,
          current: null,
          next: null,
        },
        today: '2026-11-30',
        timezone: 'Asia/Tbilisi',
        history: [],
        total: 0,
        pageSize: 10,
        statements: { records: [], total: 0, page: 1, pageSize: 10 },
      },
    })

    renderWidget(<DashboardSalaryWidget actorId="emp-2" />)

    expect(
      await screen.findByText('ხელფასი არ არის განსაზღვრული'),
    ).toBeVisible()
    expect(
      screen.getByText(
        'გაცემული უწყისი, ბონუსები და ჯარიმები ჯერ არ დაფიქსირებულა.',
      ),
    ).toBeVisible()
  })
})

describe('DashboardGpsBatteryWidget', () => {
  const recent = new Date(Date.now() - 5 * 60_000)

  it('lists low-battery trackers with critical and low states and links to history', async () => {
    mocks.lowBattery.mockResolvedValue({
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
    expect(screen.getByText('დასამუხტი GPS მოწყობილობები')).toBeVisible()
    // Below 10% is red and critical; 10-20% is orange and needs charging.
    expect(screen.getByText('კრიტიკული')).toBeVisible()
    expect(screen.getByText('დასამუხტი')).toBeVisible()
    expect(screen.getAllByText('ბოლო კავშირი: 5 წუთის წინ')).toHaveLength(2)
    expect(
      screen.getByRole('link', {
        name: 'ფურგონი 1: ბატარეა 7%, მდებარეობის ისტორიის ნახვა',
      }),
    ).toHaveAttribute('href', '/manage/gps/$deviceId')
    // One link per possible row size; CSS container queries show the one matching the fitted
    // tiles. The phone swipe row reaches both listed tiles, so every variant counts 6 here.
    const more = screen.getAllByRole('link', {
      name: 'და კიდევ 6 მოწყობილობა',
    })
    expect(more).toHaveLength(6)
    expect(more[0]).toHaveAttribute('href', '/manage/gps')
  })

  it('renders nothing when every tracker is charged', async () => {
    mocks.lowBattery.mockResolvedValue({
      total: 0,
      devices: [],
    })

    const { container } = renderWidget(
      <DashboardGpsBatteryWidget actorId="admin-1" />,
    )

    await waitFor(() => expect(mocks.lowBattery).toHaveBeenCalled())
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })

  it('shows an error alert and retries on click', async () => {
    mocks.lowBattery
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ total: 0, devices: [] })

    const { container } = renderWidget(
      <DashboardGpsBatteryWidget actorId="admin-1" />,
    )

    expect(
      await screen.findByText(
        'GPS მოწყობილობების ბატარეის მონაცემები ვერ ჩაიტვირთა.',
      ),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'ხელახლა ცდა' }))
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})

describe('DashboardCrewGpsBatteryWidget', () => {
  it('shows own-job trackers as static tiles without telemetry links or identifiers', async () => {
    const recent = new Date(Date.now() - 5 * 60_000)
    mocks.crewLowBattery.mockResolvedValue({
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
    expect(screen.getByText('დაამუხტეთ თქვენი GPS მოწყობილობა')).toBeVisible()
    expect(screen.getByText('კრიტიკული')).toBeVisible()
    expect(screen.queryByText(/^ID:/)).not.toBeInTheDocument()
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', '/jobs')
    expect(screen.getAllByText('და კიდევ 2 მოწყობილობა')).toHaveLength(6)
    expect(mocks.lowBattery).not.toHaveBeenCalled()
  })

  it('renders nothing when the crew trackers are charged', async () => {
    mocks.crewLowBattery.mockResolvedValue({ total: 0, devices: [] })

    const { container } = renderWidget(
      <DashboardCrewGpsBatteryWidget actorId="worker-1" />,
    )

    await waitFor(() => expect(mocks.crewLowBattery).toHaveBeenCalled())
    await waitFor(() => expect(container).toBeEmptyDOMElement())
  })
})
