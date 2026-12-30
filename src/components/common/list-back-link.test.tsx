import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import {
  useQuery,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { accountSearchSchema } from '#/features/access/access.schemas'
import { companyAttendanceSearchSchema } from '#/features/attendance/company-attendance.schemas'
import { businessTripSearchSchema } from '#/features/business-trips/business-trips.schemas'
import { gpsSearchSchema } from '#/features/gps/gps.schemas'
import { salaryDirectorySchema } from '#/features/payroll/salary.schemas'
import {
  useListLinkState,
  useListScrollRestoration,
} from '#/hooks/use-list-return'
import { ListBackLink } from './list-back-link'

/** Every list with this back link, each with its real search schema and a filtered, non-first page. */
const lists = [
  {
    path: '/manage/attendance',
    schema: companyAttendanceSearchSchema,
    url: '/manage/attendance?page=2&sort=name-desc&date=2026-12-28&attendance=needs-check',
  },
  {
    path: '/manage/employees',
    schema: accountSearchSchema,
    url: '/manage/employees?page=2&employment=former',
  },
  {
    path: '/manage/payroll',
    schema: salaryDirectorySchema,
    url: '/manage/payroll?page=2&kind=hourly&status=all&sort=name_desc',
  },
  {
    path: '/manage/business-trips',
    schema: businessTripSearchSchema,
    url: '/manage/business-trips?page=2&q=batumi&status=cancelled',
  },
  { path: '/manage/gps', schema: gpsSearchSchema, url: '/manage/gps?q=van' },
] as const

/** A list that scrolls inside its own panel, like the GPS devices. */
const panelId = 'gps-devices'
const loadRows = vi.fn<() => Promise<string>>()
beforeEach(() => {
  loadRows.mockReset().mockResolvedValue('ანა')
  window.scrollTo = vi.fn()
})

function mount(
  { path, schema }: { path: string; schema: z.ZodType },
  initialUrl: string,
  scrollArea = 'app-content',
) {
  const root = createRootRoute({
    component: () => (
      <div id="main-content" data-scroll-restoration-id="app-content">
        <Outlet />
      </div>
    ),
  })
  function Rows() {
    const query = useQuery({ queryKey: ['rows'], queryFn: loadRows })
    const state = useListLinkState()
    useListScrollRestoration(!query.isPending, scrollArea)
    return query.isPending ? (
      <p>იტვირთება</p>
    ) : (
      <div data-scroll-restoration-id={panelId}>
        <Link to={`${path}/worker` as never} state={state}>
          {query.data}
        </Link>
      </div>
    )
  }
  const list = createRoute({
    getParentRoute: () => root,
    path,
    validateSearch: (search) => schema.parse(search) as object,
    // Like the employee list, the page discards its cache when it is left.
    component: function List() {
      const [client] = useState(() => new QueryClient())
      return (
        <QueryClientProvider client={client}>
          <Rows />
        </QueryClientProvider>
      )
    },
  })
  const detail = createRoute({
    getParentRoute: () => root,
    path: `${path}/$id`,
    validateSearch: z.object({ part: z.number().optional() }),
    component: () => (
      <>
        <ListBackLink
          searchSchema={schema}
          renderLink={(search) => (
            <Link to={path as never} search={(search ?? {}) as never} />
          )}
        >
          სიაში დაბრუნება
        </ListBackLink>
        <Link
          to={`${path}/worker` as never}
          search={{ part: 2 } as never}
          state={true}
        >
          შემდეგი ნაწილი
        </Link>
      </>
    ),
  })
  const history = createMemoryHistory({ initialEntries: [initialUrl] })
  const router = createRouter({
    routeTree: root.addChildren([list, detail]),
    history,
    scrollRestoration: true,
    scrollToTopSelectors: ['#main-content'],
  })
  // The app registers its generated route tree; this small tree stands in for it.
  render(<RouterProvider router={router as never} />)
  return router
}
const content = () => document.getElementById('main-content') as HTMLElement
const params = (href: string | null) =>
  Object.fromEntries(new URL(href ?? '', 'http://localhost').searchParams)

describe.each(lists)('back link to $path', (list) => {
  it('returns to the same filtered entry after moving inside the detail page', async () => {
    const user = userEvent.setup()
    const router = mount(list, list.url)
    const listKey = router.history.location.state.__TSR_key
    await user.click(await screen.findByRole('link', { name: 'ანა' }))
    await user.click(
      await screen.findByRole('link', { name: 'შემდეგი ნაწილი' }),
    )
    await waitFor(() =>
      expect(router.state.resolvedLocation?.search).toEqual({ part: 2 }),
    )
    const back = screen.getByRole('link', { name: 'სიაში დაბრუნება' })
    // The plain link carries the filters too, for opening the list in a new tab.
    expect(params(back.getAttribute('href'))).toMatchObject(params(list.url))
    await user.click(back)
    await screen.findByRole('link', { name: 'ანა' })
    expect(params(router.history.location.href)).toMatchObject(params(list.url))
    // The same history entry, not a new visit.
    expect(router.history.location.state.__TSR_key).toBe(listKey)
  })

  it('opens the plain list when the detail page was opened from elsewhere', async () => {
    const user = userEvent.setup()
    const router = mount(list, `${list.path}/worker`)
    await user.click(
      await screen.findByRole('link', { name: 'სიაში დაბრუნება' }),
    )
    await screen.findByRole('link', { name: 'ანა' })
    expect(router.history.location.pathname).toBe(list.path)
  })
})

it('restores the page scroll once rows that had to be loaded again are shown', async () => {
  const user = userEvent.setup()
  mount(lists[1], lists[1].url)
  const row = await screen.findByRole('link', { name: 'ანა' })
  content().scrollTop = 640
  content().dispatchEvent(new Event('scroll'))
  let finish = (_name: string) => {}
  loadRows.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  await user.click(row)
  await user.click(await screen.findByRole('link', { name: 'სიაში დაბრუნება' }))
  await screen.findByText('იტვირთება')
  // A browser clamps the position while only the short placeholder is there.
  await waitFor(() => expect(content().scrollTop).toBe(640))
  content().scrollTop = 0
  finish('ანა')
  await screen.findByRole('link', { name: 'ანა' })
  await waitFor(() => expect(content().scrollTop).toBe(640))
})

it('still returns to the list after a double click on a row or on the back link', async () => {
  const user = userEvent.setup()
  const router = mount(lists[1], lists[1].url)
  await user.dblClick(await screen.findByRole('link', { name: 'ანა' }))
  const back = await screen.findByRole('link', { name: 'სიაში დაბრუნება' })
  await waitFor(() =>
    expect(params(back.getAttribute('href'))).toMatchObject(
      params(lists[1].url),
    ),
  )
  await user.dblClick(back)
  await screen.findByRole('link', { name: 'ანა' })
  expect(router.history.location.pathname).toBe('/manage/employees')
  expect(params(router.history.location.href)).toMatchObject(
    params(lists[1].url),
  )
})

it('restores a list that scrolls inside its own panel', async () => {
  const user = userEvent.setup()
  const panel = () =>
    document.querySelector(
      `[data-scroll-restoration-id="${panelId}"]`,
    ) as HTMLElement
  mount(lists[4], lists[4].url, panelId)
  const row = await screen.findByRole('link', { name: 'ანა' })
  panel().scrollTop = 320
  panel().dispatchEvent(new Event('scroll'))
  await user.click(row)
  await user.click(await screen.findByRole('link', { name: 'სიაში დაბრუნება' }))
  await screen.findByRole('link', { name: 'ანა' })
  await waitFor(() => expect(panel().scrollTop).toBe(320))
})
