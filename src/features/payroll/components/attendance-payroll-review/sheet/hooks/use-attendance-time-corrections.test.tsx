import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { useAttendanceTimeCorrections } from './use-attendance-time-corrections'

const calls = vi.hoisted(() => ({ detail: vi.fn(), history: vi.fn() }))
vi.mock('#/features/attendance/attendance.functions', () => ({
  readCompanyUserAttendance: calls.detail,
  readAttendanceReviewHistory: calls.history,
  amendAttendance: vi.fn(),
  decideAttendance: vi.fn(),
}))
vi.mock('#/features/payroll/attendance-payroll.functions', () => ({}))
vi.mock('#/features/payroll/monthly.functions', () => ({}))

const session = {
  id: 'overnight',
  date: '2026-12-01',
  workDate: '2026-12-01',
  timezone: 'Asia/Tbilisi',
  employeeId: 'employee',
  employeeName: 'ავთანდილ',
  startedAt: '2026-12-01T07:16:00Z',
  endedAt: '2026-12-01T21:16:00Z',
  expectedStartAt: '2026-12-01T06:00:00Z',
  expectedEndAt: '2026-12-01T15:00:00Z',
  maxOpenHours: 14,
  lateStartGraceMinutes: 15,
  earlyStartGraceMinutes: 5,
  revision: 1,
  reviewState: 'pending',
  approvedOutsideSeconds: 0,
  originalStartedAt: null,
  originalEndedAt: null,
  autoClosedAt: '2026-12-01T21:16:00Z',
  scheduleClosedAt: null,
  canReview: false,
  canCorrect: true,
}

function Harness({
  date,
  enabled = true,
}: {
  date: string
  enabled?: boolean
}) {
  const corrections = useAttendanceTimeCorrections({
    target: { actorId: 'hr', month: '2026-12', userId: 'worker' },
    enabled,
    splitSessionsByDate: new Map([
      [
        '2026-12-02',
        [
          {
            id: 'overnight',
            startedAt: session.startedAt,
            endedAt: session.endedAt,
            parts: [
              { date: '2026-12-01', seconds: 45_840 },
              { date: '2026-12-02', seconds: 4_560 },
            ],
          },
        ],
      ],
    ]),
  })
  return (
    <>
      <div data-testid="actions">{corrections.renderDayActions(date)}</div>
      {corrections.recordSheet}
    </>
  )
}

function mount(date: string, enabled = true) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Harness date={date} enabled={enabled} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  calls.history.mockResolvedValue({
    ok: true,
    value: { items: [], hasMore: false },
  })
  calls.detail.mockResolvedValue({
    ok: true,
    value: {
      subject: { userId: 'worker', name: 'ავთანდილ' },
      sessions: [
        session,
        // The server did not grant correction for this one, so payroll never offers it.
        { ...session, id: 'locked', workDate: '2026-12-03', canCorrect: false },
      ],
    },
  })
})

it('loads the attendance month and opens the record sheet from the overnight part of a session', async () => {
  const user = userEvent.setup()
  mount('2026-12-02')
  await user.click(
    await screen.findByRole('button', { name: '2 დეკემბერი: მოქმედებები' }),
  )
  expect(calls.detail).toHaveBeenCalledWith({
    data: { userId: 'worker', date: '2026-12-01', period: 'month' },
  })
  await user.click(
    await screen.findByRole('menuitem', { name: 'დროის შესწორება' }),
  )
  const sheet = await screen.findByRole('dialog', {
    name: 'დასწრების ჩანაწერი',
  })
  expect(within(sheet).getByLabelText(/^დაწყება/)).toHaveValue('11:16')
})

it('offers nothing for sessions the server does not let the actor correct', async () => {
  mount('2026-12-03')
  await screen.findByTestId('actions')
  await vi.waitFor(() => expect(calls.detail).toHaveBeenCalled())
  expect(
    screen.queryByRole('button', { name: '3 დეკემბერი: მოქმედებები' }),
  ).not.toBeInTheDocument()
})

it('does not load attendance without a correction or review permission', () => {
  mount('2026-12-01', false)
  expect(calls.detail).not.toHaveBeenCalled()
})
