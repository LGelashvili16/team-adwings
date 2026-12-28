import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CompanyAttendanceSessionsTable } from './company-attendance-sessions-table'
import type { ReviewSession } from '../attendance.types'

const calls = vi.hoisted(() => ({
  review: vi.fn(),
  correct: vi.fn(),
  history: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('../attendance.functions', () => ({
  decideAttendance: calls.review,
  amendAttendance: calls.correct,
  readAttendanceReviewHistory: calls.history,
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('sonner', () => ({
  toast: { success: calls.success, error: calls.error },
}))
function session(): ReviewSession {
  return {
    id: '019a4fb0-1234-7000-8000-123456789012',
    employeeId: '019a4fb0-1234-7000-8000-123456789013',
    employeeName: 'ანა',
    workDate: '2026-11-04',
    timezone: 'Asia/Tbilisi',
    startedAt: '2026-11-04T06:05:00.000Z',
    endedAt: '2026-11-04T15:30:00.000Z',
    originalStartedAt: '2026-11-04T06:05:00.000Z',
    autoClosedAt: null,
    scheduleClosedAt: null,
    originalEndedAt: '2026-11-04T15:30:00.000Z',
    expectedStartAt: '2026-11-04T06:00:00.000Z',
    expectedEndAt: '2026-11-04T15:00:00.000Z',
    revision: 1,
    reviewState: 'pending',
    approvedOutsideSeconds: 0,
    maxOpenHours: 16,
    lateStartGraceMinutes: 15,
    earlyStartGraceMinutes: 5,
    canReview: true,
    canCorrect: true,
    isFirstOfDay: true,
    isLastOfDay: true,
  }
}
function mount(
  canReview = true,
  canCorrect = canReview,
  overrides: Partial<ReviewSession> = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <CompanyAttendanceSessionsTable
        rows={[
          {
            ...session(),
            ...overrides,
            startedBy: 'ანა',
            endedBy: 'ანა',
            canReview,
            canCorrect,
            date: session().workDate,
            manuallyRecorded: false,
            uncounted: false,
            gpsDeparture: null,
            cutoffKind: 'evening',
            serverNow: '2026-11-04T16:00:00.000Z',
          },
        ]}
      />
    </QueryClientProvider>,
  )
}
beforeEach(() => {
  vi.clearAllMocks()
  calls.history.mockResolvedValue({
    ok: true,
    value: { items: [], hasMore: false },
  })
})
describe('manager attendance workflow', () => {
  it('shows correction controls without approval controls for company correctors', async () => {
    mount(false, true)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'რედაქტირება' }))
    const sheet = screen.getByRole('dialog', { name: 'დასწრების ჩანაწერი' })
    expect(sheet).toHaveAttribute('data-slot', 'sheet-content')
    expect(
      within(sheet).getByRole('button', { name: 'შესწორების შენახვა' }),
    ).toBeVisible()
    expect(
      within(sheet).queryByRole('radiogroup', { name: 'გადაწყვეტილება' }),
    ).not.toBeInTheDocument()
  })
  it('shows only the decision to reviewers who cannot correct times', async () => {
    mount(true, false)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'რედაქტირება' }))
    const sheet = screen.getByRole('dialog', { name: 'დასწრების ჩანაწერი' })
    expect(
      within(sheet).getByRole('radiogroup', { name: 'გადაწყვეტილება' }),
    ).toBeVisible()
    expect(
      within(sheet).queryByRole('button', { name: 'შესწორების შენახვა' }),
    ).not.toBeInTheDocument()
  })
  it('shows deviations without actions when the server does not authorize review', () => {
    mount(false)
    expect(screen.getByText('4 ნოემბერი, 2026, 10:05')).toBeVisible()
    expect(screen.getByText('4 ნოემბერი, 2026, 19:30')).toBeVisible()
    expect(screen.queryByText('განხილვის მოლოდინში')).not.toBeInTheDocument()
    // A 5 minute late arrival is within the 15 minute late-start grace.
    expect(screen.queryByText(/გვიან დაწყება/)).not.toBeInTheDocument()
    expect(screen.getByText('განრიგს გარეთ 00:30')).toBeVisible()
    expect(
      screen.queryByRole('columnheader', { name: 'მოქმედებები' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'რედაქტირება' }),
    ).not.toBeInTheDocument()
  })
  it('saves a decision without a note and keeps overtime approval separate from attendance approval', async () => {
    const user = userEvent.setup()
    calls.review.mockResolvedValue({ ok: true, value: { id: session().id } })
    mount()
    await user.click(await screen.findByRole('button', { name: 'რედაქტირება' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('შენიშვნა')).not.toBeRequired()
    // Overtime is offered with the actual time outside the schedule, unticked by default.
    const overtime = within(dialog).getByRole('checkbox', {
      name: 'ზეგანაკვეთურის დამტკიცება',
    })
    expect(overtime).not.toBeChecked()
    expect(
      within(dialog).getByText('განრიგს გარეთ აღრიცხულია 00:30'),
    ).toBeVisible()
    await user.click(
      within(dialog).getByRole('button', { name: 'გადაწყვეტილების შენახვა' }),
    )
    await waitFor(() =>
      expect(calls.review).toHaveBeenCalledWith({
        data: {
          sessionId: session().id,
          revision: 1,
          decision: 'approve',
          approveOutside: false,
          reason: '',
        },
      }),
    )
    expect(calls.success).toHaveBeenCalledOnce()
  })
  it('rejects notes longer than 500 characters', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(await screen.findByRole('button', { name: 'რედაქტირება' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('შენიშვნა'), {
      target: { value: 'ა'.repeat(501) },
    })
    await user.click(
      within(dialog).getByRole('button', { name: 'გადაწყვეტილების შენახვა' }),
    )
    expect(
      await within(dialog).findByText(
        'შენიშვნა არ უნდა აღემატებოდეს 500 სიმბოლოს.',
      ),
    ).toBeVisible()
    expect(calls.review).not.toHaveBeenCalled()
  })
  it('supports explicit rejection and prevents repeat actions or closing while saving', async () => {
    let complete: ((value: unknown) => void) | undefined
    calls.review.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
    )
    const user = userEvent.setup()
    mount()
    await user.click(await screen.findByRole('button', { name: 'რედაქტირება' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: 'უარყოფა' }))
    await user.type(
      within(dialog).getByLabelText('შენიშვნა'),
      'მითითებული დრო ვერ დადასტურდა',
    )
    const save = within(dialog).getByRole('button', {
      name: 'გადაწყვეტილების შენახვა',
    })
    await user.click(save)
    expect(save).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(dialog).toBeVisible()
    expect(calls.review).toHaveBeenCalledOnce()
    expect(calls.review.mock.calls[0][0].data.decision).toBe('reject')
    await act(async () => {
      complete?.({
        ok: false,
        message: 'ჩანაწერი შეიცვალა. განაახლეთ მონაცემები.',
      })
    })
    await waitFor(() => expect(save).toBeEnabled())
    expect(calls.error).toHaveBeenCalledExactlyOnceWith(
      'ჩანაწერი შეიცვალა. განაახლეთ მონაცემები.',
    )
  })
  it('validates correction dates and submits local times with the record revision and reason', async () => {
    const user = userEvent.setup()
    calls.correct.mockResolvedValue({ ok: true, value: { id: session().id } })
    mount()
    await user.click(await screen.findByRole('button', { name: 'რედაქტირება' }))
    const dialog = screen.getByRole('dialog')
    const end = within(dialog).getByLabelText(/^დასრულება/)
    fireEvent.change(end, { target: { value: '09:00' } })
    await user.type(
      within(dialog).getByLabelText(/^შესწორების მიზეზი/),
      'რეალური გასვლის დრო გადამოწმებულია',
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'შესწორების შენახვა' }),
    )
    expect(
      await within(dialog).findByText('დასრულება უნდა იყოს დაწყების შემდეგ.'),
    ).toBeVisible()
    expect(calls.correct).not.toHaveBeenCalled()
    fireEvent.change(end, { target: { value: '19:00' } })
    await user.click(
      within(dialog).getByRole('button', { name: 'შესწორების შენახვა' }),
    )
    await waitFor(() =>
      expect(calls.correct).toHaveBeenCalledWith({
        data: {
          sessionId: session().id,
          revision: 1,
          start: '2026-11-04T10:05',
          end: '2026-11-04T19:00',
          reason: 'რეალური გასვლის დრო გადამოწმებულია',
        },
      }),
    )
  })
  it('corrects only the clock-in of a running session and treats a cleared end as empty', async () => {
    const user = userEvent.setup()
    calls.correct.mockResolvedValue({ ok: true, value: { id: session().id } })
    mount(false, true, { endedAt: null, originalEndedAt: null })
    await user.click(screen.getByRole('button', { name: 'რედაქტირება' }))
    const sheet = screen.getByRole('dialog', { name: 'დასწრების ჩანაწერი' })
    const end = within(sheet).getByLabelText(/^დასრულება/)
    expect(end).not.toBeRequired()
    expect(end).toHaveAccessibleDescription(/სესია მიმდინარეა/)
    fireEvent.change(within(sheet).getByLabelText(/^დაწყება/), {
      target: { value: '09:55' },
    })
    fireEvent.change(end, { target: { value: '18:00' } })
    fireEvent.change(end, { target: { value: '' } })
    await user.click(
      within(sheet).getByRole('button', { name: 'შესწორების შენახვა' }),
    )
    await waitFor(() =>
      expect(calls.correct).toHaveBeenCalledExactlyOnceWith({
        data: expect.objectContaining({ start: '2026-11-04T09:55', end: '' }),
      }),
    )
    expect(calls.success).toHaveBeenCalledExactlyOnceWith(
      'დაწყების დრო შესწორებულია. სესია გრძელდება.',
    )
  })
  it('selects an overnight checkout with the Georgian shadcn calendar and preserves the work date', async () => {
    const user = userEvent.setup()
    calls.correct.mockResolvedValue({ ok: true, value: { id: session().id } })
    mount(false, true)
    await user.click(screen.getByRole('button', { name: 'რედაქტირება' }))
    const sheet = screen.getByRole('dialog', { name: 'დასწრების ჩანაწერი' })
    expect(sheet).not.toHaveTextContent('შესწორება აუქმებს წინა დამტკიცებას.')
    await user.click(
      within(sheet).getByRole('button', { name: 'დაწყების თარიღი' }),
    )
    expect(
      screen.getByRole('button', { name: 'ხუთშაბათი, 5 ნოემბერი 2026' }),
    ).toBeDisabled()
    await user.keyboard('{Escape}')
    expect(sheet).toBeVisible()
    await user.click(
      within(sheet).getByRole('button', { name: 'დასრულების თარიღი' }),
    )
    const nextDay = screen.getByRole('button', {
      name: 'ხუთშაბათი, 5 ნოემბერი 2026',
    })
    nextDay.focus()
    await user.keyboard('{Enter}')
    fireEvent.change(within(sheet).getByLabelText(/^დასრულება/), {
      target: { value: '09:00' },
    })
    await user.type(
      within(sheet).getByLabelText(/^შესწორების მიზეზი/),
      'ღამის ცვლის დასრულება შესწორდა',
    )
    await user.click(
      within(sheet).getByRole('button', { name: 'შესწორების შენახვა' }),
    )
    await waitFor(() =>
      expect(calls.correct).toHaveBeenCalledWith({
        data: expect.objectContaining({
          start: '2026-11-04T10:05',
          end: '2026-11-05T09:00',
        }),
      }),
    )
  })
  it('keeps the correction sheet open and disables edits while saving', async () => {
    let complete:
      ((value: { ok: true; value: { id: string } }) => void) | undefined
    calls.correct.mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
    )
    const user = userEvent.setup()
    mount(false, true)
    await user.click(screen.getByRole('button', { name: 'რედაქტირება' }))
    const sheet = screen.getByRole('dialog', { name: 'დასწრების ჩანაწერი' })
    await user.type(
      within(sheet).getByLabelText(/^შესწორების მიზეზი/),
      'დასრულება გადამოწმებულია',
    )
    const save = within(sheet).getByRole('button', {
      name: 'შესწორების შენახვა',
    })
    await user.click(save)
    await waitFor(() => expect(save).toHaveAttribute('aria-busy', 'true'))
    expect(
      within(sheet).getByRole('button', { name: 'გაუქმება' }),
    ).toBeDisabled()
    expect(within(sheet).getByLabelText(/^დასრულება/)).toBeDisabled()
    expect(
      within(sheet).queryByRole('button', { name: 'დახურვა' }),
    ).not.toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(sheet).toBeVisible()
    await act(async () => complete?.({ ok: true, value: { id: session().id } }))
    await waitFor(() => expect(sheet).not.toBeInTheDocument())
    expect(calls.correct).toHaveBeenCalledOnce()
  })
})
