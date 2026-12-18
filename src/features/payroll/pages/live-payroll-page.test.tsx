import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnchorHTMLAttributes } from 'react'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import { LivePayrollPage } from './live-payroll-page'

type ReviewTestSearch = {
  month?: string
  employee?: string
  date?: string
  q: string
  period: 'all' | 'first' | 'second'
  details: boolean
  onlyFlagged: boolean
  page: number
}

const hrActor = {
  id: 'hr-1',
  name: 'HR მენეჯერი',
  email: 'hr@example.com',
  emailVerified: true,
  roles: ['hr_manager'],
}

const calls = vi.hoisted(() => {
  const search: ReviewTestSearch = {
    q: '',
    period: 'all',
    details: true,
    onlyFlagged: false,
    page: 1,
  }
  // Each test sets the signed-in actor; see beforeEach.
  const actor: unknown = null
  return {
    getReview: vi.fn(),
    getEmployeeDetail: vi.fn(),
    getMonthlyEmployee: vi.fn(),
    getEmployeeSalary: vi.fn(),
    navigate: vi.fn(),
    search,
    actor,
  }
})

/** Fills the live salary fields the review fixtures predate: no manual lines, salary from attendance. */
function withLiveFields(result: {
  ok: boolean
  value?: { records: Record<string, unknown>[] }
}) {
  if (!result.ok || !result.value) return result
  return {
    ...result,
    value: {
      inProgress: true,
      canReadPayroll: true,
      ...result.value,
      records: result.value.records.map((record) => {
        const breakdown = record.breakdown as { totalEarnedMinor: number }
        return {
          employment: 'confirmed',
          salaryMinor: breakdown.totalEarnedMinor,
          adjustments: {
            bonusMinor: 0,
            premiumMinor: 0,
            fineMinor: 0,
            undatedCount: 0,
          },
          totalMinor: breakdown.totalEarnedMinor,
          needsAttention: (record.needsReviewCount as number) > 0,
          ...record,
        }
      }),
    },
  }
}

vi.mock('../attendance-payroll.functions', () => ({
  getLivePayroll: (...args: unknown[]) =>
    Promise.resolve(calls.getReview(...args)).then(withLiveFields),
  getEmployeeAttendancePayroll: calls.getEmployeeDetail,
  decideAttendancePayrollItem: vi.fn(),
}))
vi.mock('../salary.functions', () => ({
  getEmployeeSalary: calls.getEmployeeSalary,
  setSalaryTerms: vi.fn(),
}))
vi.mock('../rest-day-policy.functions', () => ({
  getEmployeeRestDayPolicy: vi.fn(),
  setEmployeeRestDayPolicy: vi.fn(),
}))
vi.mock('#/features/employees/employment.functions', () => ({
  getEmployeeEmployment: vi.fn(),
  updateEmployeeEmployment: vi.fn(),
  discardEmployeeEmployment: vi.fn(),
}))
// The review sheet's attendance time correction imports these server functions.
vi.mock('#/features/attendance/attendance.functions', () => ({
  readCompanyUserAttendance: vi.fn(),
  readAttendanceReviewHistory: vi.fn(),
  amendAttendance: vi.fn(),
  decideAttendance: vi.fn(),
}))
vi.mock('#/features/gps/gps-visit-crew.functions', () => ({
  getGpsVisitCrew: vi.fn(),
  saveGpsVisitCrewCorrection: vi.fn(),
}))
vi.mock('#/features/gps/gps-travel.functions', () => ({
  saveJobTravelDistanceFn: vi.fn(),
}))
vi.mock('../monthly.functions', () => ({
  getMonthlyPayroll: vi.fn(),
  getMonthlyEmployee: calls.getMonthlyEmployee,
}))

/** The employee's monthly ledger as the sheet reads it: only the current lines matter here. */
function monthlyLedger(adjustments: Record<string, unknown>[]) {
  return {
    ok: true,
    value: {
      timezone: 'Asia/Tbilisi',
      today: '2026-11-20',
      current: adjustments.length > 0 ? { adjustments } : null,
      history: [],
      total: 0,
      pageSize: 10,
      closed: false,
      adjustmentsSettled: false,
    },
  }
}

vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useRouteContext: () => ({ actor: calls.actor }),
    useSearch: () => calls.search,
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

describe('LivePayrollPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    calls.getMonthlyEmployee.mockResolvedValue(monthlyLedger([]))
    calls.actor = hrActor
    calls.search = {
      q: '',
      period: 'all',
      details: true,
      onlyFlagged: false,
      page: 1,
    }
  })

  it('offers HR a start date link under the missing start date badge', async () => {
    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        period: 'all',
        records: [
          {
            userId: 'u-1',
            employment: 'unknown',
            employeeName: 'გიორგი',
            salaryKind: 'monthly',
            hasMixedSalaryKinds: false,
            proratedFixedMinor: 0,
            autoRestDayBonusEnabled: true,
            restDayClockInAllowed: true,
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
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <LivePayrollPage />
      </QueryClientProvider>,
    )

    expect(
      await screen.findByText('დასაქმების თარიღი არ არის მითითებული'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'გიორგი: დასაქმების თარიღის დამატება',
      }),
    ).toHaveTextContent('თარიღის დამატება')
  })

  describe('missing salary link', () => {
    /** A live row with the given setup state; the amounts do not matter for these checks. */
    function setupRow(row: {
      userId: string
      employeeName: string
      employment: 'confirmed' | 'unknown'
    }) {
      return {
        ...row,
        salaryKind: null,
        hasMixedSalaryKinds: false,
        proratedFixedMinor: 0,
        autoRestDayBonusEnabled: false,
        restDayClockInAllowed: false,
        hourlyCalculatedMinor: 0,
        hourlyPayableSeconds: 0,
        salaryMinor: null,
        totalMinor: null,
        breakdown: {
          standardSeconds: 0,
          standardAmountMinor: 0,
          fulfilledShiftDays: 0,
          scheduledShiftDays: 0,
          scheduledShiftSeconds: 0,
          eveningSeconds: 0,
          eveningAmountMinor: 0,
          nightSeconds: 0,
          nightAmountMinor: 0,
          restDaySeconds: 0,
          restDayAmountMinor: 0,
          gpsSeconds: 0,
          gpsAmountMinor: 0,
          totalWorkedSeconds: 8 * 3600,
          totalEarnedMinor: 0,
          fixedBaseNeedsConfirmation: false,
        },
        needsReviewCount: 0,
        totalItems: 0,
      }
    }

    function renderWithRows(records: ReturnType<typeof setupRow>[]) {
      calls.getReview.mockResolvedValue({
        ok: true,
        value: {
          month: '2026-11',
          rates: DEFAULT_PAYROLL_RATE_RULES,
          period: 'all',
          records,
          total: records.length,
          pageSize: 20,
          canReview: true,
        },
      })
      render(
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <LivePayrollPage />
        </QueryClientProvider>,
      )
    }

    it('opens the salary sheet in place from the salary column', async () => {
      calls.search = { ...calls.search, details: false }
      calls.getEmployeeSalary.mockResolvedValue({
        ok: true,
        value: {
          employee: {
            userId: 'u-1',
            name: 'ანატოლი',
            jobTitle: null,
            username: null,
            status: 'active',
            version: 3,
            current: null,
            next: null,
          },
          today: '2026-11-20',
          timezone: 'Asia/Tbilisi',
          history: [],
          total: 0,
          pageSize: 10,
        },
      })
      renderWithRows([
        setupRow({
          userId: 'u-1',
          employeeName: 'ანატოლი',
          employment: 'confirmed',
        }),
        setupRow({
          userId: 'u-2',
          employeeName: 'ნინო',
          employment: 'unknown',
        }),
      ])

      const salaryLink = await screen.findByRole('button', {
        name: 'ანატოლი: ხელფასის განსაზღვრა',
      })
      // The link replaces the empty salary amount instead of repeating under the badge.
      expect(salaryLink.closest('td')).toHaveTextContent('8:00:00')
      expect(
        screen.queryByText('არ არის განსაზღვრული', { exact: true }),
      ).not.toBeInTheDocument()
      // Without a start date the salary cannot be calculated, so only the date link is offered.
      expect(
        screen.getByRole('button', {
          name: 'ნინო: დასაქმების თარიღის დამატება',
        }),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'ნინო: ხელფასის განსაზღვრა' }),
      ).not.toBeInTheDocument()

      fireEvent.click(salaryLink)

      expect(
        await screen.findByRole('dialog', { name: 'ხელფასის განსაზღვრა' }),
      ).toBeInTheDocument()
      expect(calls.getEmployeeSalary).toHaveBeenCalledWith({
        data: { userId: 'u-1', page: 1 },
      })
    })

    it('moves the salary link under the badge while day-part details hide the salary column', async () => {
      renderWithRows([
        setupRow({
          userId: 'u-1',
          employeeName: 'ანატოლი',
          employment: 'confirmed',
        }),
      ])
      const links = await screen.findAllByRole('button', {
        name: 'ანატოლი: ხელფასის განსაზღვრა',
      })
      expect(links).toHaveLength(1)
      expect(links[0].closest('td')).toHaveTextContent(
        'ხელფასი არ არის განსაზღვრული',
      )
    })

    it('hides the salary link from actors without the salary grant', async () => {
      calls.actor = { ...hrActor, roles: ['supervisor'] }
      renderWithRows([
        setupRow({
          userId: 'u-1',
          employeeName: 'ანატოლი',
          employment: 'confirmed',
        }),
      ])
      expect(
        await screen.findByText('ხელფასი არ არის განსაზღვრული'),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /ხელფასის განსაზღვრა/ }),
      ).not.toBeInTheDocument()
    })

    it('hides the salary link on the own row without the self grant', async () => {
      renderWithRows([
        setupRow({
          userId: 'hr-1',
          employeeName: 'HR მენეჯერი',
          employment: 'confirmed',
        }),
      ])
      expect(
        await screen.findByText('ხელფასი არ არის განსაზღვრული'),
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /ხელფასის განსაზღვრა/ }),
      ).not.toBeInTheDocument()
    })
  })

  it('renders day-part bands with the period switch and details toggle for HR', async () => {
    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        period: 'all',
        records: [
          {
            userId: 'u-1',
            employeeName: 'გიორგი',
            salaryKind: 'monthly',
            hasMixedSalaryKinds: false,
            proratedFixedMinor: 0,
            autoRestDayBonusEnabled: true,
            restDayClockInAllowed: true,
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
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <LivePayrollPage />
      </QueryClientProvider>,
    )

    expect(
      screen.getByRole('heading', { name: 'თვის ხელფასები' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('გიორგი')).toBeInTheDocument()
    const searchInput = screen.getByRole('searchbox', {
      name: 'თანამშრომლის ძიება',
    })
    const monthButton = screen.getByRole('button', { name: /სახელფასო თვე/ })
    const periodTabs = screen.getByRole('tablist', {
      name: 'სახელფასო პერიოდი',
    })
    const detailsSwitch = screen.getByRole('switch', {
      name: 'დღის მონაკვეთები',
    })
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
        monthButton.compareDocumentPosition(periodTabs) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
    expect(
      Boolean(
        periodTabs.compareDocumentPosition(detailsSwitch) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
    expect(
      Boolean(
        detailsSwitch.compareDocumentPosition(flaggedSwitch) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)

    const employeeRow = screen.getByText('გიორგი').closest('tr')
    expect(
      employeeRow?.querySelector('[data-slot="avatar-fallback"]'),
    ).toHaveTextContent('Გ')
    expect(employeeRow).toHaveTextContent('ყოველთვიური')
    expect(screen.getByText('სტანდარტული')).toBeInTheDocument()
    expect(screen.getByText('საღამო (+10%)')).toBeInTheDocument()
    expect(screen.getByText('ღამე (+30%)')).toBeInTheDocument()
    expect(screen.getByText('დასვენების დღე')).toBeInTheDocument()
    expect(screen.getByText('ჯამი')).toBeInTheDocument()
    expect(employeeRow).toHaveTextContent('სრული ცვლა: 2/21')
    expect(employeeRow).toHaveTextContent('18:00:00')
    expect(employeeRow).toHaveTextContent('08:00:00')
    expect(employeeRow).toHaveTextContent('27:00:00')

    // Clicking calculation rules info button opens the rules popover
    const rulesButton = screen.getByRole('button', {
      name: 'გამოთვლის წესების ნახვა',
    })
    fireEvent.click(rulesButton)
    expect(await screen.findByText('როგორ ითვლება ხელფასი')).toBeInTheDocument()
    expect(screen.getByText('საათობრივი ანაზღაურება')).toBeInTheDocument()
    expect(
      screen.getByText('ბონუსი = (თვის ხელფასი ÷ სამუშაო დღეები) × 1.30'),
    ).toBeInTheDocument()

    // Switching to the first half returns to the first page
    fireEvent.click(
      screen.getByRole('tab', { name: 'პირველი ნახევარი (1-15 რიცხვი)' }),
    )
    expect(calls.navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        search: expect.objectContaining({
          period: 'first',
          details: true,
          page: 1,
        }),
      }),
    )
  })

  it('opens the detail sheet with band summary, weekly grouping, and working status filters', async () => {
    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        period: 'all',
        records: [
          {
            userId: 'u-2',
            employeeName: 'Demetrius Boyle',
            salaryKind: 'hourly',
            hasMixedSalaryKinds: false,
            proratedFixedMinor: 0,
            autoRestDayBonusEnabled: false,
            restDayClockInAllowed: true,
            hourlyCalculatedMinor: 32400,
            hourlyPayableSeconds: 16 * 3600,
            breakdown: {
              standardSeconds: 14 * 3600,
              standardAmountMinor: 28000,
              fulfilledShiftDays: 2,
              scheduledShiftDays: 5,
              scheduledShiftSeconds: 40 * 3600,
              eveningSeconds: 2 * 3600,
              eveningAmountMinor: 4400,
              nightSeconds: 0,
              nightAmountMinor: 0,
              restDaySeconds: 0,
              restDayAmountMinor: 0,
              gpsSeconds: 0,
              gpsAmountMinor: 0,
              totalWorkedSeconds: 16 * 3600,
              totalEarnedMinor: 32400,
              fixedBaseNeedsConfirmation: false,
            },
            needsReviewCount: 1,
            totalItems: 2,
          },
        ],
        total: 1,
        pageSize: 20,
        canReview: true,
      },
    })

    calls.getEmployeeDetail.mockResolvedValue({
      ok: true,
      value: {
        userId: 'u-2',
        employeeId: 'e-2',
        employeeName: 'Demetrius Boyle',
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        timezone: 'Asia/Tbilisi',
        salary: {
          version: 1,
          effectiveFrom: '2026-01-01',
          kind: 'hourly',
          amountBasis: 'net',
          amountMinor: 2000,
          currency: 'GEL',
        },
        restDayClockInAllowed: true,
        autoRestDayBonusEnabled: false,
        scheduledWorkingDays: 21,
        hasMixedSalaryKinds: false,
        fixedProrationComplete: false,
        proratedFixedMinor: 0,
        firstHalfProratedFixedMinor: 0,
        fixedProrationSegments: [],
        hourlyCalculatedMinor: 32400,
        hourlyPayableSeconds: 16 * 3600,
        firstHalfHourlyMinor: 32400,
        firstHalfHourlySeconds: 16 * 3600,
        breakdown: {
          standardSeconds: 14 * 3600,
          standardAmountMinor: 28000,
          fulfilledShiftDays: 2,
          scheduledShiftDays: 5,
          scheduledShiftSeconds: 40 * 3600,
          eveningSeconds: 2 * 3600,
          eveningAmountMinor: 4400,
          nightSeconds: 0,
          nightAmountMinor: 0,
          restDaySeconds: 0,
          restDayAmountMinor: 0,
          gpsSeconds: 0,
          gpsAmountMinor: 0,
          totalWorkedSeconds: 16 * 3600,
          totalEarnedMinor: 32400,
          fixedBaseNeedsConfirmation: false,
        },
        dailySummaries: [
          {
            date: '2026-11-05',
            scheduleKind: 'scheduled',
            employed: true,
            scheduledSeconds: 8 * 3600,
            fulfilledShift: true,
            standardSeconds: 8 * 3600,
            standardAmountMinor: 16000,
            eveningSeconds: 0,
            eveningAmountMinor: 0,
            nightSeconds: 0,
            nightAmountMinor: 0,
            restDaySeconds: 0,
            restDayAmountMinor: 0,
            gpsSeconds: 0,
            gpsAmountMinor: 0,
            totalWorkedSeconds: 8 * 3600,
            earnedMinor: 16000,
            hourlyEarnedMinor: 16000,
            needsReviewCount: 0,
            itemCount: 1,
            hasMissingAttendance: false,
            hasGps: false,
          },
          {
            date: '2026-11-12',
            scheduleKind: 'scheduled',
            employed: true,
            scheduledSeconds: 8 * 3600,
            fulfilledShift: true,
            standardSeconds: 6 * 3600,
            standardAmountMinor: 12000,
            eveningSeconds: 2 * 3600,
            eveningAmountMinor: 4400,
            nightSeconds: 0,
            nightAmountMinor: 0,
            restDaySeconds: 0,
            restDayAmountMinor: 0,
            gpsSeconds: 0,
            gpsAmountMinor: 0,
            totalWorkedSeconds: 8 * 3600,
            earnedMinor: 16400,
            hourlyEarnedMinor: 16400,
            needsReviewCount: 1,
            itemCount: 1,
            hasMissingAttendance: false,
            hasGps: false,
          },
        ],
        salaryNeedsReviewCount: 1,
        adjustmentsNeedsReviewCount: 0,
        canReview: true,
        canEditSelf: false,
        history: {},
        items: [
          {
            itemKey: 'hourly_earning:2026-11-05',
            itemKind: 'hourly_earning',
            date: '2026-11-05',
            title: 'საათობრივი ანაზღაურება (2026-11-05)',
            note: 'საათობრივი დარიცხვა (2026-11-05)',
            sourceHash: 'a'.repeat(64),
            calculatedSeconds: 8 * 3600,
            effectiveSeconds: 8 * 3600,
            calculatedAmountMinor: 16000,
            effectiveAmountMinor: 16000,
            flags: [],
            reviewStatus: 'ready',
            stage: 'salary',
            formula: {
              hourlyRateMinor: 2000,
              segments: [
                {
                  date: '2026-11-05',
                  band: 'daytime',
                  multiplierPercent: 100,
                  rateMinor: 2000,
                  seconds: 8 * 3600,
                  amountMinor: 16000,
                  sessionIds: ['s1'],
                },
              ],
            },
            decision: null,
          },
          {
            itemKey: 'hourly_earning:2026-11-12',
            itemKind: 'hourly_earning',
            date: '2026-11-12',
            title: 'საათობრივი ანაზღაურება (2026-11-12)',
            note: 'საათობრივი დარიცხვა (2026-11-12)',
            sourceHash: 'b'.repeat(64),
            calculatedSeconds: 8 * 3600,
            effectiveSeconds: 8 * 3600,
            calculatedAmountMinor: 16400,
            effectiveAmountMinor: 16400,
            flags: ['excess_daytime_hours'],
            reviewStatus: 'needs_review',
            stage: 'salary',
            formula: {
              hourlyRateMinor: 2000,
              segments: [
                {
                  date: '2026-11-12',
                  band: 'daytime',
                  multiplierPercent: 100,
                  rateMinor: 2000,
                  seconds: 6 * 3600,
                  amountMinor: 12000,
                  sessionIds: ['s2'],
                },
                {
                  date: '2026-11-12',
                  band: 'evening',
                  multiplierPercent: 110,
                  rateMinor: 2000,
                  seconds: 2 * 3600,
                  amountMinor: 4400,
                  sessionIds: ['s2'],
                },
              ],
            },
            decision: null,
          },
        ],
      },
    })

    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <LivePayrollPage />
      </QueryClientProvider>,
    )

    calls.getMonthlyEmployee.mockResolvedValue(
      monthlyLedger([
        { kind: 'bonus', amountMinor: 5000, reason: '', date: '2026-11-12' },
        {
          kind: 'fine',
          amountMinor: 1000,
          reason: 'დაგვიანება',
          date: '2026-11-05',
        },
        {
          kind: 'compensation',
          amountMinor: 20000,
          reason: '',
          date: '2026-11-20',
        },
      ]),
    )

    fireEvent.click(
      await screen.findByRole('button', { name: 'Demetrius Boyle' }),
    )

    // The sheet opens on the waiting day; the settled one shows under "all".
    expect(await screen.findByText(/ხუთშაბათი, 12/)).toBeInTheDocument()
    expect(screen.queryByText(/ხუთშაბათი, 5/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /ყველა\s*\(2\)/ }))
    // Clean Georgian weekday headings instead of duplicate ISO titles
    expect(screen.getByText(/ხუთშაბათი, 5/)).toBeInTheDocument()
    expect(screen.getByText(/ხუთშაბათი, 12/)).toBeInTheDocument()
    // Weekly grouping headers present
    expect(screen.getByText(/კვირა 2 · 2-8/)).toBeInTheDocument()
    expect(screen.getByText(/კვირა 3 · 9-15/)).toBeInTheDocument()
    // Boilerplate filler note is omitted
    expect(
      screen.queryByText('საათობრივი დარიცხვა (2026-11-05)'),
    ).not.toBeInTheDocument()

    // The headline adds bonuses and subtracts fines; compensation stays out of the live total.
    const composition = await screen.findByRole('group', {
      name: 'ჯამის შემადგენლობა',
    })
    expect(composition).toHaveTextContent(/დასწრებით\s*324,00/)
    expect(composition).toHaveTextContent(/ბონუსები\s*50,00/)
    expect(composition).toHaveTextContent(/ჯარიმები\s*10,00/)
    expect(screen.getByText(/^სულ · მთელი თვე/)).toBeInTheDocument()
    expect(screen.getByText(/364,00/)).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: /ბონუსები, პრემიები და ჯარიმები/ }),
    )
    expect(await screen.findByText('დაგვიანება')).toBeInTheDocument()
    expect(
      screen.getByText('საბოლოო ანგარიშსწორების ნაწილია, ჯამში არ შედის'),
    ).toBeInTheDocument()

    // Filter to only needs_review items inside the sheet
    fireEvent.click(
      screen.getByRole('button', { name: /გადასამოწმებელი\s*\(1\)/ }),
    )
    expect(screen.queryByText(/ხუთშაბათი, 5/)).not.toBeInTheDocument()
    expect(screen.getByText(/ხუთშაბათი, 12/)).toBeInTheDocument()

    // Moving to the next month goes through the page URL, so the table follows the sheet.
    fireEvent.click(screen.getByRole('button', { name: 'შემდეგი თვე' }))
    expect(calls.navigate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        search: expect.objectContaining({ month: '2026-12', page: 1 }),
      }),
    )
  })

  /** One hourly employee with a waiting GPS visit on 2026-11-17 that overlaps a clock-in. */
  function mockWaitingGpsEmployee() {
    const gpsVisit = {
      visitId: 'visit-1',
      jobId: '019a365d-37cc-7a5c-bfe1-1e0752235b68',
      jobTitle: 'ვაკის ბანერის მონტაჟი',
      workDate: '2026-11-17',
      timezone: 'Asia/Tbilisi',
      confirmedEntryAt: '2026-11-17T07:00:00.000Z',
      confirmedExitAt: '2026-11-17T09:00:00.000Z',
      onSiteSeconds: 7200,
      visitStatus: 'completed' as const,
      note: null,
      payrollReviewStatus: 'needs_review' as const,
      payrollAmountMinor: 4667,
    }
    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        period: 'all',
        total: 1,
        pageSize: 20,
        canReview: true,
        records: [
          {
            userId: 'u-gps',
            employeeName: 'ლუკა მაისურაძე',
            salaryKind: 'hourly',
            hasMixedSalaryKinds: false,
            proratedFixedMinor: 0,
            autoRestDayBonusEnabled: false,
            restDayClockInAllowed: true,
            hourlyCalculatedMinor: 18000,
            hourlyPayableSeconds: 9 * 3600,
            breakdown: {
              standardSeconds: 9 * 3600,
              standardAmountMinor: 18000,
              fulfilledShiftDays: 1,
              scheduledShiftDays: 21,
              scheduledShiftSeconds: 21 * 9 * 3600,
              eveningSeconds: 0,
              eveningAmountMinor: 0,
              nightSeconds: 0,
              nightAmountMinor: 0,
              restDaySeconds: 0,
              restDayAmountMinor: 0,
              gpsSeconds: 0,
              gpsAmountMinor: 0,
              pendingGpsSeconds: 8400,
              pendingGpsAmountMinor: 4667,
              gpsWaitingCount: 1,
              totalWorkedSeconds: 9 * 3600,
              totalEarnedMinor: 18000,
              fixedBaseNeedsConfirmation: false,
            },
            gpsVisits: [gpsVisit],
            needsReviewCount: 0,
            totalItems: 2,
          },
        ],
      },
    })
    calls.getEmployeeDetail.mockResolvedValue({
      ok: true,
      value: {
        userId: 'u-gps',
        employeeId: 'e-gps',
        employeeName: 'ლუკა მაისურაძე',
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        timezone: 'Asia/Tbilisi',
        salary: {
          version: 1,
          effectiveFrom: '2026-11-01',
          kind: 'hourly',
          amountBasis: 'net',
          amountMinor: 2000,
          currency: 'GEL',
        },
        restDayClockInAllowed: true,
        autoRestDayBonusEnabled: false,
        scheduledWorkingDays: 21,
        hasMixedSalaryKinds: false,
        fixedProrationComplete: false,
        proratedFixedMinor: 0,
        firstHalfProratedFixedMinor: 0,
        fixedProrationSegments: [],
        hourlyCalculatedMinor: 18000,
        hourlyPayableSeconds: 9 * 3600,
        firstHalfHourlyMinor: 0,
        firstHalfHourlySeconds: 0,
        breakdown: {
          standardSeconds: 9 * 3600,
          standardAmountMinor: 18000,
          fulfilledShiftDays: 1,
          scheduledShiftDays: 21,
          scheduledShiftSeconds: 21 * 9 * 3600,
          eveningSeconds: 0,
          eveningAmountMinor: 0,
          nightSeconds: 0,
          nightAmountMinor: 0,
          restDaySeconds: 0,
          restDayAmountMinor: 0,
          gpsSeconds: 0,
          gpsAmountMinor: 0,
          pendingGpsSeconds: 8400,
          pendingGpsAmountMinor: 4667,
          gpsWaitingCount: 1,
          totalWorkedSeconds: 9 * 3600,
          totalEarnedMinor: 18000,
          fixedBaseNeedsConfirmation: false,
        },
        dailySummaries: [],
        gpsVisits: [gpsVisit],
        salaryNeedsReviewCount: 0,
        adjustmentsNeedsReviewCount: 0,
        canReview: true,
        canReviewGps: true,
        canEditSelf: false,
        history: {},
        items: [
          {
            itemKey: 'gps_job_earning:visit-1',
            itemKind: 'gps_job_earning',
            date: '2026-11-17',
            title: 'GPS სამუშაო · ვაკის ბანერის მონტაჟი (2026-11-17)',
            note: 'GPS ობიექტზე მუშაობა (ვაკის ბანერის მონტაჟი, 2026-11-17)',
            sourceHash: 'a'.repeat(64),
            calculatedSeconds: 8400,
            effectiveSeconds: 8400,
            calculatedAmountMinor: 4667,
            effectiveAmountMinor: 4667,
            flags: [],
            reviewStatus: 'needs_review',
            stage: 'salary',
            formula: {
              hourlyRateMinor: 2000,
              allowanceMinutes: 20,
              segments: [
                {
                  date: '2026-11-17',
                  band: 'daytime',
                  multiplierPercent: 100,
                  rateMinor: 2000,
                  seconds: 7200,
                  amountMinor: 4000,
                  sessionIds: [],
                },
                {
                  date: '2026-11-17',
                  band: 'gps_allowance',
                  multiplierPercent: 100,
                  rateMinor: 2000,
                  seconds: 1200,
                  amountMinor: 667,
                  sessionIds: [],
                },
              ],
              jobId: gpsVisit.jobId,
              jobTitle: gpsVisit.jobTitle,
              visitId: gpsVisit.visitId,
              confirmedEntryAt: gpsVisit.confirmedEntryAt,
              confirmedExitAt: gpsVisit.confirmedExitAt,
              onSiteSeconds: 7200,
              overlapSeconds: 7200,
              overlappingSessions: [
                {
                  id: 'manual-1',
                  workDate: '2026-11-17',
                  startedAt: '2026-11-17T06:00:00.000Z',
                  endedAt: '2026-11-17T15:00:00.000Z',
                  overlapSeconds: 7200,
                },
              ],
            },
            decision: null,
          },
        ],
      },
    })
  }

  it('shows waiting GPS outside the total until a GPS reviewer approves it', async () => {
    mockWaitingGpsEmployee()

    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <LivePayrollPage />
      </QueryClientProvider>,
    )

    // Waiting GPS never blocks the row: its count follows the status, outside the total.
    expect(await screen.findByText('GPS მოლოდინში (1)')).toBeInTheDocument()
    expect(screen.getByText('მოლოდინში: 1')).toBeInTheDocument()
    // GPS zone time in the table opens the detailed job popover without opening the sheet.
    const tableGpsButton = screen.getByRole('button', {
      name: /GPS ზონის დეტალების ნახვა/,
    })
    fireEvent.click(tableGpsButton)
    expect(await screen.findByText('ვაკის ბანერის მონტაჟი')).toBeInTheDocument()
    expect(screen.getByText(/11:00 - 13:00/)).toBeInTheDocument()
    expect(calls.getEmployeeDetail).not.toHaveBeenCalled()

    // The sheet shows the clock-in time approval would replace and keeps the amount outside the total.
    fireEvent.click(screen.getByRole('button', { name: 'ლუკა მაისურაძე' }))
    expect(await screen.findByText(/10:00 - 19:00/)).toBeInTheDocument()
    expect(screen.getByText(/ჩანაცვლდება/)).toBeInTheDocument()
    expect(
      screen.getByText(/ხელფასს დადასტურების შემდეგ დაემატება/),
    ).toBeInTheDocument()
    expect(
      screen.getByText('დადასტურებამდე ჯამში არ შედის'),
    ).toBeInTheDocument()
    expect(screen.getByText(/მოლოდინში \(1\):/)).toBeInTheDocument()
    // A GPS reviewer can also correct who was in the vehicle.
    expect(
      screen.getByRole('button', { name: 'შემსრულებლები' }),
    ).toBeInTheDocument()

    // A GPS reviewer adjusts the item; the form explains replacement and addition.
    fireEvent.click(screen.getByRole('button', { name: 'გადამოწმება' }))
    expect(
      await screen.findByText(/ჩაანაცვლებს იმავე დროის ღილაკით/),
    ).toBeInTheDocument()
  })
  it('opens the linked employee sheet on the GPS day and clears the link on close', async () => {
    mockWaitingGpsEmployee()
    calls.search = {
      ...calls.search,
      month: '2026-11',
      employee: 'u-gps',
      date: '2026-11-17',
    }

    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <LivePayrollPage />
      </QueryClientProvider>,
    )

    // The sheet opens without a row click, named from its own data, on the linked day.
    const sheet = await screen.findByRole('dialog')
    expect(await within(sheet).findByText('ლუკა მაისურაძე')).toBeInTheDocument()
    expect(
      await within(sheet).findByText(/ხელფასს დადასტურების შემდეგ დაემატება/),
    ).toBeInTheDocument()
    expect(calls.getEmployeeDetail).toHaveBeenCalledWith({
      data: { month: '2026-11', userId: 'u-gps' },
    })

    fireEvent.keyDown(sheet, { key: 'Escape' })
    expect(calls.navigate).toHaveBeenCalledWith(
      expect.objectContaining({ replace: true }),
    )
    const update = calls.navigate.mock.calls.at(-1)?.[0] as {
      search: (current: Record<string, unknown>) => Record<string, unknown>
    }
    expect(update.search(calls.search)).toMatchObject({
      month: '2026-11',
      employee: undefined,
      date: undefined,
    })
  })
})
