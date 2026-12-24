import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { AccountHistorySheet } from './account-history-sheet'
import type { AccountHistoryEntry } from '../admin-access.types'

const api = vi.hoisted(() => ({ history: vi.fn() }))
vi.mock('../admin-access.functions', () => ({
  getAccountHistory: api.history,
  getAdminAccounts: vi.fn(),
  getRoleAccountCounts: vi.fn(),
}))

const entry = (value: Partial<AccountHistoryEntry>): AccountHistoryEntry => ({
  id: 'entry',
  action: 'account.suspend',
  reason: 'მიზეზი',
  createdAt: '2026-12-25T08:30:00.000Z',
  actorId: 'admin',
  actorName: 'ნინო ადმინისტრატორი',
  ...value,
})
const page = (
  items: Array<AccountHistoryEntry>,
  nextCursor: string | null = null,
) => ({ ok: true, value: { items, nextCursor } })

function open() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AccountHistorySheet
        open
        account={{ userId: 'worker', name: 'გიორგი' }}
        actorId="admin"
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  )
}
beforeEach(() => api.history.mockReset())

it('names each change, when it happened and who made it', async () => {
  api.history.mockResolvedValue(
    page([
      entry({ id: '4' }),
      entry({ id: '3', action: 'account.activated', actorId: 'worker' }),
      entry({
        id: '2',
        action: 'account.provisioned.accountant,hr_manager',
        reason: 'თანამშრომლის ანგარიშის შექმნა.',
        actorId: null,
        actorName: null,
      }),
      entry({ id: '1', action: 'account.future_action' }),
      entry({
        id: '0',
        action: 'account.recurring_work_location_updated',
        reason: 'დისტანციური სამუშაო დღეები (ორშაბათი = 1): 1, 5.',
      }),
    ]),
  )
  open()
  expect(await screen.findByText('წვდომა შეჩერდა')).toBeVisible()
  const items = screen.getAllByRole('listitem')
  expect(items[0]).toHaveTextContent('12:30 · ნინო ადმინისტრატორი')
  expect(items[1]).toHaveTextContent('თავად მომხმარებელი')
  expect(items[2]).toHaveTextContent('სისტემა')
  expect(items[2]).toHaveTextContent(/როლები: ბუღალტერი, HR/)
  expect(items[2]).not.toHaveTextContent('თანამშრომლის ანგარიშის შექმნა.')
  expect(items[3]).toHaveTextContent('ანგარიშის ცვლილება')
  expect(items[4]).toHaveTextContent(
    'დისტანციური სამუშაო დღეები: ორშაბათი, პარასკევი.',
  )
  expect(
    screen.queryByRole('button', { name: 'ძველი ცვლილებების ჩვენება' }),
  ).not.toBeInTheDocument()
})
it('loads older changes after the ones already shown', async () => {
  api.history
    .mockResolvedValueOnce(page([entry({ id: 'new' })], 'new'))
    .mockResolvedValueOnce(
      page([entry({ id: 'old', action: 'account.restore' })]),
    )
  open()
  await userEvent.click(
    await screen.findByRole('button', { name: 'ძველი ცვლილებების ჩვენება' }),
  )
  expect(await screen.findByText('წვდომა აღდგა')).toBeVisible()
  expect(screen.getByText('წვდომა შეჩერდა')).toBeVisible()
  expect(api.history).toHaveBeenLastCalledWith({
    data: { userId: 'worker', before: 'new' },
  })
})
it('distinguishes an empty history from one that failed to load', async () => {
  api.history.mockResolvedValueOnce({ ok: false, message: 'შეცდომა' })
  open()
  expect(
    await screen.findByText('ცვლილებების ისტორია ვერ ჩაიტვირთა.'),
  ).toBeVisible()
  api.history.mockResolvedValueOnce(page([]))
  await userEvent.click(screen.getByRole('button', { name: 'ხელახლა ცდა' }))
  expect(
    await screen.findByText('ამ ანგარიშზე ცვლილებები ჯერ არ არის.'),
  ).toBeVisible()
})
