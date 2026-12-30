import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { LeaveTable } from './leave-table'
import type { LeaveItem } from '../leave.types'

const mocks = vi.hoisted(() => ({
  revoke: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }))
vi.mock('../leave.functions', () => ({ revokeApprovedLeave: mocks.revoke }))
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
  kind: 'unpaid_day_off',
  startDate: '2026-12-08',
  endDate: '2026-12-08',
  note: '',
  status: 'approved',
  canCancel: true,
  canCorrect: true,
  revision: 1,
  reviewReason: '',
  reviewerName: 'HR',
  unread: false,
  createdAt: '2026-12-01T12:00:00Z',
}
function view(value: LeaveItem, review = true) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LeaveTable
        items={[value]}
        actorId="hr"
        review={review}
        onReview={vi.fn()}
      />
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

it('explains the salary effect and cancels an approved day once with its description', async () => {
  mocks.revoke.mockResolvedValue({ ok: true, value: { id: item.id } })
  const user = view(item)
  await user.click(screen.getByRole('button', { name: 'გაუქმება' }))
  expect(
    await screen.findByRole('dialog', {
      name: 'დამტკიცებული მოთხოვნის გაუქმება',
    }),
  ).toBeVisible()
  expect(screen.getByText(/ხელფასს აღარ დააკლდება/)).toBeVisible()
  await user.type(screen.getByLabelText('აღწერა'), 'იმუშავა')
  expect(mocks.revoke).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'მოთხოვნის გაუქმება' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  )
  expect(mocks.revoke).toHaveBeenCalledExactlyOnceWith({
    data: { id: item.id, revision: 1, reason: 'იმუშავა' },
  })
  expect(mocks.success).toHaveBeenCalledOnce()
})

it('keeps the dialog open with the reason when the request changed meanwhile', async () => {
  mocks.revoke.mockResolvedValue({ ok: false, message: 'მოთხოვნა შეიცვალა.' })
  const user = view(item)
  await user.click(screen.getByRole('button', { name: 'გაუქმება' }))
  await user.click(
    await screen.findByRole('button', { name: 'მოთხოვნის გაუქმება' }),
  )
  expect(await screen.findByText('მოთხოვნა შეიცვალა.')).toBeVisible()
  expect(mocks.success).not.toHaveBeenCalled()
})

it('offers no cancellation without the right, and says when an approved day was cancelled', () => {
  view({ ...item, canCancel: false })
  expect(
    screen.queryByRole('button', { name: 'გაუქმება' }),
  ).not.toBeInTheDocument()
  view(
    { ...item, status: 'cancelled', canCancel: false, reviewReason: 'იმუშავა' },
    false,
  )
  expect(screen.getByText('დამტკიცების შემდეგ გაუქმდა: იმუშავა')).toBeVisible()
})
