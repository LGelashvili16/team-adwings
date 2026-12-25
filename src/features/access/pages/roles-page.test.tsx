import { useState } from 'react'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RolesPage } from './roles-page'
import type { ComponentProps } from 'react'
import type { RoleCatalogSearch } from '../admin-access.schemas'

const api = vi.hoisted(() => ({ counts: vi.fn() }))
const router = vi.hoisted(() => ({
  search: {},
  navigate: vi.fn(),
  rerender: () => {},
}))
vi.mock('../admin-access.functions', () => ({
  getRoleAccountCounts: api.counts,
  getAdminAccounts: vi.fn(),
}))
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useRouteContext: () => ({ actor: { id: 'admin' } }),
    useSearch: () => router.search,
    useNavigate: () => router.navigate,
  }),
  Link: ({
    to,
    search,
    ...props
  }: { to: string; search?: object } & ComponentProps<'a'>) => (
    <a href={`${to}?${JSON.stringify(search ?? {})}`} {...props} />
  ),
}))

/** Applies navigations to the fake URL so filters behave as they do in the app. */
function Page() {
  const [, refresh] = useState(0)
  router.rerender = () => refresh((value) => value + 1)
  return <RolesPage />
}
function open(search: RoleCatalogSearch = {}) {
  router.search = search
  router.navigate.mockImplementation((next: { search: RoleCatalogSearch }) => {
    router.search = next.search
    act(() => router.rerender())
  })
  render(<Page />)
}

beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
  api.counts.mockResolvedValue({
    ok: true,
    value: [{ role: 'accountant', accounts: 3 }],
  })
})

describe('role catalogue page', () => {
  it('describes the chosen role with its accounts and only the permissions it holds', async () => {
    open({ role: 'accountant' })
    const details = screen.getByRole('article', { name: 'ბუღალტერი' })
    expect(await within(details).findByText('3')).toBeVisible()
    expect(within(details).getByText('5 / 44')).toBeVisible()
    const payroll = within(details).getByRole('region', { name: 'ხელფასები' })
    expect(within(payroll).getAllByRole('listitem')).toHaveLength(4)
    expect(
      within(details).queryByRole('region', { name: 'ადმინისტრირება' }),
    ).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('navigation', { name: 'როლები' })).getByRole(
        'link',
        { current: 'page' },
      ),
    ).toHaveTextContent('ბუღალტერი')
  })
  it('explains an employee role without management permissions', () => {
    open({ role: 'employee' })
    expect(
      screen.getByRole('heading', { name: 'დამატებითი უფლებები არ აქვს' }),
    ).toBeVisible()
  })
  it('keeps the permissions readable when the account counts fail', async () => {
    api.counts.mockResolvedValue({ ok: false, message: 'შეცდომა' })
    open({ role: 'accountant' })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ანგარიშების რაოდენობა ვერ ჩაიტვირთა',
    )
    expect(screen.getByText('უცნობია')).toBeVisible()
    expect(screen.getByRole('region', { name: 'ხელფასები' })).toBeVisible()
  })
  it('compares chosen roles and hides what they share', async () => {
    const user = userEvent.setup()
    open({ view: 'compare', roles: ['supervisor', 'hr_manager'] })
    const table = screen.getByRole('table')
    expect(within(table).getAllByRole('columnheader')).toHaveLength(3)
    const row = within(table).getByRole('row', { name: /წარმოების გუნდების/ })
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['აქვს', 'არ აქვს'])
    expect(
      within(table).getByRole('row', { name: /GPS მოწყობილობების მართვა/ }),
    ).toBeVisible()
    await user.click(
      screen.getByRole('switch', { name: 'მხოლოდ განსხვავებები' }),
    )
    expect(
      screen.queryByRole('row', { name: /GPS მოწყობილობების მართვა/ }),
    ).not.toBeInTheDocument()
  })
  it('offers the differences filter only for a subset of roles', () => {
    open({ view: 'compare' })
    expect(screen.getAllByRole('columnheader')).toHaveLength(9)
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })
  it('searches after a pause, reports no matches and clears every filter', async () => {
    const user = userEvent.setup()
    open({ view: 'compare', roles: ['admin'] })
    await user.type(
      screen.getByRole('textbox', { name: 'უფლების ძიება' }),
      'არარსებული',
    )
    expect(
      await screen.findByText('შესაბამისი უფლება ვერ მოიძებნა.'),
    ).toBeVisible()
    expect(router.navigate).toHaveBeenCalledTimes(1)
    expect(router.navigate).toHaveBeenCalledWith(
      expect.objectContaining({ replace: true }),
    )
    await user.click(
      screen.getByRole('button', { name: 'ფილტრების გასუფთავება' }),
    )
    expect(screen.getAllByRole('columnheader')).toHaveLength(9)
    expect(screen.getByRole('textbox', { name: 'უფლების ძიება' })).toHaveValue(
      '',
    )
  })
})
