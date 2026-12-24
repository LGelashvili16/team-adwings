import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { AdminAccountDialog } from './admin-account-dialog'
import type { AdminAccount } from '../admin-access.types'

const api = vi.hoisted(() => ({
  action: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('../admin-access.functions', () => ({
  performAdminAccountAction: api.action,
}))
vi.mock('sonner', () => ({ toast: { success: api.success, error: api.error } }))
const account: AdminAccount = {
  userId: 'target',
  name: 'ანა მაისურაძე',
  username: 'ana',
  roles: 'employee',
  permissionOverrides: { allow: [], deny: [] },
  state: 'active',
  employmentStatus: 'active',
}
function open() {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AdminAccountDialog
        open
        account={account}
        action="suspend"
        onClose={onClose}
      />
    </QueryClientProvider>,
  )
  return onClose
}
beforeEach(() => {
  vi.clearAllMocks()
  api.action.mockResolvedValue({ ok: true })
})
it('suspends without a reason after naming the account and the consequence', async () => {
  const user = userEvent.setup()
  const onClose = open()
  expect(screen.getByText('ანა მაისურაძე')).toBeVisible()
  expect(screen.getByRole('dialog')).toHaveAccessibleDescription(
    /ყველა სესია გაუქმდება/,
  )
  expect(screen.getByRole('textbox', { name: 'მიზეზი' })).not.toBeRequired()
  await user.click(screen.getByRole('button', { name: 'შეჩერება' }))
  await waitFor(() =>
    expect(api.action).toHaveBeenCalledWith({
      data: { userId: 'target', action: 'suspend', reason: '' },
    }),
  )
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  expect(api.success).toHaveBeenCalledTimes(1)
})
it('keeps the typed reason and the dialog after a failure', async () => {
  const user = userEvent.setup()
  const onClose = open()
  api.action.mockResolvedValue({
    ok: false,
    message: 'ანგარიში უკვე შეჩერებულია.',
  })
  await user.type(screen.getByRole('textbox', { name: 'მიზეზი' }), 'შემოწმება.')
  await user.click(screen.getByRole('button', { name: 'შეჩერება' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'ანგარიში უკვე შეჩერებულია.',
  )
  expect(screen.getByRole('textbox', { name: 'მიზეზი' })).toHaveValue(
    'შემოწმება.',
  )
  expect(api.error).toHaveBeenCalledTimes(1)
  expect(onClose).not.toHaveBeenCalled()
})
