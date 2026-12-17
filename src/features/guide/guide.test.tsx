import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { hasPermission } from '#/lib/authorization/permissions'
import type { Role } from '#/lib/authorization/permissions'
import { guideSearchSchema, guideTopicIds } from './guide.schemas'
import { guideTopics, guideTopicsFor } from './server/guide.content.server'
import { GuideTopicArticle } from './components/guide-topic-article'

vi.mock('@tanstack/react-start/server-only', () => ({}))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const actor = vi.hoisted(() => ({ roles: ['hr_manager'] as Array<string> }))
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useRouteContext: () => ({
      actor: { id: 'u1', name: 'ნინო', roles: actor.roles },
    }),
  }),
  Link: ({
    to,
    search,
    ...props
  }: {
    to: string
    search?: Record<string, string>
  } & React.ComponentProps<'a'>) => (
    <a
      href={`${to}${search ? `?${new URLSearchParams(search)}` : ''}`}
      {...props}
    />
  ),
}))

function topic(id: (typeof guideTopicIds)[number]) {
  const found = guideTopics.find((item) => item.id === id)
  if (!found) throw new Error(`Missing guide topic ${id}`)
  return found
}

describe('operating guide', () => {
  it.each([
    [['hr_manager'], true],
    [['admin'], true],
    [['owner'], true],
    [['employee'], false],
    [['supervisor'], false],
    [['accountant'], false],
    [['sales_manager'], false],
  ] satisfies Array<[Array<Role>, boolean]>)(
    'grants guide.read to %s: %s',
    (roles, allowed) => {
      expect(hasPermission(roles, 'guide.read')).toBe(allowed)
    },
  )
  it('cannot be opened through an individual exception outside HR and admin roles', () => {
    expect(
      hasPermission(
        {
          roles: ['employee'],
          permissionOverrides: { allow: ['guide.read'], deny: [] },
        },
        'guide.read',
      ),
    ).toBe(false)
  })
  it('falls back to the first topic for an unknown or edited URL value', () => {
    expect(guideSearchSchema.parse({ topic: 'clock-block' })).toEqual({
      topic: 'clock-block',
    })
    expect(guideSearchSchema.parse({ topic: '<script>' })).toEqual({
      topic: undefined,
    })
  })
  it('explains every topic once, each with at least one real example', () => {
    expect(guideTopics.map((item) => item.id)).toEqual([...guideTopicIds])
    for (const item of guideTopics) {
      expect(item.sections.length).toBeGreaterThan(0)
      expect(item.sections.some((section) => section.example)).toBe(true)
      // Project copy rule: ASCII hyphen only, never en or em dashes.
      expect(JSON.stringify(item)).not.toMatch(/[–—]/)
    }
  })
  it('renders steps, the example and a shortcut to the filtered directory', () => {
    actor.roles = ['hr_manager']
    render(<GuideTopicArticle topic={topic('clock-block')} />)
    expect(
      screen.getByRole('heading', { level: 2, name: 'შესვლა დაბლოკილია' }),
    ).toBeVisible()
    const unblock = screen.getByRole('region', { name: 'როგორ განვბლოკოთ' })
    expect(within(unblock).getAllByRole('listitem')).toHaveLength(5)
    expect(within(unblock).getByText('რეალური მაგალითი')).toBeVisible()
    expect(
      screen.getByRole('link', { name: /დაბლოკილების ნახვა/ }),
    ).toHaveAttribute('href', '/manage/attendance?attendance=blocked')
  })
  it('hides the shortcut when the reader lacks that page permission', () => {
    actor.roles = ['employee']
    render(<GuideTopicArticle topic={topic('payroll')} />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('მნიშვნელოვანია')).toBeVisible()
  })

  it.each([
    [['hr_manager'], false],
    [['admin'], true],
    [['owner'], true],
  ] satisfies Array<[Array<Role>, boolean]>)(
    'serves the VPS servers topic to %s: %s',
    (roles, served) => {
      const ids = guideTopicsFor(roles).map((item) => item.id)
      expect(ids.includes('servers')).toBe(served)
      // Every other topic stays the same for HR and administrators.
      expect(ids.filter((id) => id !== 'servers')).toEqual(
        guideTopicIds.filter((id) => id !== 'servers'),
      )
    },
  )
  it('shows each server command with where to run it and copies it exactly', async () => {
    actor.roles = ['admin']
    const user = userEvent.setup()
    const writeText = vi
      .spyOn(navigator.clipboard, 'writeText')
      .mockResolvedValue(undefined)
    render(<GuideTopicArticle topic={topic('servers')} />)
    const monthly = screen.getByRole('region', {
      name: 'OSRM: ყოველთვიური განახლება',
    })
    expect(
      within(monthly).getAllByText('VPS · team-adwings-deploy'),
    ).not.toHaveLength(0)
    await user.click(
      within(monthly).getByRole('button', {
        name: '1. ახალი მონაცემების მომზადება: კოპირება',
      }),
    )
    const copied = String(writeText.mock.calls[0]?.[0])
    expect(copied).toContain('bash /osrm-import.sh')
    expect(copied).toContain('--memory 1500m')
    expect(toast.success).toHaveBeenCalledWith('ბრძანება დაკოპირდა.')
    // The servers topic has no page in the app, so no shortcut button.
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })
})
