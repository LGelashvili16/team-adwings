import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { MonthlyAdjustmentsSheet } from './monthly-adjustments-sheet'
import {
  getMonthlyEmployee,
  getMonthlyEmployees,
  setMonthlyAdjustments,
} from '../monthly.functions'

vi.mock('../monthly.functions', () => ({
  getMonthlyEmployee: vi.fn(),
  getMonthlyEmployees: vi.fn(),
  setMonthlyAdjustments: vi.fn(),
}))
// Saving also refreshes the live salaries cache; its server wrappers must not load here.
vi.mock('../attendance-payroll.functions', () => ({}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

it('saves a dated premium and fine together without any base-pay fields', async () => {
  vi.mocked(getMonthlyEmployees).mockResolvedValue({
    ok: true,
    value: {
      records: [{ id: 'worker', label: 'გიორგი', description: '' }],
      total: 1,
      pageSize: 20,
    },
  })
  vi.mocked(getMonthlyEmployee).mockResolvedValue({
    ok: true,
    value: {
      timezone: 'Asia/Tbilisi',
      today: '2026-11-18',
      current: null,
      history: [],
      total: 0,
      pageSize: 10,
      closed: false,
      adjustmentsSettled: false,
    },
  })
  vi.mocked(setMonthlyAdjustments).mockResolvedValue({
    ok: true,
    value: { saved: 1 },
  })
  const user = userEvent.setup()
  const close = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MonthlyAdjustmentsSheet
        actorId="accountant"
        month="2026-11"
        initialEmployee={null}
        canEdit
        open
        onClose={close}
      />
    </QueryClientProvider>,
  )

  await user.click(await screen.findByRole('button', { name: /^თანამშრომელი/ }))
  await user.click(await screen.findByRole('button', { name: 'გიორგი' }))
  // A new month starts without lines; each kind has its own add button.
  expect(
    await screen.findByRole('button', { name: 'პრემია: დამატება' }),
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('group', { name: 'ბონუსი 1' }),
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'პრემია: დამატება' }))
  // A new line in the current month starts on today's company date.
  expect(
    screen.getByRole('button', { name: 'პრემია 1: თარიღი' }),
  ).toHaveTextContent(/18 ნოემბერი/)
  expect(screen.queryByText('ხელფასი(თვე) ლარში')).not.toBeInTheDocument()
  await user.type(
    screen.getByRole('textbox', { name: 'პრემია 1: თანხა ლარში' }),
    '100.50',
  )
  await user.click(screen.getByRole('button', { name: 'ჯარიმა: დამატება' }))
  await user.click(screen.getByRole('button', { name: 'ჯარიმა 1: თარიღი' }))
  await user.click(
    await screen.findByRole('button', { name: /, 5 ნოემბერი 2026/ }),
  )
  await user.type(
    screen.getByRole('textbox', { name: 'ჯარიმა 1: თანხა ლარში' }),
    '20',
  )
  // The note is optional for every kind, fines included.
  expect(
    screen.getByRole('textbox', { name: 'ჯარიმა 1: შენიშვნა' }),
  ).not.toBeRequired()
  // Fines subtract from the running total.
  expect(screen.getByText(/^\+80,50/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'ჩანაწერის შენახვა' }))
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(setMonthlyAdjustments).toHaveBeenCalledWith({
    data: {
      month: '2026-11',
      userId: 'worker',
      expectedVersion: 0,
      requestId: expect.any(String),
      adjustments: [
        {
          kind: 'premium',
          date: '2026-11-18',
          amountMinor: 10050,
          reason: '',
        },
        {
          kind: 'fine',
          date: '2026-11-05',
          amountMinor: 2000,
          reason: '',
        },
      ],
    },
  })
}, 10000)

it('asks for a line before saving a month that has no record yet', async () => {
  vi.mocked(getMonthlyEmployee).mockResolvedValue({
    ok: true,
    value: {
      timezone: 'Asia/Tbilisi',
      today: '2026-11-18',
      current: null,
      history: [],
      total: 0,
      pageSize: 10,
      closed: false,
      adjustmentsSettled: false,
    },
  })
  vi.mocked(setMonthlyAdjustments).mockClear()
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MonthlyAdjustmentsSheet
        actorId="accountant"
        month="2026-11"
        initialEmployee={{ id: 'worker', label: 'გიორგი' }}
        canEdit
        open
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  )

  await user.click(
    await screen.findByRole('button', { name: 'ჩანაწერის შენახვა' }),
  )
  expect(
    await screen.findByText('დაამატეთ ბონუსი, პრემია, კომპენსაცია ან ჯარიმა.'),
  ).toBeInTheDocument()
  expect(setMonthlyAdjustments).not.toHaveBeenCalled()
})
