import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { DashboardLeaveWidget } from './dashboard-leave-widget'
import { DashboardSalaryWidget } from './dashboard-salary-widget'

const mocks = vi.hoisted(() => ({
  balance: vi.fn(),
  salary: vi.fn(),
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
    expect(
      screen.getByRole('link', { name: 'ხელფასის გვერდზე გადასვლა' }),
    ).toHaveAttribute('href', '/payroll')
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
