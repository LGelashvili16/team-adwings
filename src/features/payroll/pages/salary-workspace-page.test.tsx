import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { SalaryWorkspace } from './salary-workspace-page'
import { MySalaryPage } from './my-salary-page'
import { getMySalary, getEmployeeSalary } from '../salary.functions'
import type { Actor } from '#/lib/authorization/actor'
import type { MySalaryDetail } from '../salary.types'

vi.mock('../salary.functions', () => ({
  getMySalary: vi.fn(),
  getEmployeeSalary: vi.fn(),
}))
vi.mock('../rest-day-policy.functions', () => ({
  getEmployeeRestDayPolicy: vi.fn().mockResolvedValue({
    ok: false,
    message: 'დასვენების დღის წესები ვერ ჩაიტვირთა.',
  }),
  setEmployeeRestDayPolicy: vi.fn(),
}))
vi.mock('../attendance-payroll.functions', () => ({
  getAttendancePayrollReview: vi.fn(),
  getEmployeeAttendancePayroll: vi.fn(),
  decideAttendancePayrollItem: vi.fn(),
  getMyLivePayroll: vi.fn().mockResolvedValue({
    ok: false,
    message: 'თანამშრომლის ჩანაწერი ვერ მოიძებნა.',
  }),
}))
vi.mock('../rates/payroll-rates.functions', async () => {
  const { DEFAULT_PAYROLL_RATE_RULES } =
    await import('../rates/payroll-rates.rules')
  return {
    getOwnPayrollRates: vi.fn().mockResolvedValue({
      currentMonth: '2026-11',
      current: DEFAULT_PAYROLL_RATE_RULES,
      upcoming: {
        effectiveMonth: '2027-01',
        rules: { ...DEFAULT_PAYROLL_RATE_RULES, eveningPercent: 115 },
      },
    }),
  }
})
vi.mock('../monthly.functions', () => ({
  getMonthlyPayroll: vi.fn(),
  getMonthlyEmployee: vi.fn(),
}))
vi.mock('../components/salary-editor', () => ({ SalaryEditor: () => null }))
vi.mock('#/features/employees/employment.functions', () => ({
  updateEmployeeEmployment: vi.fn(),
  discardEmployeeEmployment: vi.fn(),
}))
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useRouteContext: () => ({ actor }),
    useSearch: () => ({ page: 1, statementPage: 1 }),
    useNavigate: () => vi.fn(),
  }),
  Link: ({ children, 'aria-label': label }: React.ComponentProps<'a'>) => (
    <a href="/manage/payroll" aria-label={label}>
      {children}
    </a>
  ),
}))
const actor: Actor = {
  id: 'worker',
  name: 'თანამშრომელი',
  email: null,
  emailVerified: false,
  roles: ['employee'],
}
const view: MySalaryDetail = {
  employee: {
    userId: 'worker',
    name: 'თანამშრომელი',
    jobTitle: null,
    username: null,
    status: 'active',
    version: 0,
    current: null,
    next: null,
  },
  today: '2026-11-25',
  timezone: 'Asia/Tbilisi',
  history: [],
  total: 0,
  pageSize: 10,
  statements: { records: [], page: 1, total: 0, pageSize: 10 },
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getMySalary).mockResolvedValue({ ok: true, value: view })
  vi.mocked(getEmployeeSalary).mockResolvedValue({ ok: true, value: view })
})
function mount(person = actor, userId?: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      {userId ? (
        <SalaryWorkspace actor={person} page={1} userId={userId} />
      ) : (
        <MySalaryPage />
      )}
    </QueryClientProvider>,
  )
}
it('reads only the authenticated employee salary and presents missing agreements honestly', async () => {
  mount()
  expect(await screen.findByText('ხელფასი არ არის განსაზღვრული')).toBeVisible()
  expect(getMySalary).toHaveBeenCalledWith({
    data: { page: 1, statementPage: 1 },
  })
  expect(getEmployeeSalary).not.toHaveBeenCalled()
  expect(
    screen.queryByRole('button', { name: 'ხელფასის განსაზღვრა' }),
  ).not.toBeInTheDocument()
  // The live month has its own card; the empty payment archive stays hidden now that payouts are not recorded.
  expect(
    screen.getByRole('heading', { name: 'გამომუშავებული ხელფასი' }),
  ).toBeVisible()
  expect(
    screen.queryByText('გაცემული თანხები ჯერ არ არის'),
  ).not.toBeInTheDocument()
})
it('shows the real agreed rate and upcoming change without inventing monthly take-home totals', async () => {
  vi.mocked(getMySalary).mockResolvedValue({
    ok: true,
    value: {
      ...view,
      employee: {
        ...view.employee,
        version: 1,
        current: {
          version: 1,
          effectiveFrom: '2026-11-01',
          kind: 'hourly',
          amountMinor: 1525,
          amountBasis: 'gross',
          currency: 'GEL',
        },
        next: null,
      },
    },
  })
  mount()
  expect(await screen.findByText(/15,25/)).toBeVisible()
  expect(screen.getByText('საათში')).toBeVisible()
  expect(screen.getByText('დარიცხული თანხა')).toBeVisible()
  expect(screen.queryByText('გადასახდელი თანხა')).not.toBeInTheDocument()
  // Hourly employees see their bands and premiums, never internal review limits.
  expect(
    await screen.findByRole('heading', { name: 'ანაზღაურების წესები' }),
  ).toBeVisible()
  expect(screen.getByText('21:00-00:00')).toBeVisible()
  expect(screen.queryByText('მოკლე ცვლის ზღვარი')).not.toBeInTheDocument()
  expect(screen.queryByText('დასვენების დღის ბონუსი')).not.toBeInTheDocument()
  expect(screen.getByText(/წესები იცვლება/)).toBeVisible()
  expect(screen.getByText('საღამოს საათები: +10% → +15%')).toBeVisible()
})
it('shows finalized statement components and monthly pagination', async () => {
  vi.mocked(getMySalary).mockResolvedValue({
    ok: true,
    value: {
      ...view,
      statements: {
        page: 1,
        pageSize: 10,
        total: 11,
        records: [
          {
            month: '2026-11',
            amountBasis: 'net',
            baseMinor: 130000,
            bonusMinor: 10000,
            premiumMinor: 2000,
            compensationMinor: 0,
            fineMinor: 1000,
            totalMinor: 141000,
          },
        ],
      },
    },
  })
  mount()
  expect(
    await screen.findByRole('columnheader', { name: 'ჯამი' }),
  ).toBeVisible()
  expect(screen.getAllByText(/1\s410,00/)).toHaveLength(2)
  expect(screen.getAllByText('−10,00 ₾')).toHaveLength(2)
  expect(screen.getByRole('button', { name: /ყველა თვე/ })).toBeVisible()
  expect(screen.getByRole('link', { name: 'შემდეგი გვერდი' })).toBeVisible()
})
it.each(['admin', 'owner'] as const)(
  'allows %s to set their own salary on the management screen',
  async (role) => {
    mount({ ...actor, roles: [role] }, actor.id)
    await screen.findByText('ხელფასი არ არის განსაზღვრული')
    expect(
      screen.getByRole('button', { name: 'ხელფასის განსაზღვრა' }),
    ).toBeVisible()
    expect(
      screen.queryByText(
        'საკუთარი ხელფასის შესაცვლელად მიმართეთ სხვა უფლებამოსილ პირს.',
      ),
    ).not.toBeInTheDocument()
    expect(getEmployeeSalary).toHaveBeenCalledWith({
      data: { userId: actor.id, page: 1 },
    })
  },
)
it('keeps an accountant or explicitly denied owner read-only on their own salary', async () => {
  mount({ ...actor, roles: ['accountant'] }, actor.id)
  await screen.findByText('ხელფასი არ არის განსაზღვრული')
  expect(
    screen.queryByRole('button', { name: 'ხელფასის განსაზღვრა' }),
  ).not.toBeInTheDocument()
  expect(
    screen.getByText(
      'საკუთარი ხელფასის შესაცვლელად მიმართეთ სხვა უფლებამოსილ პირს.',
    ),
  ).toBeVisible()
})
