import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NotificationSettingsPage } from './notification-settings-page'
import {
  getNotificationSettings,
  updateNotificationSettings,
} from '../notification-settings.functions'
import {
  cleanUpOldNotifications,
  getNotificationCleanupPreview,
} from '../notification-cleanup.functions'
import { toast } from 'sonner'
import { defaultJobNotificationRoles } from '../notification-settings.schemas'
import { ModalProvider } from '#/providers/modal-provider'

vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({ useRouteContext: () => ({ actor: { id: 'admin' } }) }),
}))
vi.mock('../notification-settings.functions', () => ({
  getNotificationSettings: vi.fn(),
  updateNotificationSettings: vi.fn(),
}))
vi.mock('../notification-cleanup.functions', () => ({
  getNotificationCleanupPreview: vi.fn(),
  cleanUpOldNotifications: vi.fn(),
}))
// The cleanup hook refreshes the admin's own inbox through these query keys.
vi.mock('../notifications.functions', () => ({ getOwnNotifications: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
beforeEach(() => {
  vi.mocked(getNotificationCleanupPreview).mockResolvedValue({
    cutoffAt: '2026-11-11T08:00:00.000000Z',
    totalCount: 340,
    deletableCount: 0,
  })
})
afterEach(() => vi.clearAllMocks())

function mount() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ModalProvider>
        <NotificationSettingsPage />
      </ModalProvider>
    </QueryClientProvider>,
  )
}

it('loads the selected roles and saves only after explicit confirmation', async () => {
  vi.mocked(getNotificationSettings).mockResolvedValue({
    jobNotificationRoles: defaultJobNotificationRoles,
  })
  vi.mocked(updateNotificationSettings).mockResolvedValue({
    jobNotificationRoles: defaultJobNotificationRoles.filter(
      (role) => role !== 'supervisor',
    ),
  })
  mount()
  const control = await screen.findByRole('checkbox', {
    name: 'წარმოების უფროსი',
  })
  expect(control).toBeChecked()
  expect(screen.getAllByRole('checkbox')).toHaveLength(8)
  expect(
    screen.getByRole('checkbox', { name: 'თანამშრომელი' }),
  ).not.toBeChecked()
  expect(screen.getByRole('button', { name: 'შენახვა' })).toBeDisabled()
  const user = userEvent.setup()
  await user.click(control)
  expect(updateNotificationSettings).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  await waitFor(() => expect(toast.success).toHaveBeenCalledOnce())
  expect(updateNotificationSettings).toHaveBeenCalledWith({
    data: {
      jobNotificationRoles: defaultJobNotificationRoles.filter(
        (role) => role !== 'supervisor',
      ),
    },
  })
  expect(screen.getByRole('button', { name: 'შენახვა' })).toBeDisabled()
})

it('lets administrators select a read-only role without enabling job permissions', async () => {
  vi.mocked(getNotificationSettings).mockResolvedValue({
    jobNotificationRoles: [],
  })
  vi.mocked(updateNotificationSettings).mockResolvedValue({
    jobNotificationRoles: ['hr_manager'],
  })
  mount()
  const user = userEvent.setup()
  await user.click(await screen.findByRole('checkbox', { name: 'HR' }))
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  await waitFor(() =>
    expect(updateNotificationSettings).toHaveBeenCalledWith({
      data: { jobNotificationRoles: ['hr_manager'] },
    }),
  )
})

it('keeps the draft and reports a safe error when saving fails', async () => {
  vi.mocked(getNotificationSettings).mockResolvedValue({
    jobNotificationRoles: defaultJobNotificationRoles,
  })
  vi.mocked(updateNotificationSettings).mockRejectedValue(
    new Error('private SQL'),
  )
  mount()
  const user = userEvent.setup()
  await user.click(
    await screen.findByRole('checkbox', { name: 'წარმოების უფროსი' }),
  )
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      'პარამეტრები ვერ შეინახა. სცადეთ ხელახლა.',
    ),
  )
  expect(
    screen.getByRole('checkbox', { name: 'წარმოების უფროსი' }),
  ).not.toBeChecked()
  expect(screen.queryByText('private SQL')).not.toBeInTheDocument()
})

it('previews old notifications and deletes them for everyone only after confirmation', async () => {
  vi.mocked(getNotificationSettings).mockResolvedValue({
    jobNotificationRoles: defaultJobNotificationRoles,
  })
  vi.mocked(getNotificationCleanupPreview).mockResolvedValue({
    cutoffAt: '2026-11-11T08:00:00.000000Z',
    totalCount: 340,
    deletableCount: 120,
  })
  vi.mocked(cleanUpOldNotifications).mockResolvedValue({
    ok: true,
    value: { cutoffAt: '2026-11-11T08:00:00.000000Z', deletedCount: 120 },
  })
  mount()
  expect(
    await screen.findByText(
      'წაიშლება 120 შეტყობინება 340-დან, შექმნილი 11 ნოემბერი, 2026, 12:00-მდე.',
    ),
  ).toBeInTheDocument()
  expect(getNotificationCleanupPreview).toHaveBeenCalledWith({
    data: { retentionPeriod: '1m' },
  })
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'გასუფთავება' }))
  const dialog = await screen.findByRole('dialog', {
    name: 'ძველი შეტყობინებების წაშლა',
  })
  expect(cleanUpOldNotifications).not.toHaveBeenCalled()
  await user.click(
    within(dialog).getByRole('button', { name: 'სამუდამოდ წაშლა' }),
  )
  await waitFor(() =>
    expect(toast.success).toHaveBeenCalledWith(
      'წაიშალა 120 ძველი შეტყობინება.',
    ),
  )
  expect(cleanUpOldNotifications).toHaveBeenCalledWith({
    data: { retentionPeriod: '1m' },
  })
})

it('disables cleanup when nothing is older than the selected period', async () => {
  vi.mocked(getNotificationSettings).mockResolvedValue({
    jobNotificationRoles: defaultJobNotificationRoles,
  })
  mount()
  expect(
    await screen.findByText(
      '11 ნოემბერი, 2026, 12:00-მდე შექმნილი შეტყობინებები არ არის.',
    ),
  ).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'გასუფთავება' })).toBeDisabled()
})
