import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_PAYROLL_RATE_RULES } from '../payroll-rates.rules'
import { PayrollRatesPage } from './payroll-rates-page'
import type { Actor } from '#/lib/authorization/actor'
import type { PayrollRatesView } from '../payroll-rates.types'

const calls = vi.hoisted(() => ({
  getPayrollRates: vi.fn(),
  getPayrollRatesHistory: vi.fn(),
  updatePayrollRates: vi.fn(),
  withdrawPayrollRates: vi.fn(),
}))

vi.mock('../payroll-rates.functions', () => ({
  getPayrollRates: calls.getPayrollRates,
  getPayrollRatesHistory: calls.getPayrollRatesHistory,
  updatePayrollRates: calls.updatePayrollRates,
  withdrawPayrollRates: calls.withdrawPayrollRates,
}))
// The save hook invalidates these features' caches; their server functions must not load here.
vi.mock('../../attendance-payroll.functions', () => ({
  getLivePayroll: vi.fn(),
  getEmployeeAttendancePayroll: vi.fn(),
  getMyLivePayroll: vi.fn(),
  decideAttendancePayrollItem: vi.fn(),
}))
vi.mock('../../monthly.functions', () => ({
  getMonthlyPayroll: vi.fn(),
  getMonthlyEmployee: vi.fn(),
}))
// The shared payroll header and tabs are covered by their own pages; this test is about the rules.
vi.mock('../../components/payroll-page-header', () => ({
  PayrollPageHeader: ({
    title,
    children,
  }: {
    title: string
    children?: React.ReactNode
  }) => (
    <header>
      <h1>{title}</h1>
      {children}
    </header>
  ),
}))
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useRouteContext: () => ({ actor }),
    useSearch: () => ({ historyPage: 1 }),
  }),
  Link: ({ children }: { children?: React.ReactNode }) => (
    <a href="/manage/payroll/rates">{children}</a>
  ),
}))

const actor: Actor = {
  id: 'hr',
  name: 'HR',
  email: null,
  emailVerified: false,
  roles: ['hr_manager'],
}

function rulesView(
  overrides: Partial<PayrollRatesView> = {},
): PayrollRatesView {
  return {
    currentMonth: '2026-12',
    current: {
      rules: DEFAULT_PAYROLL_RATE_RULES,
      version: null,
      effectiveMonth: null,
      cancellable: false,
    },
    scheduled: [],
    earliestMonth: '2026-12',
    latestVersion: 0,
    canEdit: true,
    hourlyEmployeeCount: 3,
    ...overrides,
  }
}

function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <PayrollRatesPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  calls.getPayrollRatesHistory.mockResolvedValue({
    entries: [],
    page: 1,
    pageSize: 10,
    total: 0,
    timezone: 'Asia/Tbilisi',
  })
})

it('puts the rule groups in tabs and counts unsaved edits on each tab', async () => {
  calls.getPayrollRates.mockResolvedValue(rulesView())
  mount()
  const tabs = await screen.findByRole('tablist', { name: 'წესების ჯგუფები' })
  const clockTab = within(tabs).getByRole('tab', { name: /საათობრივი/ })
  const gpsTab = within(tabs).getByRole('tab', { name: /GPS/ })
  expect(within(tabs).getAllByRole('tab')).toHaveLength(5)
  expect(
    within(tabs).getByRole('tab', { name: /მივლინება/ }),
  ).toBeInTheDocument()
  expect(clockTab).toHaveAttribute('aria-selected', 'true')
  // The rules in force and the save panel sit beside the tabs.
  expect(screen.getByRole('heading', { name: 'მოქმედი წესები' })).toBeVisible()
  expect(
    screen.getByRole('heading', { name: 'ცვლილების შენახვა' }),
  ).toBeVisible()
  // With nothing scheduled the editor sees a header-only status, not an empty section.
  expect(
    screen.queryByRole('heading', { name: 'დაგეგმილი ცვლილებები' }),
  ).not.toBeInTheDocument()

  const evening = screen.getByRole('group', { name: 'საღამოს საათები' })
  fireEvent.change(within(evening).getByLabelText(/კოეფიციენტი/), {
    target: { value: '125' },
  })
  expect(within(evening).getByText('ამჟამად: +10%')).toBeVisible()
  expect(clockTab).toHaveTextContent('1 ცვლილება')
  expect(gpsTab).not.toHaveTextContent('ცვლილება')
  expect(screen.getByText('ცვლილებები (1)')).toBeVisible()

  // Switching groups keeps the hidden edit and its preview.
  fireEvent.click(gpsTab)
  expect(gpsTab).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('group', { name: 'დამატებითი დრო' })).toBeVisible()
  expect(clockTab).toHaveTextContent('1 ცვლილება')
  expect(screen.getByText('ცვლილებები (1)')).toBeVisible()
})

it('opens the tab that holds an invalid field when saving fails validation', async () => {
  calls.getPayrollRates.mockResolvedValue(rulesView())
  mount()
  const tabs = await screen.findByRole('tablist', { name: 'წესების ჯგუფები' })
  const clockTab = within(tabs).getByRole('tab', { name: /საათობრივი/ })
  const evening = screen.getByRole('group', { name: 'საღამოს საათები' })
  const input = within(evening).getByLabelText(/კოეფიციენტი/)
  fireEvent.change(input, { target: { value: '' } })
  fireEvent.click(within(tabs).getByRole('tab', { name: /ზღვრები/ }))
  fireEvent.click(screen.getByRole('button', { name: 'შენახვა' }))

  await waitFor(() => expect(clockTab).toHaveAttribute('aria-selected', 'true'))
  expect(clockTab).toHaveTextContent('შეცდომა')
  await waitFor(() => expect(input).toHaveFocus())
  expect(input).toHaveAttribute('aria-invalid', 'true')
})

it('cancels a scheduled change without also saving the rules form', async () => {
  calls.getPayrollRates.mockResolvedValue(
    rulesView({
      latestVersion: 4,
      scheduled: [
        {
          version: 4,
          effectiveMonth: '2027-01',
          rules: { ...DEFAULT_PAYROLL_RATE_RULES, eveningPercent: 120 },
          cancellable: true,
        },
      ],
    }),
  )
  calls.withdrawPayrollRates.mockResolvedValue({ ok: true, value: null })
  mount()
  const scheduled = await screen.findByRole('listitem', {
    name: 'იანვარი 2027-დან',
  })
  fireEvent.click(within(scheduled).getByRole('button', { name: 'გაუქმება' }))
  const dialog = await screen.findByRole('dialog', {
    name: 'ცვლილების გაუქმება',
  })
  fireEvent.click(within(dialog).getByRole('button', { name: 'გაუქმება' }))

  await waitFor(() =>
    expect(calls.withdrawPayrollRates).toHaveBeenCalledTimes(1),
  )
  // The dialog sits inside the editor form in the React tree; its submit must not bubble there.
  expect(calls.updatePayrollRates).not.toHaveBeenCalled()
})

it('shows view-only people a clock and GPS comparison and scheduled differences', async () => {
  calls.getPayrollRates.mockResolvedValue(
    rulesView({
      canEdit: false,
      scheduled: [
        {
          version: 4,
          effectiveMonth: '2027-01',
          rules: { ...DEFAULT_PAYROLL_RATE_RULES, eveningPercent: 120 },
          cancellable: true,
        },
      ],
    }),
  )
  mount()
  const table = await screen.findByRole('table')
  expect(
    within(table).getByRole('columnheader', { name: 'საათობრივი' }),
  ).toBeVisible()
  expect(
    within(table).getByRole('columnheader', { name: 'GPS სამუშაოები' }),
  ).toBeVisible()
  expect(screen.getByText('მხოლოდ ნახვა')).toBeVisible()
  expect(
    screen.queryByRole('form', { name: 'ანაზღაურების წესების ცვლილება' }),
  ).not.toBeInTheDocument()

  const scheduled = screen.getByRole('listitem', { name: 'იანვარი 2027-დან' })
  expect(within(scheduled).getByText('საღამოს საათები')).toBeVisible()
  expect(within(scheduled).getByText('+20%')).toBeVisible()
  // Viewers cannot cancel a scheduled change.
  expect(within(scheduled).queryByRole('button')).not.toBeInTheDocument()
})
