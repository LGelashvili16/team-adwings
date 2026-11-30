import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnchorHTMLAttributes } from 'react'
import { AttendancePayrollReviewPage } from './attendance-payroll-review-page'

const calls = vi.hoisted(() => ({
  getReview: vi.fn(),
  navigate: vi.fn(),
}))

vi.mock('../attendance-payroll.functions', () => ({
  getAttendancePayrollReview: calls.getReview,
  getEmployeeAttendancePayroll: vi.fn(),
  decideAttendancePayrollItem: vi.fn(),
}))
vi.mock('../monthly.functions', () => ({
  getMonthlyPayroll: vi.fn(),
  getMonthlyEmployee: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useRouteContext: () => ({
      actor: {
        id: 'hr-1',
        name: 'HR მენეჯერი',
        email: 'hr@example.com',
        emailVerified: true,
        roles: ['hr_manager'],
      },
    }),
    useSearch: () => ({
      q: '',
      onlyFlagged: false,
      page: 1,
    }),
    useNavigate: () => calls.navigate,
  }),
  Link: ({
    to,
    search: _search,
    resetScroll: _resetScroll,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string
    search?: Record<string, unknown>
    resetScroll?: boolean
  }) => <a href={to} {...props} />,
}))

describe('AttendancePayrollReviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders cleanly for HR when navigating without a month query param', async () => {
    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        records: [
          {
            userId: 'u-1',
            employeeName: 'გიორგი',
            salaryKind: 'monthly',
            hasMixedSalaryKinds: false,
            proratedFixedMinor: 0,
            autoRestDayBonusEnabled: true,
            restDayClockInAllowed: true,
            autoBonusMinor: 13000,
            hourlyCalculatedMinor: 0,
            hourlyPayableSeconds: 0,
            breakdown: {
              standardSeconds: 18 * 3600,
              standardAmountMinor: 220000,
              fulfilledShiftDays: 2,
              scheduledShiftDays: 21,
              scheduledShiftSeconds: 21 * 9 * 3600,
              eveningSeconds: 3600,
              eveningAmountMinor: 0,
              nightSeconds: 0,
              nightAmountMinor: 0,
              restDaySeconds: 8 * 3600,
              restDayAmountMinor: 13000,
              gpsSeconds: 0,
              gpsAmountMinor: 0,
              totalWorkedSeconds: 27 * 3600,
              totalEarnedMinor: 233000,
              fixedBaseNeedsConfirmation: false,
            },
            needsReviewCount: 1,
            totalItems: 1,
          },
        ],
        total: 1,
        pageSize: 20,
        canReview: true,
      },
    })

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AttendancePayrollReviewPage />
      </QueryClientProvider>,
    )

    expect(
      screen.getByRole('heading', { name: 'დასწრებით გამოთვლები' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('გიორგი')).toBeInTheDocument()
    const searchInput = screen.getByRole('searchbox', {
      name: 'თანამშრომლის ძიება',
    })
    const monthButton = screen.getByRole('button', { name: /სახელფასო თვე/ })
    const flaggedSwitch = screen.getByRole('switch', {
      name: 'მხოლოდ გადასამოწმებელი',
    })
    expect(searchInput.closest('[data-slot="input-group"]')).toHaveClass(
      'rounded-full',
    )
    expect(
      Boolean(
        searchInput.compareDocumentPosition(monthButton) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
    expect(
      Boolean(
        monthButton.compareDocumentPosition(flaggedSwitch) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
    const employeeRow = screen.getByText('გიორგი').closest('tr')
    expect(
      employeeRow?.querySelector('[data-slot="avatar-fallback"]'),
    ).toHaveTextContent('Გ')
    expect(employeeRow).toHaveTextContent('ყოველთვიური')
    expect(employeeRow).not.toHaveTextContent('ფიქსირებული ყოველთვიური')
    expect(screen.getByText('სტანდარტული')).toBeInTheDocument()
    expect(screen.getByText('საღამო (+10%)')).toBeInTheDocument()
    expect(screen.getByText('ღამე (+30%)')).toBeInTheDocument()
    expect(screen.getByText('დასვენების დღე')).toBeInTheDocument()
    expect(screen.getByText('ჯამი')).toBeInTheDocument()
    expect(employeeRow).toHaveTextContent('სრული ცვლა: 2/21')
    expect(employeeRow).toHaveTextContent('18:00:00')
    expect(employeeRow).toHaveTextContent('08:00:00')
    expect(employeeRow).toHaveTextContent('27:00:00')
    expect(screen.getByRole('tablist')).toBeInTheDocument()
  })
})
