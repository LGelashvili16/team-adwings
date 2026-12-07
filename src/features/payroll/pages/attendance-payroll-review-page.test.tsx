import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnchorHTMLAttributes } from 'react'
import { DEFAULT_PAYROLL_RATE_RULES } from '../rates/payroll-rates.rules'
import { AttendancePayrollReviewPage } from './attendance-payroll-review-page'

type ReviewTestSearch = {
  q: string
  period: 'all' | 'first' | 'second'
  week: number | undefined
  onlyFlagged: boolean
  page: number
}

const calls = vi.hoisted(() => {
  const search: ReviewTestSearch = {
    q: '',
    period: 'all',
    week: undefined,
    onlyFlagged: false,
    page: 1,
  }
  return {
    getReview: vi.fn(),
    getEmployeeDetail: vi.fn(),
    navigate: vi.fn(),
    search,
  }
})

vi.mock('../attendance-payroll.functions', () => ({
  getAttendancePayrollReview: calls.getReview,
  getEmployeeAttendancePayroll: calls.getEmployeeDetail,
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

describe('AttendancePayrollReviewPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    calls.search = {
      q: '',
      period: 'all',
      week: undefined,
      onlyFlagged: false,
      page: 1,
    }
  })

  it('renders band breakdown with period switch and week selector for HR', async () => {
    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        period: 'all',
        week: null,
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
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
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
    const periodTabs = screen.getByRole('tablist', {
      name: 'სახელფასო პერიოდი',
    })
    const weekTrigger = screen.getByRole('combobox', { name: 'კვირის ფილტრი' })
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
        periodTabs.compareDocumentPosition(weekTrigger) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
    expect(
      Boolean(
        weekTrigger.compareDocumentPosition(flaggedSwitch) &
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

    // Switching to first half navigates with period='first' and clears week
    fireEvent.click(
      screen.getByRole('tab', { name: 'პირველი ნახევარი (1-15 რიცხვი)' }),
    )
    expect(calls.navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        search: expect.objectContaining({
          period: 'first',
          week: undefined,
          page: 1,
        }),
      }),
    )
  })

  it('switches to Mon-Sun weekly columns when a specific week is selected', async () => {
    calls.search = {
      q: '',
      period: 'all',
      week: 2,
      onlyFlagged: false,
      page: 1,
    }

    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        period: 'all',
        week: 2,
        records: [
          {
            userId: 'u-2',
            employeeName: 'Demetrius Boyle',
            salaryKind: 'hourly',
            hasMixedSalaryKinds: false,
            proratedFixedMinor: 0,
            autoRestDayBonusEnabled: false,
            restDayClockInAllowed: true,
            autoBonusMinor: 0,
            hourlyCalculatedMinor: 42000,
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
            days: [
              {
                date: '2026-11-02',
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
                autoBonusMinor: 0,
                hourlyEarnedMinor: 16000,
                needsReviewCount: 0,
                itemCount: 1,
                hasMissingAttendance: false,
                hasGps: false,
              },
              {
                date: '2026-11-05',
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
                autoBonusMinor: 0,
                hourlyEarnedMinor: 16400,
                needsReviewCount: 1,
                itemCount: 1,
                hasMissingAttendance: false,
                hasGps: false,
              },
            ],
            needsReviewCount: 1,
            totalItems: 2,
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
        <AttendancePayrollReviewPage />
      </QueryClientProvider>,
    )

    expect(await screen.findByText('Demetrius Boyle')).toBeInTheDocument()
    for (const weekday of ['ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ', 'კვი']) {
      expect(screen.getByText(weekday)).toBeInTheDocument()
    }
    expect(screen.getByText('კვირის ჯამი')).toBeInTheDocument()
    expect(screen.queryByText('საღამო (+10%)')).not.toBeInTheDocument()
    const row = screen.getByText('Demetrius Boyle').closest('tr')
    expect(row).toHaveTextContent('08:00:00')
    expect(row).toHaveTextContent('16:00:00')
    expect(row).toHaveTextContent('სრული ცვლა: 2/5')
  })

  it('opens the detail sheet with band summary, weekly grouping, and working status filters', async () => {
    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        period: 'all',
        week: null,
        records: [
          {
            userId: 'u-2',
            employeeName: 'Demetrius Boyle',
            salaryKind: 'hourly',
            hasMixedSalaryKinds: false,
            proratedFixedMinor: 0,
            autoRestDayBonusEnabled: false,
            restDayClockInAllowed: true,
            autoBonusMinor: 0,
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
        autoBonusMinor: 0,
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
            autoBonusMinor: 0,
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
            autoBonusMinor: 0,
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
        <AttendancePayrollReviewPage />
      </QueryClientProvider>,
    )

    fireEvent.click(
      await screen.findByRole('button', { name: 'Demetrius Boyle' }),
    )

    // Clean Georgian weekday headings instead of duplicate ISO titles
    expect(await screen.findByText(/ხუთშაბათი, 5/)).toBeInTheDocument()
    expect(screen.getByText(/ხუთშაბათი, 12/)).toBeInTheDocument()
    // Weekly grouping headers present
    expect(screen.getByText(/კვირა 2 · 2-8/)).toBeInTheDocument()
    expect(screen.getByText(/კვირა 3 · 9-15/)).toBeInTheDocument()
    // Boilerplate filler note is omitted
    expect(
      screen.queryByText('საათობრივი დარიცხვა (2026-11-05)'),
    ).not.toBeInTheDocument()

    // Filter to only needs_review items inside the sheet
    fireEvent.click(
      screen.getByRole('button', { name: /გადასამოწმებელია \(1\)/ }),
    )
    expect(screen.queryByText(/ხუთშაბათი, 5/)).not.toBeInTheDocument()
    expect(screen.getByText(/ხუთშაბათი, 12/)).toBeInTheDocument()
  })

  it('shows clickable GPS zone conflict details in the table and explicit HR choices in the review sheet', async () => {
    const conflictVisit = {
      visitId: 'visit-1',
      jobId: '019a365d-37cc-7a5c-bfe1-1e0752235b68',
      jobTitle: 'ვაკის ბანერის მონტაჟი',
      workDate: '2026-11-17',
      timezone: 'Asia/Tbilisi',
      confirmedEntryAt: '2026-11-17T07:00:00.000Z',
      confirmedExitAt: '2026-11-17T09:00:00.000Z',
      onSiteSeconds: 7200,
      mode: 'automatic' as const,
      visitStatus: 'completed' as const,
      crewOutcome: 'conflict_open_session' as const,
      conflictReason: 'თანამშრომელს უკვე ჰქონდა ღია ხელით დასწრების სესია.',
      attendanceSessionId: null,
      payrollReviewStatus: 'needs_review' as const,
      payrollAmountMinor: 5200,
    }
    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        period: 'all',
        week: null,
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
            autoBonusMinor: 0,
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
              pendingGpsSeconds: 7200,
              totalWorkedSeconds: 9 * 3600,
              totalEarnedMinor: 18000,
              fixedBaseNeedsConfirmation: false,
            },
            gpsVisits: [conflictVisit],
            needsReviewCount: 1,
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
        autoBonusMinor: 0,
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
          pendingGpsSeconds: 7200,
          totalWorkedSeconds: 9 * 3600,
          totalEarnedMinor: 18000,
          fixedBaseNeedsConfirmation: false,
        },
        dailySummaries: [],
        gpsVisits: [conflictVisit],
        salaryNeedsReviewCount: 1,
        adjustmentsNeedsReviewCount: 0,
        canReview: true,
        canEditSelf: false,
        history: {},
        items: [
          {
            itemKey: 'gps_conflict:visit-1',
            itemKind: 'gps_conflict',
            date: '2026-11-17',
            title:
              'GPS დასწრების კონფლიქტი · ვაკის ბანერის მონტაჟი (2026-11-17)',
            note: 'თანამშრომელს უკვე ჰქონდა ღია ხელით დასწრების სესია.',
            sourceHash: 'a'.repeat(64),
            calculatedSeconds: 7200,
            effectiveSeconds: 0,
            calculatedAmountMinor: 5200,
            effectiveAmountMinor: 0,
            flags: ['gps_conflict_manual_punch'],
            reviewStatus: 'needs_review',
            stage: 'salary',
            formula: {
              hourlyRateMinor: 2000,
              multiplierPercent: 130,
              allowanceMinutes: 0,
              jobId: conflictVisit.jobId,
              jobTitle: conflictVisit.jobTitle,
              visitId: conflictVisit.visitId,
              confirmedEntryAt: conflictVisit.confirmedEntryAt,
              confirmedExitAt: conflictVisit.confirmedExitAt,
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

    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <AttendancePayrollReviewPage />
      </QueryClientProvider>,
    )

    // Clickable pending GPS zone time directly in the table opens the detailed job popover without opening the sheet
    const tableGpsButton = await screen.findByRole('button', {
      name: /გადასამოწმ\. 02:00:00/,
    })
    fireEvent.click(tableGpsButton)
    expect(await screen.findByText('ვაკის ბანერის მონტაჟი')).toBeInTheDocument()
    expect(screen.getByText(/11:00 - 13:00/)).toBeInTheDocument()
    expect(calls.getEmployeeDetail).not.toHaveBeenCalled()

    // Opening the employee sheet shows overlapping manual attendance + GPS zone interval + clear HR decision action
    fireEvent.click(screen.getByRole('button', { name: 'ლუკა მაისურაძე' }))
    expect(await screen.findByText(/10:00 - 19:00/)).toBeInTheDocument()
    expect(screen.getByText('ჯამში არ შედის')).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: /გადამოწმება \/ კორექტირება/ }),
    )
    expect(
      await screen.findByText('ჩაითვალოს GPS საათებად (+30%)'),
    ).toBeInTheDocument()
  })

  it('shows per-day band breakdown popover on weekly cells, full status borders, and fixed-salary worked days in the sheet', async () => {
    calls.search = {
      q: '',
      period: 'all',
      week: 2,
      onlyFlagged: false,
      page: 1,
    }

    calls.getReview.mockResolvedValue({
      ok: true,
      value: {
        month: '2026-11',
        rates: DEFAULT_PAYROLL_RATE_RULES,
        period: 'all',
        week: 2,
        total: 2,
        pageSize: 20,
        canReview: true,
        records: [
          {
            userId: 'u-hourly',
            employeeName: 'Demetrius Boyle',
            salaryKind: 'hourly',
            hasMixedSalaryKinds: false,
            proratedFixedMinor: 0,
            autoRestDayBonusEnabled: false,
            restDayClockInAllowed: true,
            autoBonusMinor: 0,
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
            days: [
              {
                date: '2026-11-05',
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
                autoBonusMinor: 0,
                hourlyEarnedMinor: 16400,
                needsReviewCount: 1,
                itemCount: 1,
                hasMissingAttendance: false,
                hasGps: false,
              },
            ],
            needsReviewCount: 1,
            totalItems: 1,
          },
          {
            userId: 'u-fixed',
            employeeName: 'Lado Gelashvili',
            salaryKind: 'monthly',
            hasMixedSalaryKinds: false,
            proratedFixedMinor: 0,
            autoRestDayBonusEnabled: false,
            restDayClockInAllowed: true,
            autoBonusMinor: 0,
            hourlyCalculatedMinor: 0,
            hourlyPayableSeconds: 0,
            breakdown: {
              standardSeconds: 0,
              standardAmountMinor: null,
              fulfilledShiftDays: 0,
              scheduledShiftDays: 5,
              scheduledShiftSeconds: 40 * 3600,
              eveningSeconds: 0,
              eveningAmountMinor: 0,
              nightSeconds: 20170,
              nightAmountMinor: 0,
              restDaySeconds: 0,
              restDayAmountMinor: 0,
              gpsSeconds: 0,
              gpsAmountMinor: 0,
              totalWorkedSeconds: 20170,
              totalEarnedMinor: null,
              fixedBaseNeedsConfirmation: false,
            },
            days: [
              {
                date: '2026-11-03',
                scheduleKind: 'scheduled',
                employed: true,
                scheduledSeconds: 8 * 3600,
                fulfilledShift: false,
                standardSeconds: 0,
                standardAmountMinor: 0,
                eveningSeconds: 0,
                eveningAmountMinor: 0,
                nightSeconds: 20170,
                nightAmountMinor: 0,
                restDaySeconds: 0,
                restDayAmountMinor: 0,
                gpsSeconds: 0,
                gpsAmountMinor: 0,
                totalWorkedSeconds: 20170,
                earnedMinor: 0,
                autoBonusMinor: 0,
                hourlyEarnedMinor: 0,
                needsReviewCount: 0,
                itemCount: 0,
                hasMissingAttendance: false,
                hasGps: false,
              },
            ],
            needsReviewCount: 0,
            totalItems: 0,
          },
        ],
      },
    })

    calls.getEmployeeDetail.mockImplementation(({ data }: { data: { userId: string } }) => {
      if (data.userId === 'u-fixed') {
        return Promise.resolve({
          ok: true,
          value: {
            userId: 'u-fixed',
            employeeId: 'e-fixed',
            employeeName: 'Lado Gelashvili',
            month: '2026-11',
            rates: DEFAULT_PAYROLL_RATE_RULES,
            timezone: 'Asia/Tbilisi',
            salary: {
              version: 1,
              effectiveFrom: '2026-01-01',
              kind: 'monthly',
              amountBasis: 'net',
              amountMinor: 200000,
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
            autoBonusMinor: 0,
            hourlyCalculatedMinor: 0,
            hourlyPayableSeconds: 0,
            firstHalfHourlyMinor: 0,
            firstHalfHourlySeconds: 0,
            breakdown: {
              standardSeconds: 0,
              standardAmountMinor: 200000,
              fulfilledShiftDays: 0,
              scheduledShiftDays: 21,
              scheduledShiftSeconds: 21 * 8 * 3600,
              eveningSeconds: 0,
              eveningAmountMinor: 0,
              nightSeconds: 20170,
              nightAmountMinor: 0,
              restDaySeconds: 0,
              restDayAmountMinor: 0,
              gpsSeconds: 0,
              gpsAmountMinor: 0,
              totalWorkedSeconds: 20170,
              totalEarnedMinor: 200000,
              fixedBaseNeedsConfirmation: false,
            },
            dailySummaries: [
              {
                date: '2026-11-03',
                scheduleKind: 'scheduled',
                employed: true,
                scheduledSeconds: 8 * 3600,
                fulfilledShift: false,
                standardSeconds: 0,
                standardAmountMinor: 0,
                eveningSeconds: 0,
                eveningAmountMinor: 0,
                nightSeconds: 20170,
                nightAmountMinor: 0,
                restDaySeconds: 0,
                restDayAmountMinor: 0,
                gpsSeconds: 0,
                gpsAmountMinor: 0,
                totalWorkedSeconds: 20170,
                earnedMinor: 0,
                autoBonusMinor: 0,
                hourlyEarnedMinor: 0,
                needsReviewCount: 0,
                itemCount: 0,
                hasMissingAttendance: false,
                hasGps: false,
              },
            ],
            salaryNeedsReviewCount: 0,
            adjustmentsNeedsReviewCount: 0,
            canReview: true,
            canEditSelf: false,
            history: {},
            items: [],
          },
        })
      }

      return Promise.resolve({
        ok: true,
        value: {
          userId: 'u-hourly',
          employeeId: 'e-hourly',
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
          autoBonusMinor: 0,
          hourlyCalculatedMinor: 32400,
          hourlyPayableSeconds: 16 * 3600,
          firstHalfHourlyMinor: 32400,
          firstHalfHourlySeconds: 16 * 3600,
          breakdown: {
            standardSeconds: 14 * 3600,
            standardAmountMinor: 28000,
            fulfilledShiftDays: 2,
            scheduledShiftDays: 21,
            scheduledShiftSeconds: 21 * 8 * 3600,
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
              date: '2026-11-02',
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
              autoBonusMinor: 0,
              hourlyEarnedMinor: 16000,
              needsReviewCount: 0,
              itemCount: 1,
              hasMissingAttendance: false,
              hasGps: false,
            },
            {
              date: '2026-11-05',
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
              autoBonusMinor: 0,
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
              itemKey: 'hourly_earning:2026-11-02',
              itemKind: 'hourly_earning',
              date: '2026-11-02',
              title: 'საათობრივი ანაზღაურება (2026-11-02)',
              note: 'საათობრივი დარიცხვა (2026-11-02)',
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
                    date: '2026-11-02',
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
              itemKey: 'hourly_earning:2026-11-05',
              itemKind: 'hourly_earning',
              date: '2026-11-05',
              title: 'საათობრივი ანაზღაურება (2026-11-05)',
              note: 'საათობრივი დარიცხვა (2026-11-05)',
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
                    date: '2026-11-05',
                    band: 'daytime',
                    multiplierPercent: 100,
                    rateMinor: 2000,
                    seconds: 6 * 3600,
                    amountMinor: 12000,
                    sessionIds: ['s2'],
                  },
                  {
                    date: '2026-11-05',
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
    })

    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <AttendancePayrollReviewPage />
      </QueryClientProvider>,
    )

    // Click Thursday Nov 5 cell in the weekly table to open the per-day breakdown popover
    const dayCellTrigger = await screen.findByRole('button', {
      name: /Demetrius Boyle, ხუთშაბათი, 5/,
    })
    fireEvent.click(dayCellTrigger)
    expect(await screen.findByText('დღის ჯამი')).toBeInTheDocument()
    expect(screen.getByText('10:00-21:00')).toBeInTheDocument()
    expect(screen.getByText('21:00-00:00')).toBeInTheDocument()
    expect(screen.getByText('00:00-10:00')).toBeInTheDocument()
    expect(calls.getEmployeeDetail).not.toHaveBeenCalled()

    // Click "დეტალების გახსნა" in popover -> opens sheet focused on Thursday Nov 5
    fireEvent.click(screen.getByRole('button', { name: 'დეტალების გახსნა' }))
    expect(await screen.findByText('მთელი კვირა')).toBeInTheDocument()
    // Only Thursday Nov 5 is rendered while focused
    const flaggedCard = screen
      .getByRole('heading', { name: /ხუთშაბათი, 5/ })
      .closest('article')!
    expect(flaggedCard).toHaveClass('border-badge-yellow-foreground/55')
    expect(flaggedCard).not.toHaveClass('border-l-[3px]')
    expect(flaggedCard).toHaveTextContent('10:00-21:00')
    expect(flaggedCard).toHaveTextContent('21:00-00:00')
    expect(flaggedCard).toHaveTextContent('დღის ჯამი')
    expect(
      screen.queryByRole('heading', { name: /ორშაბათი, 2/ }),
    ).not.toBeInTheDocument()

    // Return to full week inside sheet -> Monday Nov 2 appears with green full border
    fireEvent.click(screen.getByRole('button', { name: 'მთელი კვირა' }))
    const readyCard = (
      await screen.findByRole('heading', { name: /ორშაბათი, 2/ })
    ).closest('article')!
    expect(readyCard).toHaveClass('border-badge-green-foreground/35')

    // Close sheet and open fixed-salary employee with 0 review items -> worked day card renders cleanly
    fireEvent.click(screen.getByRole('button', { name: 'დახურვა' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lado Gelashvili' }))
    const workedCard = (
      await screen.findByRole('heading', { name: /სამშაბათი, 3/ })
    ).closest('article')!
    expect(workedCard).toHaveTextContent('00:00-10:00')
    expect(workedCard).toHaveTextContent('05:36:10')
    expect(
      screen.queryByText(
        'ამ თვეში დასწრებით გამოთვლილი ან გადასამოწმებელი ჩანაწერები არ არის',
      ),
    ).not.toBeInTheDocument()
  })
})
