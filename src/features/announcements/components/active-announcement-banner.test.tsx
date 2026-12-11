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
          screen.getByRole('region', { name: 'მნიშვნელოვანი განცხადება' }),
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

  it('shows the most important banner first with its status, details button and pager', async () => {
    const user = userEvent.setup()
    renderBanner()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(`კრიტიკული: ${critical.title}`)
    expect(screen.getByText(critical.excerpt)).toBeVisible()
    expect(screen.getByRole('button', { name: 'დაწვრილებით' })).toHaveAttribute(
      'aria-haspopup',
      'dialog',
    )
    expect(screen.getByText('1 / 2')).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'წინა განცხადება' }),
    ).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'შემდეგი განცხადება' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      `ინფორმაცია: ${info.title}`,
    )
    expect(screen.getByText('2 / 2')).toBeVisible()
  })

  it('marks the banner read on the server and moves to the next one', async () => {
    const user = userEvent.setup()
    renderBanner()
    await screen.findByRole('alert')
    api.banners.mockResolvedValue({ ok: true, value: [info] })
    await user.click(screen.getByRole('button', { name: 'გასაგებია' }))
    expect(api.mark).toHaveBeenCalledWith({
      data: { id: critical.id, action: 'read' },
    })
    expect(await screen.findByRole('status')).toHaveTextContent(info.title)
    expect(api.success).toHaveBeenCalledOnce()
    expect(screen.queryByText('1 / 2')).not.toBeInTheDocument()
  })

  it('keeps the banner and reports a failed confirmation', async () => {
    const user = userEvent.setup()
    api.mark.mockResolvedValue({ ok: false, message: 'შეცდომა' })
    renderBanner()
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'გასაგებია' }))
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
          name: 'მნიშვნელოვანი განცხადება',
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
