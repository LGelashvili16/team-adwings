import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AnchorHTMLAttributes } from 'react'
import { CompanyAttendanceUsersTable } from '../components/company-attendance-users-table'
import { CompanyAttendancePage } from './company-attendance-page'
import { CompanyAttendanceUserPage } from './company-attendance-user-page'
import type { z } from 'zod'
import type { companyAttendanceUserSearchSchema } from '../company-attendance.schemas'
import {
  companyAttendanceListSchema,
  companyAttendanceSearchSchema,
} from '../company-attendance.schemas'
import type { Role, PermissionOverrides } from '#/lib/authorization/permissions'

const calls = vi.hoisted(() => {
  const detailSearch: z.input<typeof companyAttendanceUserSearchSchema> = {
    date: undefined,
  }
  const usersSearch: z.input<typeof companyAttendanceSearchSchema> = {
    page: 2,
    q: 'ანა',
    sort: 'name-asc',
  }
  const permissionOverrides: PermissionOverrides = { allow: [], deny: [] }
  return {
    users: vi.fn(),
    detail: vi.fn(),
    navigate: vi.fn(),
    hours: vi.fn(),
    history: vi.fn(),
    detailSearch,
    usersSearch,
    roles: ['admin'] as Array<Role>,
    userId: 'worker',
    permissionOverrides,
  }
})
vi.mock('#/features/timesheets/timesheets.functions', () => ({
  getCompanyTimesheets: calls.hours,
}))
vi.mock('../attendance.functions', () => ({
  readCompanyAttendanceUsers: calls.users,
  readCompanyUserAttendance: calls.detail,
  readAttendanceReviewHistory: calls.history,
  amendAttendance: vi.fn(),
  decideAttendance: vi.fn(),
  recordManualAttendance: vi.fn(),
}))
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => calls.navigate,
  getRouteApi: (id: string) => ({
    useRouteContext: () => ({
      actor: {
        id: 'admin',
        roles: calls.roles,
        permissionOverrides: calls.permissionOverrides,
      },
    }),
    useSearch: () =>
      id.endsWith('$userId') ? calls.detailSearch : calls.usersSearch,
    useParams: () => ({ userId: calls.userId }),
    useNavigate: () => calls.navigate,
  }),
  useLocation: ({
    select,
  }: {
    select: (value: { pathname: string }) => unknown
  }) => select({ pathname: '/manage/attendance' }),
  useRouter: () => ({ history: { go: vi.fn() } }),
  useRouterState: () => ({
    search: calls.usersSearch,
    state: { __TSR_index: 4 },
  }),
  useElementScrollRestoration: () => undefined,
  Link: ({
    to,
    params,
    search,
    state: _state,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string
    params?: Record<string, string>
    search?: Record<string, unknown>
    state?: unknown
  }) => {
    const path = to.replace(
      /\$([A-Za-z]+)/g,
      (_, key: string) => params?.[key] ?? key,
    )
    const query = new URLSearchParams(
      Object.entries(search ?? {})
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, String(value)]),
    )
    return <a href={`${path}${query.size ? `?${query}` : ''}`} {...props} />
  },
}))

function mount(page: 'users' | 'detail') {
  render(
    <QueryClientProvider client={new QueryClient()}>
      {page === 'users' ? (
        <CompanyAttendancePage />
      ) : (
        <CompanyAttendanceUserPage />
      )}
    </QueryClientProvider>,
  )
}
function linkSearch(name: string) {
  const href = screen.getByRole('link', { name }).getAttribute('href')
  return new URL(href ?? '', 'http://localhost').searchParams
}
beforeEach(() => {
  vi.clearAllMocks()
  calls.roles = ['admin']
  calls.userId = 'worker'
  calls.permissionOverrides = { allow: [], deny: [] }
  calls.detailSearch = {}
  calls.usersSearch = { page: 2, q: 'ანა', sort: 'name-asc' }
  calls.hours.mockResolvedValue({
    ok: true,
    value: {
      month: '2026-11',
      total: 0,
      pageSize: 50,
      absences: [],
      rows: [],
      totals: {
        records: 0,
        days: 0,
        seconds: 0,
        approvedOutsideSeconds: 0,
        open: 0,
        pending: 0,
        rejected: 0,
      },
    },
  })
  calls.users.mockResolvedValue({
    ok: true,
    value: {
      items: [
        {
          userId: 'worker',
          name: 'ანა',
          username: 'worker-1',
          state: 'active',
          jobTitle: 'ოპერატორი',
          salaryKind: 'monthly',
          attendanceStatus: 'working',
          autoClosed: false,
          autoClosedPending: false,
          clockBlocked: false,
          needsCheck: false,
          remoteWorkday: false,
          businessTrip: null,
          gpsZone: null,
          premium: null,
          dayCheckIn: '2026-11-17T06:30:00.000Z',
          dayCheckOut: null,
          dayWorkedSeconds: 3600,
          daySessionCount: 1,
        },
      ],
      date: '2026-11-17',
      today: '2026-11-17',
      companyTimezone: 'Asia/Tbilisi',
      total: 41,
      page: 2,
      pageSize: 20,
    },
  })
  const row = {
    id: 'one',
    date: '2026-11-05',
    timezone: 'Asia/Tbilisi',
    startedAt: '2026-11-05T06:00:00Z',
    endedAt: '2026-11-05T07:00:00Z',
    expectedStartAt: '2026-11-05T06:00:00Z',
    expectedEndAt: '2026-11-05T15:00:00Z',
    reviewState: 'pending',
  }
  calls.detail.mockResolvedValue({
    ok: true,
    value: {
      subject: {
        userId: 'worker',
        employeeId: 'employee',
        name: 'ანა',
        code: 'worker-1',
        jobTitle: 'ოპერატორი',
        image: null,
      },
      date: '2026-11-05',
      today: '2026-11-05',
      companyTimezone: 'Asia/Tbilisi',
      serverNow: '2026-11-05T10:00:00Z',
      absences: [],
      sessions: [
        row,
        {
          ...row,
          id: 'two',
          startedAt: '2026-11-05T08:00:00Z',
          endedAt: '2026-11-05T09:00:00Z',
        },
      ],
    },
  })
})
describe('company attendance navigation', () => {
  it('opens the dynamic employee route from non-link row content', async () => {
    const user = userEvent.setup()
    mount('users')
    await user.click(await screen.findByText('@worker-1'))
    expect(calls.navigate).toHaveBeenCalledExactlyOnceWith({
      to: '/manage/attendance/$userId',
      params: { userId: 'worker' },
      state: { listOrigin: { search: calls.usersSearch, index: 4 } },
    })
  })
  it('preserves modified clicks, text selection and the native employee link', async () => {
    mount('users')
    const cell = await screen.findByText('@worker-1')
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
      fireEvent.click(cell, { [modifier]: true })
    }
    fireEvent.click(cell, { button: 1 })
    const selection = vi
      .spyOn(window, 'getSelection')
      .mockReturnValue({ toString: () => 'worker' } as Selection)
    fireEvent.click(cell)
    selection.mockRestore()
    const link = screen.getByRole('link', { name: 'ანა' })
    expect(link).toHaveAttribute('href', '/manage/attendance/worker')
    link.addEventListener('click', (event) => event.preventDefault(), {
      once: true,
    })
    fireEvent.click(link)
    expect(calls.navigate).not.toHaveBeenCalled()
  })
  it.each(['admin', 'supervisor'] as const)(
    'omits the rules shortcut from attendance for %s',
    async (role) => {
      calls.roles = [role]
      mount('users')
      await screen.findByRole('table')
      expect(
        screen.queryByRole('link', { name: 'დასწრების წესები' }),
      ).not.toBeInTheDocument()
    },
  )
  it('preserves summary-only access and old timesheet bookmarks without a second tab', async () => {
    calls.detailSearch = {
      date: '2026-11-04',
      view: 'timesheet',
      month: '2026-11',
      hoursPage: 0,
      hoursSort: 'seconds-desc',
      hoursStatus: 'approved',
    }
    calls.detail.mockResolvedValue({
      ok: true,
      value: {
        subject: { userId: 'worker', name: 'ანა' },
        date: '2026-11-01',
        endDate: '2026-11-30',
        today: '2026-11-05',
        companyTimezone: 'Asia/Tbilisi',
        serverNow: '2026-11-05T10:00:00Z',
        absences: [],
        sessions: [],
        canReadAttendance: false,
        canReadTimesheets: true,
      },
    })
    mount('detail')
    expect(
      await screen.findByRole('heading', {
        name: 'შესაბამისი ჩანაწერები ვერ მოიძებნა',
      }),
    ).toBeVisible()
    expect(calls.hours).toHaveBeenCalledWith({
      data: {
        userId: 'worker',
        month: '2026-11',
        page: 0,
        sort: 'seconds-desc',
        status: 'approved',
      },
    })
    expect(calls.detail).toHaveBeenCalledWith({
      data: { userId: 'worker', date: '2026-11-01', period: 'month' },
    })
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'დასწრების ისტორია' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'დასწრების აღრიცხვა' }),
    ).not.toBeInTheDocument()
  })
  it('shows a month and its totals in the same attendance workspace', async () => {
    calls.detailSearch = { period: 'month', date: '2026-11-15' }
    calls.detail.mockResolvedValue({
      ok: true,
      value: {
        subject: { userId: 'worker', name: 'ანა' },
        date: '2026-11-01',
        endDate: '2026-11-30',
        today: '2026-11-17',
        companyTimezone: 'Asia/Tbilisi',
        serverNow: '2026-11-17T10:00:00Z',
        absences: [],
        sessions: [],
        canReadAttendance: true,
        canReadTimesheets: true,
      },
    })
    mount('detail')
    const activity = await screen.findByRole('list', {
      name: 'თვის დასწრების მიმოხილვა',
    })
    const days = within(activity).getAllByRole('listitem')
    expect(days).toHaveLength(30)
    expect(days[0]).toHaveClass('xl:first:col-start-7')
    expect(days[0].querySelector('time')).toHaveAttribute(
      'datetime',
      '2026-11-01',
    )
    expect(days[1].querySelector('time')).toHaveAttribute(
      'datetime',
      '2026-11-02',
    )
    expect(screen.getByRole('tab', { name: 'თვე' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(
      screen.getByRole('button', { name: 'სამუშაო თვის არჩევა' }),
    ).toHaveTextContent('ნოე 2026')
    expect(calls.detail).toHaveBeenCalledWith({
      data: { userId: 'worker', date: '2026-11-15', period: 'month' },
    })
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'წინა თვე' }))
    expect(calls.navigate).toHaveBeenCalledWith({
      search: { period: 'month', view: undefined, date: '2026-10-01' },
      state: true,
    })
  })
  it('lists empty accounts, opens the dynamic user URL and preserves URL search and sort when paginating', async () => {
    mount('users')
    expect(
      await screen.findByRole('link', { name: 'სესიების ნახვა: ანა' }),
    ).toHaveAttribute('href', '/manage/attendance/worker')
    expect(
      screen.queryByRole('columnheader', { name: 'თანამდებობა' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'შემოსვლა' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'გასვლა' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'აღრიცხული დრო' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('columnheader', { name: 'ანგარიშის სტატუსი' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('ოპერატორი')).toBeInTheDocument()
    expect(screen.getByText('სამუშაოზეა')).toBeInTheDocument()
    expect(screen.getByText('10:30').closest('time')).toHaveAttribute(
      'datetime',
      '2026-11-17T06:30:00.000Z',
    )
    expect(screen.getByText('მიმდინარე')).toBeInTheDocument()
    expect(screen.getByText('01:00:00')).toBeInTheDocument()
    expect(
      screen.queryByRole('columnheader', { name: 'სესიები' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'დასწრების წესები' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(calls.users).toHaveBeenCalledWith({
      data: { page: 2, pageSize: 20, q: 'ანა', sort: 'name-asc' },
    })
    expect(screen.getByRole('navigation', { name: 'გვერდები' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'გვერდი 2' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(linkSearch('შემდეგი გვერდი').get('page')).toBe('3')
    expect(linkSearch('შემდეგი გვერდი').get('q')).toBe('ანა')
    expect(linkSearch('შემდეგი გვერდი').get('sort')).toBe('name-asc')
    expect(linkSearch('თანამშრომელი').get('sort')).toBe('name-desc')
    expect(linkSearch('თანამშრომელი').get('page')).toBe('1')
    expect(
      screen.queryByRole('columnheader', { name: 'მომხმარებლის სახელი' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('@worker-1')).toBeInTheDocument()
  })
  it('validates search and resets pagination for a new query', async () => {
    const user = userEvent.setup()
    mount('users')
    await screen.findByRole('table')
    const input = screen.getByLabelText('თანამშრომლის ძიება')
    await user.clear(input)
    await user.type(input, 'ბექა')
    await user.keyboard('{Enter}')
    expect(calls.navigate).toHaveBeenCalledWith({
      search: { page: 1, q: 'ბექა', state: undefined, sort: 'name-asc' },
      replace: false,
    })
    calls.navigate.mockClear()
    await user.clear(input)
    await user.type(input, 'ა'.repeat(101))
    await user.keyboard('{Enter}')
    expect(
      await screen.findByText('ძიება მაქსიმუმ 100 სიმბოლოს უნდა შეიცავდეს.'),
    ).toBeVisible()
    expect(calls.navigate).not.toHaveBeenCalled()
  })
  it('shows a full week in one table and navigates complete weeks through URL state', async () => {
    const user = userEvent.setup()
    mount('detail')
    expect(await screen.findByRole('heading', { name: 'ანა' })).toBeVisible()
    expect(screen.getAllByRole('table')).toHaveLength(1)
    expect(
      screen.getByRole('button', { name: 'სამუშაო კვირის არჩევა' }),
    ).toHaveTextContent('2 ნოე 2026 - 8 ნოე 2026')
    expect(screen.getByRole('button', { name: 'შემდეგი კვირა' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'მიმდინარე კვირა' }),
    ).toBeDisabled()
    expect(calls.detail).toHaveBeenCalledWith({
      data: { userId: 'worker', period: 'week' },
    })
    expect(
      screen.queryByRole('link', { name: 'ჯერ ძველი' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('navigation', { name: 'გვერდები' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'წინა კვირა' }))
    expect(calls.navigate).toHaveBeenCalledWith({
      search: { date: '2026-10-26', period: 'week', view: undefined },
      state: true,
    })
  })
  it('picks a month by name and stores its first day in the URL', async () => {
    const user = userEvent.setup()
    calls.detailSearch = { period: 'month', date: '2026-11-01' }
    calls.detail.mockResolvedValue({
      ok: true,
      value: {
        subject: { userId: 'worker', name: 'ანა' },
        date: '2026-11-01',
        endDate: '2026-11-30',
        today: '2026-11-17',
        companyTimezone: 'Asia/Tbilisi',
        serverNow: '2026-11-17T10:00:00Z',
        absences: [],
        sessions: [],
        canReadAttendance: true,
        canReadTimesheets: true,
      },
    })
    mount('detail')
    await user.click(
      await screen.findByRole('button', { name: 'სამუშაო თვის არჩევა' }),
    )
    expect(screen.queryByRole('grid')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'ნოემბერი 2026' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('button', { name: 'დეკემბერი 2026' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'შემდეგი წელი' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'სექტემბერი 2026' }))
    await waitFor(() =>
      expect(calls.navigate).toHaveBeenLastCalledWith({
        search: { period: 'month', view: undefined, date: '2026-09-01' },
        state: true,
      }),
    )
  })
  it('picks a whole week from the calendar and stores its Monday in the URL', async () => {
    const user = userEvent.setup()
    mount('detail')
    await user.click(
      await screen.findByRole('button', { name: 'სამუშაო კვირის არჩევა' }),
    )
    const selected = within(screen.getByRole('grid')).getAllByRole('gridcell', {
      selected: true,
    })
    expect(selected.map((cell) => cell.dataset.day)).toEqual([
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
      '2026-11-08',
    ])
    await user.click(screen.getByRole('button', { name: 'წინა თვე' }))
    await user.click(
      screen.getByRole('button', { name: 'ოთხშაბათი, 21 ოქტომბერი 2026' }),
    )
    await waitFor(() =>
      expect(calls.navigate).toHaveBeenLastCalledWith({
        search: { date: '2026-10-19', period: 'week', view: undefined },
        state: true,
      }),
    )
  })
  it('marks days whose sessions wait for review on the activity cards', async () => {
    const session = {
      timezone: 'Asia/Tbilisi',
      expectedStartAt: '2026-11-03T06:00:00Z',
      expectedEndAt: '2026-11-03T15:00:00Z',
      maxOpenHours: 16,
      autoClosedAt: null,
      reviewState: 'pending',
    }
    calls.detail.mockResolvedValue({
      ok: true,
      value: {
        subject: { userId: 'worker', name: 'ანა' },
        date: '2026-11-05',
        endDate: '2026-11-08',
        today: '2026-11-05',
        companyTimezone: 'Asia/Tbilisi',
        serverNow: '2026-11-05T10:00:00Z',
        canReadAttendance: true,
        canReadTimesheets: true,
        absences: [],
        sessions: [
          {
            ...session,
            id: 'auto-pending',
            date: '2026-11-03',
            startedAt: '2026-11-03T06:00:00Z',
            endedAt: '2026-11-03T22:00:00Z',
            autoClosedAt: '2026-11-03T22:00:00Z',
          },
          {
            ...session,
            id: 'auto-approved',
            date: '2026-11-04',
            startedAt: '2026-11-04T06:00:00Z',
            endedAt: '2026-11-04T22:00:00Z',
            autoClosedAt: '2026-11-04T22:00:00Z',
            reviewState: 'approved',
          },
          {
            ...session,
            id: 'ordinary',
            date: '2026-11-05',
            // Inside its own day's schedule, so the outside-schedule check does not flag it.
            expectedStartAt: '2026-11-05T06:00:00Z',
            expectedEndAt: '2026-11-05T15:00:00Z',
            startedAt: '2026-11-05T06:00:00Z',
            endedAt: '2026-11-05T07:00:00Z',
          },
        ],
      },
    })
    mount('detail')
    const activity = await screen.findByRole('list', {
      name: 'კვირის დასწრების მიმოხილვა',
    })
    const flagged = within(activity).getAllByText('გადასამოწმებელია')
    expect(flagged).toHaveLength(1)
    expect(flagged[0].closest('li')?.querySelector('time')).toHaveAttribute(
      'datetime',
      '2026-11-03',
    )
  })
  it('opens the attendance record sheet from a day card actions menu', async () => {
    const user = userEvent.setup()
    calls.history.mockResolvedValue({
      ok: true,
      value: { items: [], hasMore: false },
    })
    const session = {
      id: 'morning',
      date: '2026-11-04',
      workDate: '2026-11-04',
      timezone: 'Asia/Tbilisi',
      employeeId: 'employee',
      employeeName: 'ანა',
      startedAt: '2026-11-04T06:00:00Z',
      endedAt: '2026-11-04T09:00:00Z',
      expectedStartAt: '2026-11-04T06:00:00Z',
      expectedEndAt: '2026-11-04T15:00:00Z',
      maxOpenHours: 16,
      lateStartGraceMinutes: 15,
      earlyStartGraceMinutes: 5,
      revision: 1,
      reviewState: 'pending',
      approvedOutsideSeconds: 0,
      originalStartedAt: null,
      originalEndedAt: null,
      autoClosedAt: null,
      scheduleClosedAt: null,
      canReview: true,
      canCorrect: true,
    }
    calls.detail.mockResolvedValue({
      ok: true,
      value: {
        subject: { userId: 'worker', name: 'ანა' },
        date: '2026-11-05',
        endDate: '2026-11-08',
        today: '2026-11-05',
        companyTimezone: 'Asia/Tbilisi',
        serverNow: '2026-11-05T10:00:00Z',
        canReadAttendance: true,
        canReadTimesheets: true,
        absences: [],
        sessions: [
          session,
          {
            ...session,
            id: 'afternoon',
            startedAt: '2026-11-04T10:00:00Z',
            endedAt: '2026-11-04T15:00:00Z',
          },
        ],
      },
    })
    mount('detail')
    expect(
      await screen.findByRole('button', { name: '4 ნოემბერი: მოქმედებები' }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: '5 ნოემბერი: მოქმედებები' }),
    ).not.toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: '4 ნოემბერი: მოქმედებები' }),
    )
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'რედაქტირება · 10:00 - 13:00',
      'რედაქტირება · 14:00 - 19:00',
    ])
    await user.click(items[1])
    const sheet = await screen.findByRole('dialog', {
      name: 'დასწრების ჩანაწერი',
    })
    expect(within(sheet).getByText('ანა · 4 ნოემბერი, 2026')).toBeVisible()
    expect(within(sheet).getByLabelText(/^დაწყება/)).toHaveValue('14:00')
  })
  it('does not imply absence when the selected day has no sessions', async () => {
    calls.detail.mockResolvedValue({
      ok: true,
      value: {
        subject: { userId: 'worker', name: 'ანა' },
        date: '2026-11-04',
        today: '2026-11-05',
        companyTimezone: 'Asia/Tbilisi',
        serverNow: '2026-11-05T10:00:00Z',
        absences: [],
        sessions: [],
      },
    })
    mount('detail')
    expect(
      await screen.findByText('არჩეულ პერიოდში დასწრების ჩანაწერები არ არის.'),
    ).toBeVisible()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'სამუშაო კვირის არჩევა' }),
    ).toHaveTextContent('2 ნოე 2026 - 8 ნოე 2026')
  })
})

it.each([
  ['working', 'სამუშაოზეა', 'active'],
  ['recorded', 'სამუშაო დაასრულა', 'inactive'],
  ['not-recorded', 'არ დაუწყია მუშაობა', 'inactive'],
  ['unavailable', 'წვდომა შეზღუდულია', null],
] as const)(
  'shows %s without inventing absence or a check-in and renders the avatar status dot',
  (attendanceStatus, label, expectedDot) => {
    const { container } = render(
      <CompanyAttendanceUsersTable
        items={[
          {
            userId: 'worker',
            name: 'ანა',
            username: 'worker',
            state: 'active',
            jobTitle: null,
            salaryKind: null,
            attendanceStatus,
            autoClosed: false,
            autoClosedPending: false,
            clockBlocked: false,
            needsCheck: false,
            remoteWorkday: false,
            businessTrip: null,
            gpsZone: null,
            premium: null,
            dayCheckIn: null,
            dayCheckOut: null,
            dayWorkedSeconds: null,
            daySessionCount: 0,
          },
        ]}
        timezone="Asia/Tbilisi"
        search={{ page: 1, sort: 'name-asc' }}
      />,
    )
    expect(screen.getAllByRole('cell', { name: label }).length).toBeGreaterThan(
      0,
    )
    const dot = container.querySelector('[data-slot="avatar-badge"]')
    if (expectedDot === null) {
      expect(dot).toBeNull()
    } else {
      expect(dot).toHaveAttribute('data-attendance-dot', expectedDot)
      expect(dot).toHaveClass(
        'top-0',
        'right-0',
        expectedDot === 'active' ? 'bg-emerald-500' : 'bg-muted-foreground/50',
      )
    }
    expect(screen.queryByText('დისტანციურად')).not.toBeInTheDocument()
    expect(document.querySelector('time')).not.toBeInTheDocument()
    expect(screen.queryByText('არ გამოცხადდა')).not.toBeInTheDocument()
  },
)

it('filters by attendance status, changes page size across 10-50, and resets to page 1', async () => {
  const user = userEvent.setup()
  calls.usersSearch = { page: 2, q: 'ანა', sort: 'name-asc', pageSize: 30 }
  mount('users')
  await screen.findByRole('table')

  expect(calls.users).toHaveBeenCalledWith({
    data: { page: 2, pageSize: 30, q: 'ანა', sort: 'name-asc' },
  })
  expect(linkSearch('წინა გვერდი').get('pageSize')).toBe('30')

  expect(
    screen.queryByRole('combobox', { name: 'ანგარიშის სტატუსი' }),
  ).not.toBeInTheDocument()
  await user.click(screen.getByRole('combobox', { name: 'დასწრების სტატუსი' }))
  await user.click(
    await screen.findByRole('option', { name: 'არ დაუწყია მუშაობა' }),
  )
  const attendanceUpdater = calls.navigate.mock.calls.at(-1)?.[0]?.search
  expect(typeof attendanceUpdater).toBe('function')
  expect(attendanceUpdater(calls.usersSearch)).toEqual({
    page: 1,
    q: 'ანა',
    sort: 'name-asc',
    pageSize: 30,
    attendance: 'not-recorded',
  })

  await user.click(screen.getByRole('combobox', { name: 'გვერდზე:' }))
  for (const size of ['10', '20', '30', '40', '50']) {
    expect(await screen.findByRole('option', { name: size })).toBeVisible()
  }
  await user.click(screen.getByRole('option', { name: '50' }))
  const pageSizeUpdater = calls.navigate.mock.calls.at(-1)?.[0]?.search
  expect(typeof pageSizeUpdater).toBe('function')
  expect(pageSizeUpdater(calls.usersSearch)).toEqual({
    page: 1,
    q: 'ანა',
    sort: 'name-asc',
    pageSize: 50,
  })
})

it('validates allowed attendance page sizes and defaults to 20', () => {
  expect(companyAttendanceListSchema.parse({}).pageSize).toBe(20)
  for (const size of [10, 20, 30, 40, 50]) {
    expect(companyAttendanceListSchema.parse({ pageSize: size }).pageSize).toBe(
      size,
    )
  }
  expect(companyAttendanceListSchema.safeParse({ pageSize: 25 }).success).toBe(
    false,
  )
  expect(
    companyAttendanceListSchema.safeParse({ attendance: 'not-recorded' })
      .success,
  ).toBe(true)
  // Removed filters are rejected by the server but dropped from old bookmarked URLs.
  for (const removed of ['inactive', 'auto-closed']) {
    expect(
      companyAttendanceListSchema.safeParse({ attendance: removed }).success,
    ).toBe(false)
    expect(
      companyAttendanceSearchSchema.parse({ attendance: removed }).attendance,
    ).toBeUndefined()
  }
  expect(
    companyAttendanceListSchema.safeParse({ attendance: 'bogus' }).success,
  ).toBe(false)
  expect(
    companyAttendanceListSchema.parse({ sort: 'attendance-desc' }).sort,
  ).toBe('attendance-desc')
  expect(
    companyAttendanceListSchema.parse({ sort: 'attendance-asc' }).sort,
  ).toBe('attendance-asc')
  expect(
    companyAttendanceListSchema.safeParse({ sort: 'attendance-invalid' })
      .success,
  ).toBe(false)
})

it('sorts clocked-in and clocked-out employees from the toolbar and table header', async () => {
  const user = userEvent.setup()
  calls.usersSearch = { page: 2, sort: 'name-asc' }
  mount('users')
  await screen.findByRole('table')

  expect(linkSearch('დღევანდელი დასწრება').get('sort')).toBe('attendance-desc')
  expect(linkSearch('დღევანდელი დასწრება').get('page')).toBe('1')
  expect(
    screen.getByRole('columnheader', { name: 'დღევანდელი დასწრება' }),
  ).not.toHaveAttribute('aria-sort')

  await user.click(screen.getByRole('combobox', { name: 'დალაგება' }))
  await user.click(
    await screen.findByRole('option', { name: 'ჯერ სამუშაოზე მყოფები' }),
  )
  const sortUpdater = calls.navigate.mock.calls.at(-1)?.[0]?.search
  expect(typeof sortUpdater).toBe('function')
  expect(sortUpdater(calls.usersSearch)).toEqual({
    page: 1,
    sort: 'attendance-desc',
  })

  calls.usersSearch = { page: 1, sort: 'attendance-desc' }
  render(
    <CompanyAttendanceUsersTable
      items={[
        {
          userId: 'worker',
          name: 'ანა',
          username: 'worker',
          state: 'active',
          jobTitle: null,
          salaryKind: null,
          attendanceStatus: 'working',
          autoClosed: false,
          autoClosedPending: false,
          clockBlocked: false,
          needsCheck: false,
          remoteWorkday: false,
          businessTrip: null,
          gpsZone: null,
          premium: null,
          dayCheckIn: null,
          dayCheckOut: null,
          dayWorkedSeconds: null,
          daySessionCount: 0,
        },
      ]}
      timezone="Asia/Tbilisi"
      search={{ page: 1, sort: 'attendance-desc' }}
    />,
  )
  const headers = screen.getAllByRole('columnheader', {
    name: 'დღევანდელი დასწრება',
  })
  expect(headers.at(-1)).toHaveAttribute('aria-sort', 'descending')
  const toggleHref = within(headers.at(-1)!)
    .getByRole('link', { name: 'დღევანდელი დასწრება' })
    .getAttribute('href')
  expect(
    new URL(toggleHref ?? '', 'http://localhost').searchParams.get('sort'),
  ).toBe('attendance-asc')
})

it.each([true, false])(
  'shows the remote badge beside today’s attendance status when remoteWorkday is %s',
  (remoteWorkday) => {
    render(
      <CompanyAttendanceUsersTable
        items={[
          {
            userId: 'worker',
            name: 'ანა',
            username: 'worker',
            state: 'active',
            jobTitle: null,
            salaryKind: 'hourly',
            attendanceStatus: 'working',
            autoClosed: false,
            autoClosedPending: false,
            clockBlocked: false,
            needsCheck: false,
            remoteWorkday,
            businessTrip: null,
            gpsZone: null,
            premium: null,
            dayCheckIn: null,
            dayCheckOut: null,
            dayWorkedSeconds: null,
            daySessionCount: 0,
          },
        ]}
        timezone="Asia/Tbilisi"
        search={{ page: 1, sort: 'name-asc' }}
      />,
    )
    expect(screen.getByText('საათობრივი')).toBeInTheDocument()
    const status = screen.getByText('სამუშაოზეა')
    if (remoteWorkday)
      expect(status.nextElementSibling).toHaveTextContent('დისტანციურად')
    else expect(screen.queryByText('დისტანციურად')).not.toBeInTheDocument()
  },
)

it('shows live GPS zone presence with its job and entry time for an employee who has not clocked in', () => {
  render(
    <CompanyAttendanceUsersTable
      items={[
        {
          userId: 'field-worker',
          name: 'ნიკა',
          username: 'nika',
          state: 'active',
          jobTitle: null,
          salaryKind: 'hourly',
          attendanceStatus: 'not-recorded',
          autoClosed: false,
          autoClosedPending: false,
          clockBlocked: false,
          needsCheck: false,
          remoteWorkday: false,
          businessTrip: null,
          gpsZone: {
            jobTitle: 'ვაკის ობიექტი',
            enteredAt: '2026-11-17T05:15:00.000Z',
          },
          premium: null,
          dayCheckIn: null,
          dayCheckOut: null,
          dayWorkedSeconds: null,
          daySessionCount: 0,
        },
        {
          userId: 'office-worker',
          name: 'ანა',
          username: 'ana',
          state: 'active',
          jobTitle: null,
          salaryKind: 'monthly',
          attendanceStatus: 'not-recorded',
          autoClosed: false,
          autoClosedPending: false,
          clockBlocked: false,
          needsCheck: false,
          remoteWorkday: false,
          businessTrip: null,
          gpsZone: null,
          premium: null,
          dayCheckIn: null,
          dayCheckOut: null,
          dayWorkedSeconds: null,
          daySessionCount: 0,
        },
      ]}
      timezone="Asia/Tbilisi"
      search={{ page: 1, sort: 'name-asc' }}
    />,
  )
  const [field, office] = screen.getAllByRole('row').slice(1)
  expect(within(field).getByText('არ დაუწყია მუშაობა')).toBeInTheDocument()
  expect(within(field).getByText('GPS ზონაში')).toBeInTheDocument()
  expect(within(field).getByText('ვაკის ობიექტი')).toBeInTheDocument()
  expect(within(field).getByText('09:15-დან')).toHaveAttribute(
    'datetime',
    '2026-11-17T05:15:00.000Z',
  )
  expect(within(office).queryByText('GPS ზონაში')).not.toBeInTheDocument()
})

it('shows a trip day as a trip instead of a missing record, and beside a session on a trip day', () => {
  const account = {
    state: 'active',
    jobTitle: null,
    salaryKind: 'hourly',
    autoClosed: false,
    autoClosedPending: false,
    clockBlocked: false,
    needsCheck: false,
    remoteWorkday: false,
    gpsZone: null,
    premium: null,
    dayWorkedSeconds: null,
    businessTrip: {
      title: 'ბათუმის ობიექტი',
      startDate: '2026-11-16',
      endDate: '2026-11-18',
    },
  } as const
  render(
    <CompanyAttendanceUsersTable
      items={[
        {
          ...account,
          userId: 'traveler',
          name: 'ნიკა',
          username: 'nika',
          attendanceStatus: 'not-recorded',
          dayCheckIn: null,
          dayCheckOut: null,
          daySessionCount: 0,
        },
        {
          ...account,
          userId: 'early',
          name: 'ანა',
          username: 'ana',
          attendanceStatus: 'recorded',
          dayCheckIn: '2026-11-17T05:00:00.000Z',
          dayCheckOut: '2026-11-17T06:00:00.000Z',
          daySessionCount: 1,
        },
      ]}
      timezone="Asia/Tbilisi"
      search={{ page: 1, sort: 'name-asc' }}
    />,
  )
  const [traveler, early] = screen.getAllByRole('row').slice(1)
  expect(within(traveler).getByText('მივლინება')).toHaveAttribute(
    'title',
    expect.stringContaining('ბათუმის ობიექტი'),
  )
  expect(
    within(traveler).queryByText('არ დაუწყია მუშაობა'),
  ).not.toBeInTheDocument()
  expect(within(early).getByText('მივლინება')).toBeInTheDocument()
  expect(within(early).getByText('სამუშაო დაასრულა')).toBeInTheDocument()
})

it('marks trip days in the employee week instead of showing no record', async () => {
  const base = await calls.detail()
  calls.detail.mockResolvedValue({
    ...base,
    value: {
      ...base.value,
      businessTrips: [
        {
          title: 'ბათუმის ობიექტი',
          startDate: '2026-11-04',
          endDate: '2026-11-06',
        },
      ],
    },
  })
  mount('detail')
  const days = within(
    await screen.findByRole('list', { name: 'კვირის დასწრების მიმოხილვა' }),
  ).getAllByRole('listitem')
  // Monday 2 November is the first day of the week.
  expect(days[1]).toHaveTextContent('ჩანაწერი არ არის')
  expect(days[2]).toHaveTextContent('მივლინება')
  expect(days[2]).toHaveTextContent('ბათუმის ობიექტი')
  expect(days[2]).not.toHaveTextContent('ჩანაწერი არ არის')
  // Thursday has two sessions on the trip: the time stays and the trip is named beside it.
  expect(days[3]).toHaveTextContent('02:00:00')
  expect(days[3]).toHaveTextContent('მივლინება: ბათუმის ობიექტი')
  expect(days[4]).toHaveTextContent('მივლინება')
  expect(days[5]).toHaveTextContent('ჩანაწერი არ არის')
})

it('names an approved unpaid day off in the week and lists requests in the history', async () => {
  const base = await calls.detail()
  const request = {
    id: 'approved',
    kind: 'unpaid_day_off',
    startDate: '2026-11-04',
    endDate: '2026-11-04',
    status: 'approved',
  }
  calls.detail.mockResolvedValue({
    ...base,
    value: {
      ...base.value,
      absences: [
        request,
        {
          ...request,
          id: 'pending',
          startDate: '2026-11-07',
          endDate: '2026-11-07',
          status: 'pending',
        },
      ],
    },
  })
  mount('detail')
  const days = within(
    await screen.findByRole('list', { name: 'კვირის დასწრების მიმოხილვა' }),
  ).getAllByRole('listitem')
  expect(days[2]).toHaveTextContent('უხელფასო Day off')
  expect(days[2]).not.toHaveTextContent('ჩანაწერი არ არის')
  // A request still waiting for a decision does not excuse the day yet.
  expect(days[5]).toHaveTextContent('ჩანაწერი არ არის')
  const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
  expect(rows[0]).toHaveTextContent('7 ნოეუხელფასო Day offმოლოდინში')
  expect(rows.at(-1)).toHaveTextContent('4 ნოეუხელფასო Day offდამტკიცებული')
})

it('shows the employee profile and derives weekly summaries without counting a second check-in as a late day', async () => {
  mount('detail')
  await screen.findByRole('heading', { name: 'ანა', level: 1 })
  expect(screen.getByText('ოპერატორი')).toBeInTheDocument()
  expect(screen.getByText('@worker-1')).toBeInTheDocument()
  expect(
    screen.getByText('აღრიცხული დრო', { selector: 'dt' }).nextElementSibling,
  ).toHaveTextContent('02:00:00')
  expect(
    screen.getByText('დღეები ჩანაწერით').nextElementSibling,
  ).toHaveTextContent('1')
  expect(
    screen.getByText('გვიან დაწყებული დღეები').nextElementSibling,
  ).toHaveTextContent('0')
  const days = within(
    screen.getByRole('list', { name: 'კვირის დასწრების მიმოხილვა' }),
  ).getAllByRole('listitem')
  expect(days).toHaveLength(7)
  expect(screen.queryByText('არ გამოცხადდა')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('textbox', {
      name: 'თანამშრომლის ნაცვლად მოქმედების მიზეზი',
    }),
  ).not.toBeInTheDocument()
})

it.each([
  ['admin', true],
  ['supervisor', false],
] as const)(
  'shows manual session time intact alongside clickable GPS zone visits (%s, payroll link %s)',
  async (role, linksToPayroll) => {
    calls.roles = [role]
    calls.detail.mockResolvedValue({
      ok: true,
      value: {
        subject: {
          userId: 'worker',
          name: 'ანა',
          code: 'worker-1',
          employeeId: 'e1',
          jobTitle: 'ტექნიკოსი',
          image: null,
          assigned: false,
        },
        serverNow: '2026-11-21T16:00:00.000Z',
        date: '2026-11-16',
        endDate: '2026-11-22',
        today: '2026-11-21',
        companyTimezone: 'Asia/Tbilisi',
        canReadAttendance: true,
        canReadTimesheets: true,
        gpsVisits: [
          {
            visitId: 'visit-1',
            jobId: '019a365d-37cc-7a5c-bfe1-1e0752235b68',
            jobTitle: 'გლდანის სარეკლამო მონტაჟი',
            workDate: '2026-11-21',
            timezone: 'Asia/Tbilisi',
            confirmedEntryAt: '2026-11-21T07:00:00.000Z',
            confirmedExitAt: '2026-11-21T09:00:00.000Z',
            onSiteSeconds: 7200,
            visitStatus: 'completed',
            note: null,
          },
        ],
        absences: [],
        sessions: [
          {
            id: 's-manual-1',
            manuallyRecorded: false,
            startedBy: 'ანა',
            endedBy: 'ანა',
            date: '2026-11-21',
            workDate: '2026-11-21',
            timezone: 'Asia/Tbilisi',
            startedAt: '2026-11-21T05:00:00.000Z',
            endedAt: '2026-11-21T14:00:00.000Z',
            expectedStartAt: '2026-11-21T06:00:00.000Z',
            expectedEndAt: '2026-11-21T15:00:00.000Z',
            reviewState: 'approved',
            approvedOutsideSeconds: 0,
            employeeId: 'e1',
            employeeName: 'ანა',
            revision: 1,
            maxOpenHours: 16,
            originalStartedAt: '2026-11-21T05:00:00.000Z',
            originalEndedAt: '2026-11-21T14:00:00.000Z',
            autoClosedAt: null,
            isFirstOfDay: true,
            isLastOfDay: true,
            canReview: false,
            canCorrect: false,
          },
        ],
      },
    })

    mount('detail')
    await screen.findByRole('heading', { name: 'ანა', level: 1 })
    // Manual 9h session stays intact in the attendance table
    const table = screen.getByRole('table')
    expect(within(table).getByText('09:00:00')).toBeInTheDocument()
    // Clickable GPS zone time is shown on the session row and opens job/date/time details
    const gpsTrigger = within(table).getByRole('button', {
      name: /GPS 02:00:00/,
    })
    fireEvent.click(gpsTrigger)
    expect(
      await screen.findByText('გლდანის სარეკლამო მონტაჟი'),
    ).toBeInTheDocument()
    expect(screen.getByText(/11:00 - 13:00/)).toBeInTheDocument()
    expect(screen.getByText('დასრულებული GPS ვიზიტი')).toBeInTheDocument()
    // Only those who may decide GPS pay get a link to the employee's payroll sheet on that day.
    const payrollLink = screen.queryByRole('link', {
      name: 'ხელფასში გადამოწმება',
    })
    if (linksToPayroll) {
      expect(payrollLink).toHaveAttribute(
        'href',
        '/manage/payroll/monthly?month=2026-11&details=true&employee=worker&date=2026-11-21',
      )
    } else {
      expect(payrollLink).toBeNull()
    }
  },
)

it('validates date and business trip directory filters in companyAttendanceListSchema', () => {
  expect(
    companyAttendanceListSchema.parse({
      date: '2026-11-15',
      attendance: 'business-trip',
    }),
  ).toMatchObject({
    date: '2026-11-15',
    attendance: 'business-trip',
    page: 1,
  })
  expect(
    companyAttendanceListSchema.safeParse({ date: '2026-99-99' }).success,
  ).toBe(false)
  expect(
    companyAttendanceListSchema.safeParse({ date: '1999-12-31' }).success,
  ).toBe(false)
})

it('filters directory attendance by calendar day and business trip status', async () => {
  const user = userEvent.setup()
  calls.usersSearch = { page: 2, q: 'ანა', sort: 'name-asc' }
  mount('users')
  await screen.findByRole('table')

  const dayTrigger = screen.getByRole('button', { name: 'დღის ფილტრი' })
  expect(dayTrigger).toHaveTextContent('დღეს')
  await user.click(dayTrigger)
  await user.click(
    await screen.findByRole('button', { name: 'შაბათი, 14 ნოემბერი 2026' }),
  )
  const dayUpdater = calls.navigate.mock.calls.at(-1)?.[0]?.search
  expect(typeof dayUpdater).toBe('function')
  expect(dayUpdater(calls.usersSearch)).toEqual({
    page: 1,
    q: 'ანა',
    sort: 'name-asc',
    date: '2026-11-14',
  })

  await user.click(screen.getByRole('button', { name: 'დღის ფილტრი' }))
  await user.click(await screen.findByRole('button', { name: 'გუშინ' }))
  const yesterdayUpdater = calls.navigate.mock.calls.at(-1)?.[0]?.search
  expect(yesterdayUpdater(calls.usersSearch)).toEqual({
    page: 1,
    q: 'ანა',
    sort: 'name-asc',
    date: '2026-11-16',
  })

  await user.click(screen.getByRole('combobox', { name: 'დასწრების სტატუსი' }))
  const statusOptions = (await screen.findAllByRole('option')).map(
    (option) => option.textContent,
  )
  expect(statusOptions).not.toContain('არ არის სამუშაოზე')
  expect(statusOptions).not.toContain('ავტომატური გასვლა')
  await user.click(await screen.findByRole('option', { name: 'მივლინებაში' }))
  const tripUpdater = calls.navigate.mock.calls.at(-1)?.[0]?.search
  expect(typeof tripUpdater).toBe('function')
  expect(tripUpdater(calls.usersSearch)).toEqual({
    page: 1,
    q: 'ანა',
    sort: 'name-asc',
    attendance: 'business-trip',
  })
})

it('shows historical day headings, daily clock-in/out and worked time, preserves the selected date in detail links, and renders auto clock-out badges', async () => {
  const user = userEvent.setup()
  render(
    <CompanyAttendanceUsersTable
      items={[
        {
          userId: 'worker',
          name: 'ანა',
          username: 'worker',
          state: 'active',
          jobTitle: 'ოპერატორი',
          salaryKind: 'hourly',
          attendanceStatus: 'recorded',
          autoClosed: true,
          autoClosedPending: true,
          clockBlocked: false,
          needsCheck: false,
          remoteWorkday: true,
          businessTrip: null,
          gpsZone: null,
          premium: null,
          dayCheckIn: '2026-11-14T06:24:00.000Z',
          dayCheckOut: '2026-11-14T15:10:00.000Z',
          dayWorkedSeconds: 28800,
          daySessionCount: 2,
        },
        {
          userId: 'night-worker',
          name: 'ბექა',
          username: 'beka',
          state: 'active',
          jobTitle: null,
          salaryKind: null,
          attendanceStatus: 'recorded',
          autoClosed: false,
          autoClosedPending: false,
          clockBlocked: false,
          needsCheck: false,
          remoteWorkday: false,
          businessTrip: null,
          gpsZone: null,
          premium: null,
          dayCheckIn: '2026-11-14T18:00:00.000Z',
          dayCheckOut: '2026-11-15T02:00:00.000Z',
          dayWorkedSeconds: 28800,
          daySessionCount: 1,
        },
      ]}
      timezone="Asia/Tbilisi"
      selectedDate="2026-11-14"
      today="2026-11-17"
      search={{ page: 1, date: '2026-11-14', attendance: 'needs-check' }}
    />,
  )

  expect(
    screen.getByRole('columnheader', { name: 'დასწრება (14 ნოე)' }),
  ).toBeInTheDocument()
  expect(
    screen.getByRole('columnheader', { name: 'შემოსვლა' }),
  ).toBeInTheDocument()
  expect(
    screen.getByRole('columnheader', { name: 'გასვლა' }),
  ).toBeInTheDocument()
  expect(
    screen.getByRole('columnheader', { name: 'აღრიცხული დრო' }),
  ).toBeInTheDocument()
  expect(screen.getByText('10:24').closest('time')).toHaveAttribute(
    'datetime',
    '2026-11-14T06:24:00.000Z',
  )
  expect(screen.getByText('19:10').closest('time')).toHaveAttribute(
    'datetime',
    '2026-11-14T15:10:00.000Z',
  )
  expect(screen.getByText('2 სესია')).toBeInTheDocument()
  expect(screen.getByText('22:00').closest('time')).toHaveAttribute(
    'datetime',
    '2026-11-14T18:00:00.000Z',
  )
  const overnightOut = screen.getByText('06:00').closest('time')
  expect(overnightOut).toHaveAttribute('datetime', '2026-11-15T02:00:00.000Z')
  expect(overnightOut).toHaveTextContent('15 ნოე')
  expect(screen.getByRole('link', { name: 'ანა' })).toHaveAttribute(
    'href',
    '/manage/attendance/worker?date=2026-11-14',
  )
  expect(
    screen.getByRole('link', { name: 'სესიების ნახვა: ანა' }),
  ).toHaveAttribute('href', '/manage/attendance/worker?date=2026-11-14')
  const status = screen.getAllByText('სამუშაო დაასრულა')[0]
  expect(status.nextElementSibling).toHaveTextContent('დისტანციურად')
  expect(
    screen.getByText('ავტომატური გასვლა, გადასამოწმებელია'),
  ).toBeInTheDocument()

  await user.click(screen.getByText('@worker'))
  expect(calls.navigate).toHaveBeenCalledWith({
    to: '/manage/attendance/$userId',
    params: { userId: 'worker' },
    search: { date: '2026-11-14' },
    state: expect.anything(),
  })
})

it('shows HR the evening or night premium with its percentage on working employees', () => {
  const row = {
    state: 'active',
    jobTitle: null,
    attendanceStatus: 'working',
    autoClosed: false,
    autoClosedPending: false,
    clockBlocked: false,
    needsCheck: false,
    remoteWorkday: false,
    businessTrip: null,
    gpsZone: null,
    dayCheckIn: null,
    dayCheckOut: null,
    dayWorkedSeconds: null,
    daySessionCount: 1,
  } as const
  render(
    <CompanyAttendanceUsersTable
      items={[
        {
          ...row,
          userId: 'evening-worker',
          name: 'ნიკა',
          username: 'nika',
          salaryKind: 'hourly',
          premium: { band: 'evening', percent: 110 },
        },
        {
          ...row,
          userId: 'night-worker',
          name: 'ელენე',
          username: 'elene',
          salaryKind: 'hourly',
          premium: { band: 'night', percent: 130 },
        },
        {
          ...row,
          userId: 'day-worker',
          name: 'ანა',
          username: 'ana',
          salaryKind: 'monthly',
          premium: null,
        },
      ]}
      timezone="Asia/Tbilisi"
      search={{ page: 1, sort: 'name-asc' }}
    />,
  )
  const rows = screen.getAllByRole('row').slice(1)
  const byName = (name: string) => {
    const found = rows.find((candidate) => within(candidate).queryByText(name))
    if (!found) throw new Error(`missing row ${name}`)
    return found
  }
  expect(
    within(byName('ნიკა')).getByText('საღამოს დანამატი +10%'),
  ).toBeInTheDocument()
  expect(
    within(byName('ელენე')).getByText('ღამის დანამატი +30%'),
  ).toBeInTheDocument()
  expect(within(byName('ანა')).queryByText(/დანამატი/)).not.toBeInTheDocument()
})

it.each([
  { deny: [], offered: true },
  { deny: ['attendance.review.self'], offered: false },
] as const)(
  'offers HR approval on save for their own record only with the grant ($offered)',
  async ({ deny, offered }) => {
    const user = userEvent.setup()
    calls.userId = 'admin'
    calls.roles = ['hr_manager']
    calls.permissionOverrides = { allow: [], deny: [...deny] }
    calls.detail.mockResolvedValue({
      ok: true,
      value: {
        subject: { userId: 'admin', name: 'ანა', employeeId: 'e1' },
        serverNow: '2026-11-21T16:00:00.000Z',
        date: '2026-11-16',
        endDate: '2026-11-22',
        today: '2026-11-21',
        companyTimezone: 'Asia/Tbilisi',
        canReadAttendance: true,
        canReadTimesheets: true,
        restPeriod: null,
        gpsVisits: [],
        absences: [],
        sessions: [],
      },
    })
    mount('detail')
    await user.click(
      await screen.findByRole('button', { name: 'დასწრების აღრიცხვა' }),
    )
    await user.click(
      await screen.findByRole('switch', { name: 'გასვლის დამატება' }),
    )
    expect(
      screen.queryAllByRole('switch', { name: 'დადასტურება შენახვისას' }),
    ).toHaveLength(offered ? 1 : 0)
  },
)
