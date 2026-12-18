import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { AttendanceAttention } from '#/features/attendance/attendance.types'
import { DashboardAttendanceAttentionWidget } from './dashboard-attendance-attention-widget'

const mocks = vi.hoisted(() => ({ attention: vi.fn() }))

// Builds a readable href from the route, params and search the widget links to.
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    search,
    children,
    ...props
  }: {
    to: string
    params?: Record<string, string>
    search?: Record<string, string>
    children: ReactNode
    [key: string]: unknown
  }) => {
    const path = Object.entries(params ?? {}).reduce(
      (current, [key, value]) => current.replace(`$${key}`, value),
      to,
    )
    const query = new URLSearchParams(search).toString()
    return (
      <a href={query ? `${path}?${query}` : path} {...props}>
        {children}
      </a>
    )
  },
}))

vi.mock('#/features/attendance/attendance.functions', () => ({
  readAttendanceAttentionSummary: mocks.attention,
}))

vi.mock('#/features/attendance/hooks/use-attendance-realtime', () => ({
  useAttendanceRealtime: vi.fn(),
}))

function renderWidget(aside?: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <DashboardAttendanceAttentionWidget actorId="hr-1" aside={aside} />
    </QueryClientProvider>,
  )
}

const waiting: AttendanceAttention = {
  since: '2026-12-01',
  blocked: {
    total: 3,
    employees: [
      {
        userId: 'user-nino',
        name: 'ნინო ბერიძე',
        blockedAt: '2026-12-16T06:00:00.000Z',
        workDate: '2026-12-15',
        timezone: 'Asia/Tbilisi',
        startedAt: '2026-12-15T05:00:00.000Z',
      },
    ],
  },
  review: {
    sessions: 6,
    employeeTotal: 2,
    employees: [
      {
        userId: 'user-giorgi',
        name: 'გიორგი კაპანაძე',
        sessions: 4,
        oldestDate: '2026-12-01',
      },
      {
        userId: 'user-ana',
        name: 'ანა ლომიძე',
        sessions: 2,
        oldestDate: '2026-12-02',
      },
    ],
  },
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('DashboardAttendanceAttentionWidget', () => {
  it('lists blocked employees and records awaiting review with links to the right day', async () => {
    mocks.attention.mockResolvedValue({ ok: true, value: waiting })
    renderWidget()

    const blocked = await screen.findByRole('list', {
      name: 'დაბლოკილი თანამშრომლები',
    })
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(
      within(blocked).getByRole('link', { name: /ნინო ბერიძე/ }),
    ).toHaveAttribute('href', '/manage/attendance/user-nino?date=2026-12-15')
    expect(
      within(blocked).getByText('დაბლოკილია 16 დეკემბერი, 2026, 10:00'),
    ).toBeInTheDocument()
    // Two of the three blocked employees are past the preview and reachable through the filter.
    expect(
      screen.getByRole('link', { name: 'და კიდევ 2 თანამშრომელი' }),
    ).toHaveAttribute('href', '/manage/attendance?attendance=blocked')

    const review = screen.getByRole('list', {
      name: 'თანამშრომლები გადასამოწმებელი ჩანაწერებით',
    })
    expect(screen.getByText('6')).toBeInTheDocument()
    expect(
      screen.getByText('2 თანამშრომელი, მიმდინარე თვე'),
    ).toBeInTheDocument()
    expect(
      within(review).getByRole('link', { name: /გიორგი კაპანაძე/ }),
    ).toHaveAttribute('href', '/manage/attendance/user-giorgi?date=2026-12-01')
    expect(within(review).getByLabelText('4 ჩანაწერი')).toBeInTheDocument()
  })

  it('keeps the aside card, such as GPS battery, in the row while the summary loads', async () => {
    mocks.attention.mockResolvedValue({ ok: true, value: waiting })
    renderWidget(<p>GPS ბატარეის ბარათი</p>)

    expect(screen.getByText('GPS ბატარეის ბარათი')).toBeInTheDocument()
    expect(
      screen.getByRole('status', { name: 'საყურადღებო დასწრებები იტვირთება' }),
    ).toHaveAttribute('aria-busy', 'true')
    expect(
      await screen.findByRole('list', { name: 'დაბლოკილი თანამშრომლები' }),
    ).toBeInTheDocument()
    expect(screen.getByText('GPS ბატარეის ბარათი')).toBeInTheDocument()
  })

  it('shows a quiet clear state for each card when nothing is waiting', async () => {
    mocks.attention.mockResolvedValue({
      ok: true,
      value: {
        since: '2026-12-01',
        blocked: { total: 0, employees: [] },
        review: {
          sessions: 0,
          employeeTotal: 0,
          employees: [],
        },
      } satisfies AttendanceAttention,
    })
    renderWidget()

    expect(
      await screen.findByText('დაბლოკილი თანამშრომელი არ არის.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('გადასამოწმებელი ჩანაწერი არ არის.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('reports a failed load in Georgian and retries', async () => {
    mocks.attention
      .mockResolvedValueOnce({
        ok: false,
        message: 'დასწრების მონაცემები ვერ დამუშავდა. სცადეთ ხელახლა.',
      })
      .mockResolvedValueOnce({ ok: true, value: waiting })
    renderWidget()

    expect(
      await screen.findByText('საყურადღებო დასწრებები ვერ ჩაიტვირთა.'),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /ხელახლა/ }))
    expect(
      await screen.findByRole('list', { name: 'დაბლოკილი თანამშრომლები' }),
    ).toBeInTheDocument()
  })
})
