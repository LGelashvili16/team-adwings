import { render, screen, waitFor, within } from '@testing-library/react'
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
const extraItems = vi.hoisted(() => ({ value: [] as Array<object> }))
const api = vi.hoisted(() => ({
  remove: vi.fn(),
  remind: vi.fn(),
  update: vi.fn(),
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
          banner: null,
          remindable: true,
          remindedAt: null,
          editedAt: null,
          readAt: null,
        },
        ...extraItems.value,
      ],
    },
  }),
  getAnnouncementDetail: vi.fn(),
  getPendingAnnouncement: vi.fn(),
  createAnnouncement: vi.fn(),
  markAnnouncement: vi.fn(),
  removeAnnouncement: api.remove,
  remindAnnouncement: api.remind,
  updateAnnouncement: api.update,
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

const bannerItem = (id: string, title: string, active: boolean) => ({
  id,
  title,
  authorName: 'ანა მაისურაძე',
  body: 'ბანერის ტექსტი',
  publishedAt: '2026-12-10T09:00:00Z',
  showOnLogin: false,
  banner: {
    tone: 'warning',
    icon: 'tool',
    expiresOn: active ? null : '2026-12-01',
  },
  remindable: active,
  remindedAt: active ? '2026-12-11T08:00:00Z' : null,
  editedAt: null,
  readAt: null,
})
const inboxItem = {
  ...bannerItem(
    '019aac01-0000-7000-8000-000000000004',
    'ზარის შეტყობინება',
    false,
  ),
  banner: null,
}

it('offers reminders only for modals and active banners', async () => {
  extraItems.value = [
    bannerItem('019aac01-0000-7000-8000-000000000002', 'აქტიური ბანერი', true),
    bannerItem(
      '019aac01-0000-7000-8000-000000000003',
      'ვადაგასული ბანერი',
      false,
    ),
    inboxItem,
  ]
  try {
    page(true)
    expect(
      await screen.findByRole('button', {
        name: 'ხელახლა ჩვენება: კომპანიის სიახლე',
      }),
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'ხელახლა ჩვენება: აქტიური ბანერი' }),
    ).toBeVisible()
    for (const title of ['ვადაგასული ბანერი', 'ზარის შეტყობინება'])
      expect(
        screen.queryByRole('button', { name: `ხელახლა ჩვენება: ${title}` }),
      ).not.toBeInTheDocument()
    expect(screen.getByText(/^ხელახლა:/)).toBeVisible()
  } finally {
    extraItems.value = []
  }
})

it('shows a modal again to every recipient after confirmation', async () => {
  const user = userEvent.setup()
  api.remind.mockResolvedValueOnce({
    ok: true,
    value: { id: '019aac01-0000-7000-8000-000000000001' },
  })
  page(true)
  await user.click(
    await screen.findByRole('button', {
      name: 'ხელახლა ჩვენება: კომპანიის სიახლე',
    }),
  )
  const dialog = await screen.findByRole('dialog', {
    name: 'ხელახლა ჩვენება',
  })
  expect(dialog).toHaveTextContent('ფანჯარა კვლავ გაეხსნება')
  expect(dialog).toHaveTextContent('ვინც უკვე წაიკითხა')
  expect(api.remind).not.toHaveBeenCalled()
  await user.click(
    within(dialog).getByRole('button', { name: 'ხელახლა ჩვენება' }),
  )
  await waitFor(() =>
    expect(api.remind).toHaveBeenCalledWith({
      data: { id: '019aac01-0000-7000-8000-000000000001' },
    }),
  )
  await waitFor(() =>
    expect(api.success).toHaveBeenCalledWith(
      'განცხადება ხელახლა გამოჩნდება ყველა მიმღებთან.',
    ),
  )
})

it('edits an announcement in place, keeping its delivery type locked', async () => {
  const user = userEvent.setup()
  api.update.mockResolvedValueOnce({
    ok: true,
    value: { id: '019aac01-0000-7000-8000-000000000001' },
  })
  page(true)
  await user.click(
    await screen.findByRole('button', {
      name: 'რედაქტირება: კომპანიის სიახლე',
    }),
  )
  const sheet = await screen.findByRole('dialog', {
    name: 'განცხადების რედაქტირება',
  })
  const title = within(sheet).getByRole('textbox', { name: /სათაური/ })
  expect(title).toHaveValue('კომპანიის სიახლე')
  expect(within(sheet).getByRole('radio', { name: /ფანჯარა/ })).toBeChecked()
  expect(within(sheet).getByRole('radio', { name: /ბანერი/ })).toHaveAttribute(
    'aria-disabled',
    'true',
  )
  expect(within(sheet).getByText(/ჩვენების წესი არ იცვლება/)).toBeVisible()
  await user.clear(title)
  await user.type(title, 'განახლებული სიახლე')
  await user.click(
    within(sheet).getByRole('switch', { name: 'ხელახლა ჩვენება ყველასთვის' }),
  )
  await user.click(within(sheet).getByRole('button', { name: 'შენახვა' }))
  await waitFor(() =>
    expect(api.update).toHaveBeenCalledWith({
      data: {
        id: '019aac01-0000-7000-8000-000000000001',
        title: 'განახლებული სიახლე',
        body: 'განცხადების სრული ტექსტი',
        banner: null,
        remind: true,
      },
    }),
  )
  await waitFor(() =>
    expect(api.success).toHaveBeenCalledWith(
      'ცვლილებები შენახულია და განცხადება ხელახლა გამოჩნდება.',
    ),
  )
})

it('does not offer editing to employees', async () => {
  page(false)
  await screen.findByRole('table')
  expect(
    screen.queryByRole('button', { name: 'რედაქტირება: კომპანიის სიახლე' }),
  ).not.toBeInTheDocument()
})
