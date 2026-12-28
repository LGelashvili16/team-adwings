import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import { LeaveTable } from './leave-table'
import type { LeaveItem } from '../leave.types'

const mocks = vi.hoisted(() => ({
  correct: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('../leave.functions', () => ({ correctLeaveDates: mocks.correct }))
vi.mock('../day-off-allowance.functions', () => ({}))
vi.mock('sonner', () => ({
  toast: { success: mocks.success, error: mocks.error },
}))
afterEach(() => vi.resetAllMocks())
const item: LeaveItem = {
  leaveTime: null,
  id: '019a5e78-e000-7000-8000-000000000001',
  requesterId: 'worker',
  image: null,
  name: 'ანა',
  kind: 'vacation',
  startDate: '2026-12-21',
  endDate: '2026-12-28',
  note: '',
  status: 'approved',
  canCancel: false,
  canCorrect: true,
  revision: 1,
  reviewReason: '',
  reviewerName: 'HR',
  unread: false,
  createdAt: '2026-12-01T12:00:00Z',
}
function view(value: LeaveItem) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LeaveTable items={[value]} actorId="hr" review onReview={vi.fn()} />
    </QueryClientProvider>,
  )
}
async function chooseLastDay(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'შესწორება' }))
  expect(
    await screen.findByText(/28 დეკემბერი შვებულების ბოლო დღეა/),
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'დასრულება' }))
  await user.click(
    await screen.findByRole('button', {
      name: format(new Date('2026-12-27T12:00:00'), 'EEEE, d MMMM yyyy', {
        locale: ka,
      }),
    }),
  )
  expect(screen.getByText(/28 დეკემბერი უკვე აღარ შედის/)).toBeVisible()
}

it('saves a corrected last day of an approved vacation and closes', async () => {
  const user = userEvent.setup()
  mocks.correct.mockResolvedValue({ ok: true, value: { id: item.id } })
  view(item)
  await chooseLastDay(user)
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  )
  expect(mocks.correct).toHaveBeenCalledExactlyOnceWith({
    data: {
      id: item.id,
      revision: 1,
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      reason: '',
    },
  })
  expect(mocks.success).toHaveBeenCalledExactlyOnceWith(
    'თარიღები შესწორებულია.',
  )
})
it('keeps the dialog and chosen dates when the server refuses', async () => {
  const user = userEvent.setup()
  mocks.correct.mockResolvedValue({ ok: false, message: 'მოთხოვნა შეიცვალა.' })
  view(item)
  await chooseLastDay(user)
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  expect(await screen.findByText('მოთხოვნა შეიცვალა.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'დასრულება' })).toHaveTextContent(
    '27 დეკემბერი 2026',
  )
  expect(mocks.success).not.toHaveBeenCalled()
})
it('offers no correction where the server does not allow one', () => {
  view({ ...item, canCorrect: false })
  expect(
    screen.queryByRole('button', { name: 'შესწორება' }),
  ).not.toBeInTheDocument()
})
