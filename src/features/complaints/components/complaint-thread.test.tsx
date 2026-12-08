import { act, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AnchorHTMLAttributes } from 'react'
import { ComplaintThread } from './complaint-thread'
import { FRESH_ACTIVITY_MS } from '../hooks/use-fresh-complaint-activity'
import type { ComplaintDetail } from '../complaints.queries'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    search,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string
    search?: { activityPage?: number }
  }) => <a href={`${to}?activityPage=${search?.activityPage}`} {...props} />,
}))
type Entry = ComplaintDetail['activity']['items'][number]
let sequence = 0
const entry = (body: string, value: Partial<Entry> = {}): Entry => ({
  id: `019aac01-0000-7000-8000-${String(++sequence).padStart(12, '0')}`,
  actorName: 'ანა',
  own: false,
  unread: false,
  action: 'reply',
  body,
  previousStatus: null,
  nextStatus: null,
  createdAt: '2026-12-08T18:40:00Z',
  ...value,
})
/** The server returns newest first. */
const activity = (items: Array<Entry>, total = items.length) => ({
  items,
  total,
  pageSize: 20,
})
const created = entry('საჩივარი რეგისტრირებულია.', {
  action: 'created',
  createdAt: '2026-12-07T18:31:00Z',
})
beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())
const message = (body: string) => screen.getByText(body).closest('li')!

it('reads oldest to newest with day separators, own messages and plain status-change messages', () => {
  const own = entry('ratoo', { own: true, actorName: 'ლადო' })
  const status = entry('ar chagericxa?', {
    own: true,
    actorName: 'ლადო',
    action: 'status_changed',
    previousStatus: 'new',
    nextStatus: 'in_review',
    createdAt: '2026-12-08T18:39:00Z',
  })
  const reply = entry('aba me ra vici', { createdAt: '2026-12-08T18:44:00Z' })
  render(
    <ComplaintThread
      activity={activity([reply, own, status, created])}
      search={{}}
      review
    />,
  )
  const list = screen.getByRole('list', { name: 'კომენტარების ისტორია' })
  const items = within(list).getAllByRole('listitem')
  expect(items[0]).toHaveTextContent('7 დეკემბერი 2026')
  expect(items[0]).toHaveTextContent('საჩივარი რეგისტრირებულია')
  expect(items[1]).toHaveTextContent('8 დეკემბერი 2026')
  // Status changes read as ordinary messages; the sheet header shows the current status.
  expect(within(items[1]).queryByText('განხილვაში')).toBeNull()
  expect(items[1]).toHaveTextContent('ar chagericxa?')
  expect(items[1]).toHaveTextContent('თქვენ:')
  expect(items[2]).not.toHaveTextContent('8 დეკემბერი 2026')
  expect(items[3]).toHaveTextContent('ანა')
  expect(within(items[3]).getByText('22:44')).toHaveAttribute(
    'title',
    '8 დეკემბერი 2026, 22:44',
  )
  expect(screen.queryByText('ახალი')).not.toBeInTheDocument()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
})

it('groups consecutive messages from one person under a single visible name', () => {
  const first = entry('პირველი')
  const second = entry('მეორე')
  render(
    <ComplaintThread
      activity={activity([second, first])}
      search={{}}
      review={false}
    />,
  )
  expect(screen.getAllByText('ანა')).toHaveLength(1)
  expect(message('მეორე')).toHaveTextContent('ანა:')
})

it('badges entries new since the last read and live arrivals from others for twelve seconds', () => {
  const unread = entry('წაუკითხავი', { unread: true })
  const read = entry('წაკითხული')
  const view = render(
    <ComplaintThread
      activity={activity([unread, read, created])}
      search={{}}
      review={false}
    />,
  )
  expect(within(message('წაუკითხავი')).getByText('ახალი')).toBeInTheDocument()
  expect(within(message('წაკითხული')).queryByText('ახალი')).toBeNull()
  const dot = screen
    .getByText('წაუკითხავი')
    .parentElement?.querySelector('[data-slot="complaint-entry-fresh-dot"]')
  expect(dot).toHaveAttribute('aria-hidden', 'true')
  expect(dot).toHaveClass('absolute', '-top-0.5', '-right-0.5', 'bg-badge-sky')
  // Only the dot remains visible; the word is for screen readers.
  expect(within(message('წაუკითხავი')).getByText('ახალი')).toHaveClass(
    'sr-only',
  )
  expect(
    message('წაკითხული').querySelector(
      '[data-slot="complaint-entry-fresh-dot"]',
    ),
  ).toBeNull()
  act(() => vi.advanceTimersByTime(FRESH_ACTIVITY_MS))
  expect(screen.queryByText('ახალი')).not.toBeInTheDocument()
  expect(
    document.querySelector('[data-slot="complaint-entry-fresh-dot"]'),
  ).toBeNull()
  // After acknowledgement the server stops flagging it; live entries still get the badge.
  const live = entry('ახალი პასუხი')
  const own = entry('ჩემი პასუხი', { own: true, actorName: 'ლადო' })
  view.rerender(
    <ComplaintThread
      activity={activity([
        own,
        live,
        { ...unread, unread: false },
        read,
        created,
      ])}
      search={{}}
      review={false}
    />,
  )
  expect(within(message('ახალი პასუხი')).getByText('ახალი')).toBeInTheDocument()
  expect(within(message('ჩემი პასუხი')).queryByText('ახალი')).toBeNull()
  expect(within(message('წაუკითხავი')).queryByText('ახალი')).toBeNull()
  act(() => vi.advanceTimersByTime(FRESH_ACTIVITY_MS - 1))
  expect(within(message('ახალი პასუხი')).getByText('ახალი')).toBeInTheDocument()
  act(() => vi.advanceTimersByTime(1))
  expect(screen.queryByText('ახალი')).not.toBeInTheDocument()
})

it('links to older and newer history pages', () => {
  render(
    <ComplaintThread
      activity={activity([entry('შუა გვერდი')], 45)}
      search={{ activityPage: 2 }}
      review
    />,
  )
  expect(
    screen.getByRole('link', { name: 'ძველი კომენტარები' }),
  ).toHaveAttribute('href', '/manage/complaints?activityPage=3')
  expect(
    screen.getByRole('link', { name: 'უფრო ახალი კომენტარები' }),
  ).toHaveAttribute('href', '/manage/complaints?activityPage=1')
})
