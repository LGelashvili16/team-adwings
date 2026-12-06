import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  DayOffSettingsCard,
  EmployeeDayOffBalanceCard,
  OwnDayOffBalance,
} from './day-off-allowance-card'

const { settings, balance, saveSettings, saveBalance, success, error } =
  vi.hoisted(() => ({
    settings: vi.fn(),
    balance: vi.fn(),
    saveSettings: vi.fn(),
    saveBalance: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  }))
vi.mock('../day-off-allowance.functions', () => ({
  getDayOffSettings: settings,
  getEmployeeDayOffBalance: balance,
  getOwnDayOffBalance: balance,
  updateDayOffSettings: saveSettings,
  updateEmployeeDayOffBalance: saveBalance,
}))
vi.mock('sonner', () => ({ toast: { success, error } }))
beforeEach(() => {
  vi.clearAllMocks()
  settings.mockResolvedValue({
    ok: true,
    value: { defaultDays: 3, resetYearly: true, revision: 0 },
  })
  balance.mockResolvedValue({
    ok: true,
    value: {
      annualDays: 3,
      vacationAnnualDays: 24,
      vacationRemainingDays: 23,
      includedDayOffDays: 3,
      remainingDays: 2,
      revision: 0,
      year: 2026,
      resetYearly: true,
    },
  })
  saveSettings.mockResolvedValue({ ok: true, value: {} })
  saveBalance.mockResolvedValue({ ok: true, value: {} })
})
it('shows the combined balance chips with the included day offs', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OwnDayOffBalance actorId="employee" />
    </QueryClientProvider>,
  )
  expect(await screen.findByText('(3 Day off)')).toBeVisible()
  expect(screen.getByText('მოიცავს 3 Day off-ს')).toHaveClass('sr-only')
  expect(screen.getByText('2')).toBeVisible()
  expect(screen.getByText('23')).toBeVisible()
})
it('rejects a day-off limit above the vacation limit that includes it', async () => {
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EmployeeDayOffBalanceCard actorId="hr" userId="employee" canEdit />
    </QueryClientProvider>,
  )
  expect(
    await screen.findByText('წლიური ლიმიტი: 24, მოიცავს 3 Day off-ს'),
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'რედაქტირება' }))
  const annual = screen.getByRole('spinbutton', { name: 'წლიური ლიმიტი' })
  await user.clear(annual)
  await user.type(annual, '25')
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  expect(
    await screen.findByText(
      'Day off-ის ლიმიტი შვებულების ლიმიტს ვერ აღემატება.',
    ),
  ).toBeVisible()
  expect(saveBalance).not.toHaveBeenCalled()
})
it('validates policy changes, submits the reset toggle and confirms success', async () => {
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DayOffSettingsCard canEdit />
    </QueryClientProvider>,
  )
  const reset = await screen.findByRole('switch', {
    name: 'ბალანსის წლიური განახლება 1 იანვარს',
  })
  expect(reset).toBeChecked()
  expect(screen.queryByLabelText('ცვლილების მიზეზი')).not.toBeInTheDocument()
  await user.click(reset)
  await user.click(screen.getByRole('button', { name: 'წესის შენახვა' }))
  await waitFor(() =>
    expect(saveSettings).toHaveBeenCalledWith({
      data: expect.objectContaining({
        defaultDays: 3,
        resetYearly: false,
        revision: 0,
      }),
    }),
  )
  expect(saveSettings.mock.calls[0][0].data).not.toHaveProperty('reason')
  await waitFor(() => expect(success).toHaveBeenCalledOnce())
})
it('edits employee limits without requiring a reason and surfaces stale errors without closing', async () => {
  const user = userEvent.setup()
  saveBalance.mockResolvedValue({
    ok: false,
    message: 'ბალანსი შეიცვალა. განაახლეთ მონაცემები.',
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EmployeeDayOffBalanceCard actorId="hr" userId="employee" canEdit />
    </QueryClientProvider>,
  )
  await user.click(await screen.findByRole('button', { name: 'რედაქტირება' }))
  expect(
    screen.getByRole('heading', { name: 'ლიმიტების რედაქტირება' }),
  ).toBeVisible()
  const annual = screen.getByRole('spinbutton', { name: 'წლიური ლიმიტი' })
  const remaining = screen.getByRole('spinbutton', { name: 'დარჩენილი დღეები' })
  const vacationAnnual = screen.getByRole('spinbutton', {
    name: 'წლიური ლიმიტი (შვებულება)',
  })
  const vacationRemaining = screen.getByRole('spinbutton', {
    name: 'დარჩენილი დღეები (შვებულება)',
  })
  const reason = screen.getByRole('textbox', { name: 'ცვლილების მიზეზი' })
  expect(annual).toBeRequired()
  expect(remaining).toBeRequired()
  expect(vacationAnnual).toBeRequired()
  expect(vacationRemaining).toBeRequired()
  expect(reason).not.toBeRequired()
  await user.clear(remaining)
  await user.type(remaining, '3')
  await user.click(screen.getByRole('button', { name: 'შენახვა' }))
  await waitFor(() =>
    expect(saveBalance).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'employee',
        remainingDays: 3,
        annualDays: 3,
        reason: '',
        revision: 0,
        year: 2026,
      }),
    }),
  )
  expect(error).toHaveBeenCalledOnce()
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})
