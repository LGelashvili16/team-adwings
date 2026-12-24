import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { AdminAccountsTable } from './admin-accounts-table'
import type { AdminAccount } from '../admin-access.types'
import type { AnchorHTMLAttributes } from 'react'

vi.mock('#/db', async () => ({
  db: (await import('drizzle-orm/node-postgres')).drizzle.mock({
    schema: await import('#/db/schema'),
  }),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    search: _search,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string
    search?: unknown
  }) => <a href={to} {...props} />,
}))
const base: AdminAccount = {
  userId: 'other',
  name: 'სხვა ადმინისტრატორი',
  username: 'other',
  roles: 'admin',
  permissionOverrides: { allow: [], deny: [] },
  state: 'active',
  employmentStatus: null,
}
it('protects owner and self controls while allowing an administrator to manage another administrator', async () => {
  const user = userEvent.setup()
  const onAction = vi.fn()
  render(
    <AdminAccountsTable
      items={[
        { ...base, userId: 'owner', name: 'დაცული მფლობელი', roles: 'owner' },
        { ...base, userId: 'self', name: 'ჩემი ანგარიში' },
        base,
      ]}
      actor={{
        id: 'self',
        name: 'ჩემი ანგარიში',
        email: null,
        emailVerified: false,
        roles: ['admin'],
      }}
      search={{}}
      onAction={onAction}
    />,
  )
  const rows = screen.getAllByRole('row').slice(1)
  for (const [row, explanation] of [
    [rows[0], 'მფლობელის წვდომას მხოლოდ მფლობელი ცვლის.'],
    [rows[1], 'საკუთარ წვდომას თავად ვერ შეცვლით.'],
  ] as const) {
    await user.click(within(row).getByRole('button'))
    expect(await screen.findByText(explanation)).toBeVisible()
    // Protected accounts can still be read; only changes are blocked.
    const history = screen.getByRole('menuitem', {
      name: 'ცვლილებების ისტორია',
    })
    expect(history).not.toHaveAttribute('aria-disabled', 'true')
    for (const item of screen.getAllByRole('menuitem'))
      if (item !== history)
        expect(item).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('menuitem')).not.toBeInTheDocument(),
    )
  }
  await user.click(
    within(rows[2]).getByRole('button', {
      name: 'სხვა ადმინისტრატორი: მოქმედებები',
    }),
  )
  expect(
    await screen.findByRole('menuitem', { name: 'წვდომის შეჩერება' }),
  ).toBeVisible()
  expect(
    screen.getByRole('menuitem', { name: 'ყველა მოწყობილობიდან გამოსვლა' }),
  ).toBeVisible()
  await user.click(screen.getByRole('menuitem', { name: 'როლები და უფლებები' }))
  expect(onAction).toHaveBeenCalledWith(
    base,
    'authorization',
    within(rows[2]).getByRole('button', { hidden: true }),
  )
})
it('shows a former employee as former and explains why access cannot return', async () => {
  const user = userEvent.setup()
  render(
    <AdminAccountsTable
      items={[
        {
          ...base,
          name: 'ყოფილი თანამშრომელი გიორგი',
          roles: 'employee',
          state: 'suspended',
          employmentStatus: 'inactive',
          permissionOverrides: { allow: ['jobs.manage'], deny: [] },
        },
      ]}
      actor={{
        id: 'self',
        name: 'ჩემი ანგარიში',
        email: null,
        emailVerified: false,
        roles: ['admin'],
      }}
      search={{}}
      onAction={vi.fn()}
    />,
  )
  expect(screen.getAllByText('ყოფილი თანამშრომელი').length).toBeGreaterThan(0)
  expect(screen.getAllByText('1 ცალკე ჩართული').length).toBeGreaterThan(0)
  await user.click(screen.getByRole('button', { name: /მოქმედებები/ }))
  expect(
    await screen.findByText('ყოფილი თანამშრომლის წვდომა ვერ აღდგება.'),
  ).toBeVisible()
  expect(
    screen.getByRole('menuitem', { name: 'წვდომის აღდგენა' }),
  ).toHaveAttribute('aria-disabled', 'true')
})
