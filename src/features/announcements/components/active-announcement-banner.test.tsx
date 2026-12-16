import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActiveAnnouncementBanner as BannerItem } from '../announcements.types'
import { ActiveAnnouncementBanner } from './active-announcement-banner'

// The reader window's module graph reaches the database client; no query runs here.
vi.mock('#/db', async () => ({
  db: (await import('drizzle-orm/node-postgres')).drizzle.mock({
    schema: await import('#/db/schema'),
  }),
}))

const api = vi.hoisted(() => ({
  banners: vi.fn(),
  detail: vi.fn(),
  mark: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}))
vi.mock('../announcements.functions', () => ({
  getAnnouncementBanners: api.banners,
  getAnnouncementDetail: api.detail,
  markAnnouncement: api.mark,
}))
vi.mock('sonner', () => ({ toast: { success: api.success, error: api.error } }))

const critical: BannerItem = {
  id: '019aac01-0000-7000-8000-000000000001',
  title: 'სისტემა 18:00-ზე განახლდება',
  excerpt: 'განახლების დროს შესვლა შეუძლებელი იქნება.',
  publishedAt: '2026-12-10T09:00:00Z',
  banner: { tone: 'critical', icon: 'alert', expiresOn: '2026-12-12' },
}
const info: BannerItem = {
  id: '019aac01-0000-7000-8000-000000000002',
  title: 'ხელფასების გვერდი განახლდა',
  excerpt: '',
  publishedAt: '2026-12-09T09:00:00Z',
  banner: { tone: 'info', icon: null, expiresOn: null },
}

function renderBanner() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <main id="main-content" tabIndex={-1} />
      <ActiveAnnouncementBanner actorId="worker" />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  api.banners.mockResolvedValue({ ok: true, value: [critical, info] })
  api.mark.mockResolvedValue({ ok: true, value: { id: critical.id } })
})

describe('active announcement banner', () => {
  it('opens the full text in place and hides the banner once read there', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      api.banners.mockResolvedValue({ ok: true, value: [critical] })
      api.detail.mockResolvedValue({
        ok: true,
        value: {
          id: critical.id,
          title: critical.title,
          body: 'სრული ტექსტი: განახლების დროს შესვლა შეუძლებელი იქნება.',
          publishedAt: critical.publishedAt,
          showOnLogin: false,
          banner: critical.banner,
          remindable: true,
          remindedAt: null,
          editedAt: '2026-12-11T09:00:00Z',
          readAt: null,
          isRecipient: true,
        },
      })
      renderBanner()
      await user.click(
        await screen.findByRole('button', { name: 'დაწვრილებით' }),
      )
      const dialog = await screen.findByRole('dialog', {
        name: critical.title,
      })
      expect(await within(dialog).findByText(/^სრული ტექსტი/)).toBeVisible()
      expect(within(dialog).getByText(/რედაქტირებულია/)).toBeVisible()
      // Closing without reading keeps the banner.
      await vi.advanceTimersByTimeAsync(4100)
      api.banners.mockResolvedValue({ ok: true, value: [] })
      await user.click(
        within(dialog).getByRole('button', { name: 'წავიკითხე' }),
      )
      expect(api.mark).toHaveBeenCalledWith({
        data: { id: critical.id, action: 'read' },
      })
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
      await waitFor(() =>
        expect(
          screen.getByRole('region', { name: 'მნიშვნელოვანი განცხადებები' }),
        ).toHaveAttribute('data-state', 'closed'),
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the banner when the reader is closed without reading', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      api.banners.mockResolvedValue({ ok: true, value: [critical] })
      api.detail.mockResolvedValue({
        ok: true,
        value: {
          id: critical.id,
          title: critical.title,
          body: 'სრული ტექსტი.',
          publishedAt: critical.publishedAt,
          showOnLogin: false,
          banner: critical.banner,
          remindable: true,
          remindedAt: null,
          editedAt: null,
          readAt: null,
          isRecipient: true,
        },
      })
      renderBanner()
      await user.click(
        await screen.findByRole('button', { name: 'დაწვრილებით' }),
      )
      const dialog = await screen.findByRole('dialog', {
        name: critical.title,
      })
      await vi.advanceTimersByTimeAsync(4100)
      await user.click(within(dialog).getByRole('button', { name: 'დახურვა' }))
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
      expect(api.mark).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent(critical.title)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stacks up to three banners, most important first, and counts the waiting ones', async () => {
    const warning: BannerItem = {
      ...info,
      id: '019aac01-0000-7000-8000-000000000003',
      title: 'ოფისი ხვალ 12:00-დან გაიხსნება',
      banner: { tone: 'warning', icon: 'calendar', expiresOn: null },
    }
    const queued = [3, 4].map((index) => ({
      ...info,
      id: `019aac01-0000-7000-8000-00000000000${index + 1}`,
      title: `რიგში მდგომი ${index}`,
    }))
    api.banners.mockResolvedValue({
      ok: true,
      value: [critical, warning, info, ...queued],
    })
    const { container } = renderBanner()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      `კრიტიკული: ${critical.title}`,
    )
    expect(screen.getByText(critical.excerpt)).toBeVisible()
    const rows = container.querySelectorAll('[data-banner-id]')
    expect([...rows].map((row) => row.getAttribute('data-banner-id'))).toEqual(
      [critical.id, warning.id, info.id],
    )
    expect(screen.queryByText(/რიგში მდგომი/)).not.toBeInTheDocument()
    expect(screen.getByText(/რიგში კიდევ 2 ბანერია/)).toBeVisible()
    expect(screen.getAllByRole('button', { name: 'გასაგებია' })).toHaveLength(3)
    for (const details of screen.getAllByRole('button', {
      name: 'დაწვრილებით',
    }))
      expect(details).toHaveAttribute('aria-haspopup', 'dialog')
    expect(
      screen.queryByRole('button', { name: 'შემდეგი განცხადება' }),
    ).not.toBeInTheDocument()
  })

  it('closes only the confirmed banner and moves focus to the next one', async () => {
    const user = userEvent.setup()
    const { container } = renderBanner()
    await screen.findByRole('alert')
    api.banners.mockResolvedValue({ ok: true, value: [info] })
    const [confirmCritical, confirmInfo] = screen.getAllByRole('button', {
      name: 'გასაგებია',
    })
    await user.click(confirmCritical)
    expect(api.mark).toHaveBeenCalledWith({
      data: { id: critical.id, action: 'read' },
    })
    await waitFor(() =>
      expect(
        container.querySelector(`[data-banner-id="${critical.id}"]`),
      ).toHaveAttribute('data-state', 'closed'),
    )
    expect(
      container.querySelector(`[data-banner-id="${info.id}"]`),
    ).toHaveAttribute('data-state', 'open')
    expect(confirmInfo).toHaveFocus()
    expect(api.success).toHaveBeenCalledOnce()
  })

  it('keeps the banner and reports a failed confirmation', async () => {
    const user = userEvent.setup()
    api.mark.mockResolvedValue({ ok: false, message: 'შეცდომა' })
    renderBanner()
    await screen.findByRole('alert')
    await user.click(screen.getAllByRole('button', { name: 'გასაგებია' })[0])
    await waitFor(() => expect(api.error).toHaveBeenCalledOnce())
    expect(screen.getByRole('alert')).toHaveTextContent(critical.title)
    expect(api.success).not.toHaveBeenCalled()
  })

  it('collapses after the last banner is read and returns focus to the page', async () => {
    const user = userEvent.setup()
    api.banners.mockResolvedValue({ ok: true, value: [critical] })
    renderBanner()
    await screen.findByRole('alert')
    api.banners.mockResolvedValue({ ok: true, value: [] })
    await user.click(screen.getByRole('button', { name: 'გასაგებია' }))
    await waitFor(() =>
      expect(
        screen.getByRole('region', {
          name: 'მნიშვნელოვანი განცხადებები',
          hidden: true,
        }),
      ).toHaveAttribute('data-state', 'closed'),
    )
    expect(document.getElementById('main-content')).toHaveFocus()
  })

  it('renders nothing without active banners', async () => {
    api.banners.mockResolvedValue({ ok: true, value: [] })
    const { container } = renderBanner()
    await waitFor(() => expect(api.banners).toHaveBeenCalled())
    expect(container.querySelector('section')).toBeNull()
  })
})
