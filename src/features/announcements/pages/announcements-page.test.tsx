import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import type { AnchorHTMLAttributes } from 'react'
import type * as ReactRouter from '@tanstack/react-router'
import { ModalProvider } from '#/providers/modal-provider'
import { AnnouncementsPage } from './announcements-page'

vi.mock('#/db', async () => ({
  db: (await import('drizzle-orm/node-postgres')).drizzle.mock({
    schema: await import('#/db/schema'),
  }),
}))

const listTotal = vi.hoisted(() => ({ value: 1 }))
const api = vi.hoisted(() => ({
  remove: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: api.success, error: api.error } }))
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof ReactRouter>()),
  Link: ({
    to,
    search: _search,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string
    search?: Record<string, string | number | undefined>
  }) => (
    <a
      href={`${to}?${new URLSearchParams(
        Object.entries(_search ?? {}).flatMap(([key, value]) =>
          value === undefined ? [] : [[key, String(value)]],
        ),
      )}`}
      {...props}
    />
  ),
}))

vi.mock('../announcements.functions', () => ({
  getAnnouncements: async () => ({
    ok: true,
    value: {
      total: listTotal.value,
      items: [
        {
          id: '019aac01-0000-7000-8000-000000000001',
          title: 'კომპანიის სიახლე',
          authorName: 'ანა მაისურაძე',
          body: 'განცხადების სრული ტექსტი',
          publishedAt: '2026-11-10T09:00:00Z',
          showOnLogin: true,
          readAt: null,
        },
      ],
    },
  }),
  getAnnouncementDetail: vi.fn(),
  getPendingAnnouncement: vi.fn(),
  createAnnouncement: vi.fn(),
  markAnnouncement: vi.fn(),
  removeAnnouncement: api.remove,
}))
function page(
  manage: boolean,
  search = { page: 1, q: '', status: 'all' as const, sort: 'newest' as const },
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const onSearch = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <ModalProvider>
        <AnnouncementsPage
          manage={manage}
          actorId="worker"
          search={search}
          onSearch={onSearch}
        />
      </ModalProvider>
    </QueryClientProvider>,
  )
  return { onSearch }
}

it('renders the employee table without the delivery column', async () => {
  page(false)
  expect(
    await screen.findByRole('columnheader', { name: 'განცხადება' }),
  ).toBeVisible()
  expect(screen.getByRole('table')).toBeVisible()
  expect(screen.getByRole('link', { name: 'გვერდი 1' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  expect(screen.getByText('სულ: 1. გვერდი 1 / 1')).toBeVisible()
  expect(screen.getByRole('columnheader', { name: 'სტატუსი' })).toBeVisible()
  expect(screen.getByRole('columnheader', { name: 'შინაარსი' })).toBeVisible()
  expect(screen.getByText('განცხადების სრული ტექსტი')).toBeVisible()
  expect(
    screen.getByRole('heading', { level: 1, name: 'განცხადებები' }),
  ).toBeVisible()
  expect(
    screen.queryByRole('columnheader', { name: 'ტიპი' }),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'ახალი განცხადება' }),
  ).not.toBeInTheDocument()
})

it('keeps publishing and delivery details in the management table', async () => {
  page(true)
  expect(
    await screen.findByRole('columnheader', { name: 'ტიპი' }),
  ).toBeVisible()
  expect(screen.getByText('მოდალი')).toBeVisible()
  expect(screen.getByRole('columnheader', { name: 'ავტორი' })).toBeVisible()
  expect(screen.getByText('ანა მაისურაძე')).toBeVisible()
  expect(
    screen.queryByRole('columnheader', { name: 'სტატუსი' }),
  ).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'ახალი განცხადება' })).toBeVisible()
  expect(screen.queryByRole('article')).not.toBeInTheDocument()
})

it('offers deletion only in the management table', async () => {
  page(false)
  await screen.findByRole('table')
  expect(
    screen.queryByRole('button', { name: 'წაშლა: კომპანიის სიახლე' }),
  ).not.toBeInTheDocument()
})

it('deletes an announcement for everyone after confirmation', async () => {
  const user = userEvent.setup()
  api.remove.mockResolvedValueOnce({
    ok: true,
    value: { id: '019aac01-0000-7000-8000-000000000001' },
  })
  page(true)
  await user.click(
    await screen.findByRole('button', { name: 'წაშლა: კომპანიის სიახლე' }),
  )
  const dialog = await screen.findByRole('dialog', {
    name: 'განცხადების წაშლა',
  })
  expect(dialog).toHaveTextContent('ყველა მომხმარებლისთვის')
  expect(api.remove).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'წაშლა' }))
  await waitFor(() =>
    expect(api.remove).toHaveBeenCalledWith({
      data: { id: '019aac01-0000-7000-8000-000000000001' },
    }),
  )
  await waitFor(() =>
    expect(api.success).toHaveBeenCalledWith(
      'განცხადება წაიშალა ყველა მომხმარებლისთვის.',
    ),
  )
})

it('keeps the confirmation open with a Georgian error when deletion fails', async () => {
  const user = userEvent.setup()
  api.remove.mockResolvedValueOnce({
    ok: false,
    message: 'განცხადება ვერ მოიძებნა ან უკვე წაშლილია.',
  })
  page(true)
  await user.click(
    await screen.findByRole('button', { name: 'წაშლა: კომპანიის სიახლე' }),
  )
  await user.click(await screen.findByRole('button', { name: 'წაშლა' }))
  expect(
    await screen.findByText('განცხადება ვერ მოიძებნა ან უკვე წაშლილია.', {
      selector: '[role="dialog"] *',
    }),
  ).toBeVisible()
  expect(api.error).toHaveBeenCalledOnce()
  expect(api.success).not.toHaveBeenCalled()
})

it('preserves announcement filters when navigating between pages', async () => {
  listTotal.value = 45
  try {
    page(false, { page: 1, q: 'news', status: 'all', sort: 'newest' })
    const next = await screen.findByRole('link', { name: 'გვერდი 2' })
    expect(next.getAttribute('href')).toContain('q=news')
    expect(next.getAttribute('href')).toContain('page=2')
    expect(next.getAttribute('href')).toContain('sort=newest')
    expect(next.getAttribute('href')).toContain('status=all')
  } finally {
    listTotal.value = 1
  }
})
