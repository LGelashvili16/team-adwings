import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { ClockUnblockForm } from './clock-unblock-form'

const call = vi.hoisted(() => vi.fn())
vi.mock('../attendance.functions', () => ({ unblockAttendanceClock: call }))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
beforeEach(() =>
  call.mockReset().mockResolvedValue({
    ok: true,
    value: { id: 'block', revision: 2, arrivalSessionId: null },
  }),
)

const blockId = '019a4fb0-1234-7000-8000-123456789012'
const sessionId = '019a4fb0-1234-7000-8000-123456789013'
function mount() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ClockUnblockForm
        block={{
          id: blockId,
          blockedAt: '2026-11-05T06:00:00.000Z',
          session: {
            id: sessionId,
            workDate: '2026-11-04',
            timezone: 'Asia/Tbilisi',
            startedAt: '2026-11-04T15:30:00.000Z',
            endedAt: '2026-11-05T06:00:00.000Z',
            revision: 1,
          },
        }}
        onPending={vi.fn()}
        close={vi.fn()}
      />
    </QueryClientProvider>,
  )
}

it('explains that the session counts 0 and unblocks without an arrival by default', async () => {
  const user = userEvent.setup()
  mount()
  expect(screen.getByText(/0 საათად ითვლება/)).toBeVisible()
  expect(screen.queryByLabelText(/^მოსვლის დრო/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'განბლოკვა' }))
  await waitFor(() =>
    expect(call).toHaveBeenCalledWith({
      data: expect.objectContaining({
        blockId,
        end: '2026-11-05T10:00',
        includeArrival: false,
        arrivedAt: '',
      }),
    }),
  )
})

it('records the arrival time once HR switches it on, never before the session end', async () => {
  const user = userEvent.setup()
  mount()
  await user.click(
    screen.getByRole('switch', { name: 'დღევანდელი მოსვლის აღრიცხვა' }),
  )
  // The arrival starts from the automatic 10:00 end and must not be earlier.
  const arrival = screen.getByLabelText(/^მოსვლის დრო/)
  await user.clear(arrival)
  await user.type(arrival, '09:00')
  await user.click(screen.getByRole('button', { name: 'განბლოკვა' }))
  expect(
    await screen.findByText(
      'მოსვლა უნდა იყოს დავიწყებული სესიის დასრულების შემდეგ.',
    ),
  ).toBeVisible()
  expect(call).not.toHaveBeenCalled()
  await user.clear(arrival)
  await user.type(arrival, '10:30')
  await user.click(screen.getByRole('button', { name: 'განბლოკვა' }))
  await waitFor(() =>
    expect(call).toHaveBeenCalledWith({
      data: expect.objectContaining({
        includeArrival: true,
        arrivedAt: '2026-11-05T10:30',
      }),
    }),
  )
})
