import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { SalaryEditor } from './salary-editor'
import { salaryKey } from '../salary.queries'
import { monthlyEmployeeQuery } from '../monthly.queries'
import { attendancePayrollKey } from '../attendance-payroll.queries'
import { setSalaryTerms } from '../salary.functions'
import type { SalaryEmployee } from '../salary.types'

vi.mock('../salary.functions', () => ({ setSalaryTerms: vi.fn() }))
vi.mock('../monthly.functions', () => ({
  getMonthlyEmployee: vi.fn(),
  getMonthlyPayroll: vi.fn(),
}))
vi.mock('../attendance-payroll.functions', () => ({
  getAttendancePayrollReview: vi.fn(),
  getEmployeeAttendancePayroll: vi.fn(),
  decideAttendancePayrollItem: vi.fn(),
}))
vi.mock('../rest-day-policy.functions', () => ({
  getEmployeeRestDayPolicy: vi.fn(),
  setEmployeeRestDayPolicy: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
const targets: SalaryEmployee[] = [
  {
    userId: 'worker',
    name: 'ტესტის თანამშრომელი',
    username: 'worker',
    jobTitle: null,
    status: 'active',
    version: 2,
    current: null,
    next: null,
  },
  {
    userId: 'other',
    name: 'მეორე თანამშრომელი',
    username: null,
    jobTitle: null,
    status: 'active',
    version: 4,
    current: null,
    next: null,
  },
]
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(setSalaryTerms).mockResolvedValue({ ok: true, value: { saved: 2 } })
})
function mount(client = new QueryClient()) {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <SalaryEditor
        actorId="accountant"
        targets={targets}
        today="2026-11-25"
        open
        onClose={onClose}
      />
    </QueryClientProvider>,
  )
  return onClose
}
it('saves exact bulk terms without a change reason on the first valid click', async () => {
  const client = new QueryClient()
  const cachedDetail = monthlyEmployeeQuery(
    'accountant',
    '2026-11',
    'worker',
    1,
  )
  client.setQueryData(cachedDetail.queryKey, { ok: false, message: 'მონახაზი' })
  const user = userEvent.setup(),
    onClose = mount(client)
  await user.click(await screen.findByRole('button', { name: 'შენახვა' }))
  expect(setSalaryTerms).not.toHaveBeenCalled()
  const amount = screen.getByRole('textbox', { name: /თანხა ლარში/ })
  await waitFor(() => expect(amount).toHaveFocus())
  expect(
    screen.queryByRole('textbox', { name: /ცვლილების მიზეზი/ }),
  ).not.toBeInTheDocument()
  await user.type(amount, '2400,29')
  await user.click(await screen.findByRole('button', { name: 'შენახვა' }))
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(client.getQueryData(cachedDetail.queryKey)).toBeUndefined()
  expect(setSalaryTerms).toHaveBeenCalledWith({
    data: {
      targets: [
        { userId: 'worker', expectedVersion: 2 },
        { userId: 'other', expectedVersion: 4 },
      ],
      effectiveFrom: '2026-11-25',
      kind: 'monthly',
      currency: 'GEL',
      amountMinor: 240029,
    },
  })
})
it('retains the complete draft and target revisions on a conflict', async () => {
  vi.mocked(setSalaryTerms).mockResolvedValue({
    ok: false,
    message: 'ხელფასი შეიცვალა. განაახლეთ მონაცემები.',
  })
  const user = userEvent.setup(),
    onClose = mount()
  await user.click(
    await screen.findByRole('combobox', { name: /ხელფასის ტიპი/ }),
  )
  await user.click(await screen.findByRole('option', { name: 'საათობრივი' }))
  await user.type(
    await screen.findByRole('textbox', { name: /თანხა ლარში/ }),
    '15.25',
  )
  await user.click(await screen.findByRole('button', { name: 'შენახვა' }))
  expect(
    await screen.findByText('ხელფასი შეიცვალა. განაახლეთ მონაცემები.'),
  ).toBeVisible()
  expect(screen.getByRole('textbox', { name: /თანხა ლარში/ })).toHaveValue(
    '15.25',
  )
  expect(
    screen.getByRole('combobox', { name: /ხელფასის ტიპი/ }),
  ).toHaveTextContent('საათობრივი')
  expect(onClose).not.toHaveBeenCalled()
})
it('prevents dismissal and repeated saves while the mutation is pending', async () => {
  let finish!: (value: { ok: true; value: { saved: number } }) => void
  vi.mocked(setSalaryTerms).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const user = userEvent.setup(),
    onClose = mount()
  await user.type(
    await screen.findByRole('textbox', { name: /თანხა ლარში/ }),
    '1200',
  )
  await user.click(await screen.findByRole('button', { name: 'შენახვა' }))
  expect(screen.getByRole('button', { name: 'შენახვა' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'დახურვა' })).toBeDisabled()
  await user.keyboard('{Escape}')
  expect(onClose).not.toHaveBeenCalled()
  finish({ ok: true, value: { saved: 2 } })
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
})
it('warns about already-paid periods and defaults effectiveFrom to the day after paidThroughDate', async () => {
  const client = new QueryClient()
  const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
  const paidTarget: SalaryEmployee = {
    ...targets[0],
    paidThroughDate: '2026-12-15',
  }
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <SalaryEditor
        actorId="accountant"
        targets={[paidTarget]}
        today="2026-12-15"
        open
        onClose={onClose}
      />
    </QueryClientProvider>,
  )
  expect(
    await screen.findByText(/ხელფასი უკვე გაცემულია.*ჩათვლით/),
  ).toBeVisible()
  const user = userEvent.setup()
  await user.type(
    screen.getByRole('textbox', { name: /თანხა ლარში/ }),
    '2100',
  )
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  expect(setSalaryTerms).toHaveBeenCalledWith({
    data: expect.objectContaining({
      effectiveFrom: '2026-12-16',
      amountMinor: 210000,
    }),
  })
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: salaryKey('accountant'),
  })
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: attendancePayrollKey('accountant'),
  })
})
