import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_PAYROLL_RATE_RULES } from '../../rates/payroll-rates.rules'
import { MyLivePayroll } from './my-live-payroll'
import type { MyLivePayroll as MyLivePayrollView } from '../../live-payroll.types'

const getMyLivePayroll = vi.hoisted(() => vi.fn())
vi.mock('../../attendance-payroll.functions', () => ({ getMyLivePayroll }))

const day = {
  date: '2026-11-21',
  salaryKind: 'hourly' as const,
  scheduleKind: 'day_off' as const,
  employed: true,
  scheduledSeconds: 0,
  fulfilledShift: false,
  standardSeconds: 0,
  standardAmountMinor: 0,
  eveningSeconds: 0,
  eveningAmountMinor: 0,
  nightSeconds: 0,
  nightAmountMinor: 0,
  restDaySeconds: 4 * 3600,
  restDayAmountMinor: 10400,
  gpsSeconds: 0,
  gpsAmountMinor: 0,
  pendingGpsSeconds: 0,
  pendingGpsAmountMinor: 0,
  gpsWaitingCount: 0,
  totalWorkedSeconds: 4 * 3600,
  earnedMinor: 10400,
  hourlyEarnedMinor: 10400,
  needsReviewCount: 0,
  itemCount: 1,
  hasMissingAttendance: false,
  hasGps: false,
}

const view: MyLivePayrollView = {
  month: '2026-11',
  period: 'all',
  today: '2026-11-26',
  inProgress: true,
  final: false,
  salaryKind: 'hourly',
  hasMixedSalaryKinds: false,
  employment: 'confirmed',
  autoRestDayBonusEnabled: false,
  salaryMinor: 54400,
  extraWorkedSeconds: null,
  travelSeconds: 0,
  adjustments: {
    bonusMinor: 5000,
    premiumMinor: 0,
    fineMinor: 1500,
    undatedCount: 0,
  },
  totalMinor: 57900,
  hourlyPayableSeconds: 26 * 3600,
  workedSeconds: 26 * 3600,
  breakdown: {
    standardSeconds: 22 * 3600,
    standardAmountMinor: 44000,
    fulfilledShiftDays: 2,
    scheduledShiftDays: 18,
    scheduledShiftSeconds: 18 * 9 * 3600,
    eveningSeconds: 0,
    eveningAmountMinor: 0,
    nightSeconds: 0,
    nightAmountMinor: 0,
    restDaySeconds: 4 * 3600,
    restDayAmountMinor: 10400,
    gpsSeconds: 0,
    gpsAmountMinor: 0,
    pendingGpsSeconds: 0,
    pendingGpsAmountMinor: 0,
    gpsWaitingCount: 0,
    totalWorkedSeconds: 26 * 3600,
    totalEarnedMinor: 54400,
    fixedBaseNeedsConfirmation: false,
  },
  needsReviewCount: 1,
  unpaidLeaveDays: 0,
  days: [day],
  rates: DEFAULT_PAYROLL_RATE_RULES,
}

function renderSection(onChange = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <MyLivePayroll
        actorId="worker"
        month={undefined}
        period="all"
        onChange={onChange}
      />
    </QueryClientProvider>,
  )
  return onChange
}

beforeEach(() => {
  getMyLivePayroll.mockReset()
})

it('shows a preliminary total, its parts and the worked days', async () => {
  getMyLivePayroll.mockResolvedValue({ ok: true, value: view })
  renderSection()

  expect(await screen.findByText('წინასწარი')).toBeInTheDocument()
  expect(screen.getByText('გადამოწმებაშია (1)')).toBeInTheDocument()
  expect(screen.getByText(/არა გაცემული/)).toBeInTheDocument()
  expect(screen.getByText('579,00 ₾')).toBeInTheDocument()
  expect(screen.getByText('544,00 ₾')).toBeInTheDocument()
  expect(screen.getByText('ანაზღაურებადი დრო: 26:00:00')).toBeInTheDocument()
  expect(getMyLivePayroll).toHaveBeenCalledWith({
    data: { month: undefined, period: 'all' },
  })

  // The amount cards already total the lines, so the per-line list is not repeated.
  expect(
    screen.queryByRole('region', { name: 'ბონუსები, პრემიები და ჯარიმები' }),
  ).not.toBeInTheDocument()

  const days = screen.getByRole('button', { name: /სამუშაო დღეები/ })
  expect(days).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(days)
  expect(days).toHaveAttribute('aria-expanded', 'true')
  // The day card shows where the rest-day hours were earned.
  expect(
    await screen.findByText('დასვენების დღე', {
      selector: '[data-slot=badge]',
    }),
  ).toBeInTheDocument()
})

it('shows day-part bands only for hourly pay', async () => {
  getMyLivePayroll.mockResolvedValue({ ok: true, value: view })
  renderSection()
  expect(
    await screen.findByRole('heading', {
      name: 'სამუშაო დრო დღის მონაკვეთების მიხედვით',
    }),
  ).toBeInTheDocument()
  cleanup()

  // A fixed salary has no evening or night premium, so the grid would show unpaid-looking 0 GEL.
  getMyLivePayroll.mockResolvedValue({
    ok: true,
    value: { ...view, salaryKind: 'monthly' },
  })
  renderSection()
  expect(await screen.findByText('წინასწარი')).toBeInTheDocument()
  expect(
    screen.queryByRole('heading', {
      name: 'სამუშაო დრო დღის მონაკვეთების მიხედვით',
    }),
  ).not.toBeInTheDocument()
})

it('shows a fixed salary with extra hours but no automatic amounts or rates', async () => {
  const fixedDay = {
    ...day,
    salaryKind: 'monthly' as const,
    restDayAmountMinor: 0,
    earnedMinor: 0,
    hourlyEarnedMinor: 0,
    extraWorkedSeconds: 4 * 3600,
  }
  getMyLivePayroll.mockResolvedValue({
    ok: true,
    value: {
      ...view,
      salaryKind: 'monthly',
      salaryMinor: 200000,
      totalMinor: 203500,
      extraWorkedSeconds: 5.5 * 3600,
      days: [fixedDay],
    },
  })
  renderSection()
  expect(await screen.findByText('განრიგზე მეტი: 05:30:00')).toBeInTheDocument()
  // The bonus tile holds only the manual bonus; no automatic line is listed under it.
  expect(screen.getByText('50,00 ₾')).toBeInTheDocument()
  expect(screen.queryByText(/ზეგანაკვეთური/)).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: /სამუშაო დღეები/ }))
  expect(await screen.findByText('განრიგზე მეტი: 04:00:00')).toBeInTheDocument()
  expect(screen.queryByText(/\+30%/)).not.toBeInTheDocument()
  expect(screen.getByText('ფიქს. ტარიფი')).toBeInTheDocument()
})

it('explains a reduced fixed salary after approved unpaid leave', async () => {
  getMyLivePayroll.mockResolvedValue({
    ok: true,
    value: { ...view, salaryKind: 'monthly', unpaidLeaveDays: 2 },
  })
  renderSection()
  expect(
    await screen.findByText(/უხელფასო Day off ან შვებულება: 2 სამუშაო დღე/),
  ).toBeInTheDocument()
})

it('tells the employee why a day is being checked and to ask HR', async () => {
  getMyLivePayroll.mockResolvedValue({
    ok: true,
    value: {
      ...view,
      days: [
        {
          ...day,
          needsReviewCount: 1,
          reviewFlags: ['incomplete_attendance'],
        },
      ],
    },
  })
  renderSection()
  fireEvent.click(await screen.findByRole('button', { name: /სამუშაო დღეები/ }))
  expect(await screen.findByText('გადამოწმებაშია')).toBeInTheDocument()
  expect(
    screen.getByText(/გასვლა არ დაფიქსირდა და სესია სისტემამ ავტომატურად/),
  ).toBeInTheDocument()
  expect(screen.getByText(/მიმართეთ HR-ს/)).toBeInTheDocument()
})

it('keeps the month in the URL when the half changes', async () => {
  getMyLivePayroll.mockResolvedValue({ ok: true, value: view })
  const onChange = renderSection()
  await screen.findByText('წინასწარი')

  fireEvent.click(screen.getByRole('tab', { name: /პირველი ნახევარი/ }))
  expect(onChange).toHaveBeenCalledWith({
    liveMonth: undefined,
    livePeriod: 'first',
  })
})

it('shows the server message when the month cannot be read', async () => {
  getMyLivePayroll.mockResolvedValue({
    ok: false,
    message: 'თანამშრომლის ჩანაწერი ვერ მოიძებნა.',
  })
  renderSection()
  expect(
    await screen.findByText('თანამშრომლის ჩანაწერი ვერ მოიძებნა.'),
  ).toBeInTheDocument()
})
