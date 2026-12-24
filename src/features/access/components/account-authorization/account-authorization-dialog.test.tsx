import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountAuthorizationDialog } from './account-authorization-dialog'
import type { AdminAccount } from '../../admin-access.types'

const api = vi.hoisted(() => ({
  save: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('../../admin-access.functions', () => ({
  saveAccountAuthorization: api.save,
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
function open(subject = account) {
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AccountAuthorizationDialog
        open
        account={subject}
        owner={false}
        onClose={onClose}
      />
    </QueryClientProvider>,
  )
  return onClose
}
const jobs = () =>
  screen.getByRole('button', { name: /^სამუშაოები, გუნდები და GPS/ })
const jobsManage = () =>
  screen.getByRole('combobox', { name: 'სამუშაოების მართვა' })

beforeEach(() => {
  vi.clearAllMocks()
  api.save.mockResolvedValue({ ok: true })
})

describe('account roles and permissions', () => {
  it('opens areas with individual choices and says what each one does', () => {
    open({
      ...account,
      permissionOverrides: { allow: ['jobs.manage', 'gps.read'], deny: [] },
    })
    expect(jobs()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: /^ხელფასები/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(jobsManage()).toHaveTextContent('ყოველთვის ჩართული')
    expect(jobsManage()).toHaveAccessibleDescription(
      /^აქვს\.\s*ცალკე ჩართულია$/,
    )
    // A stored grant that only a role can supply must not look active.
    expect(
      screen.getByRole('combobox', {
        name: 'GPS მოწყობილობებისა და მდებარეობების ნახვა',
      }),
    ).toHaveAccessibleDescription(
      /^არ აქვს\.\s*არ მოქმედებს: ამ უფლებას მხოლოდ როლი იძლევა$/,
    )
  })
  it('explains every choice and blocks a grant that only a role can supply', async () => {
    const user = userEvent.setup()
    open()
    await user.click(jobs())
    await user.click(
      screen.getByRole('combobox', { name: 'GPS მოწყობილობების მართვა' }),
    )
    expect(
      await screen.findByRole('option', { name: /ყოველთვის ჩართული/ }),
    ).toHaveAttribute('aria-disabled', 'true')
    expect(
      screen.getByText('მიუწვდომელია: ამ უფლებას მხოლოდ როლი იძლევა.'),
    ).toBeVisible()
    expect(
      screen.getByRole('option', { name: /როლის მიხედვით/ }),
    ).toHaveTextContent('გამორთულია, სანამ როლი ამ უფლებას არ იძლევა.')
  })
  it('saves roles and an individual choice without a reason, with a concurrency snapshot', async () => {
    const user = userEvent.setup()
    const onClose = open()
    const save = screen.getByRole('button', { name: 'შენახვა' })
    expect(save).toBeDisabled()
    expect(
      screen.getByRole('checkbox', { name: 'კომპანიის მფლობელი' }),
    ).toHaveAttribute('aria-disabled', 'true')
    await user.click(screen.getByRole('checkbox', { name: 'HR' }))
    expect(screen.getByRole('status')).toHaveTextContent('ემატება 28 უფლება')
    await user.click(jobs())
    await user.click(jobsManage())
    await user.click(
      await screen.findByRole('option', { name: /ყოველთვის გამორთული/ }),
    )
    expect(jobsManage()).toHaveAccessibleDescription(
      /^არ აქვს\.\s*ცალკე გამორთულია$/,
    )
    await user.click(save)
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledWith({
        data: {
          userId: 'target',
          roles: ['employee', 'hr_manager'],
          permissionOverrides: { allow: [], deny: ['jobs.manage'] },
          expectedRoles: 'employee',
          expectedOverrides: { allow: [], deny: [] },
          reason: '',
        },
      }),
    )
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(api.success).toHaveBeenCalledTimes(1)
  })
  it('returns every permission to the role in one step', async () => {
    const user = userEvent.setup()
    open({
      ...account,
      permissionOverrides: { allow: ['jobs.manage'], deny: ['jobs.claim'] },
    })
    await user.click(
      screen.getByRole('button', { name: 'ყველა როლის მიხედვით' }),
    )
    expect(jobsManage()).toHaveTextContent('როლის მიხედვით')
    expect(screen.getByRole('status')).toHaveTextContent('აკლდება 1 უფლება')
  })
  it('requires at least one role', async () => {
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('checkbox', { name: 'თანამშრომელი' }))
    await user.click(screen.getByRole('button', { name: 'შენახვა' }))
    expect(await screen.findByText('აირჩიეთ მინიმუმ ერთი როლი.')).toBeVisible()
    expect(api.save).not.toHaveBeenCalled()
  })
})
