import { render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Link } from '@tanstack/react-router'
import userEvent from '@testing-library/user-event'
import { TimesheetsWorkspace } from './timesheets-workspace'
import type { Actor } from '#/lib/authorization/actor'
import type { AbsenceHistoryItem } from '#/features/leave/leave.types'
import type { AnchorHTMLAttributes } from 'react'

const api = vi.hoisted(() => ({
  self: vi.fn(),
}))
vi.mock('../timesheets.functions', () => ({
  getOwnTimesheets: api.self,
}))
vi.mock('#/features/attendance/attendance.functions', () => ({
  readMyAttendanceSessions: vi.fn(),
}))
vi.mock('#/hooks/use-business-notification-refresh', () => ({
  useBusinessNotificationRefresh: vi.fn(),
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params: _params,
    search,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string
    params?: unknown
    search?: Record<string, unknown>
  }) => {
    const query = new URLSearchParams(
      Object.entries(search ?? {})
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, String(value)]),
    )
    return <a href={`${to}?${query}`} {...props} />
  },
}))
const actor: Actor = {
  id: 'manager',
  name: 'ანა',
  email: null,
  emailVerified: false,
  roles: ['supervisor'],
}
function response() {
  return {
    ok: true,
    value: {
      month: '2026-11',
      absences: [] as AbsenceHistoryItem[],
      totals: {
        seconds: 3600,
        days: 1,
        pending: 1,
        rejected: 0,
        open: 0,
        approvedOutsideSeconds: 0,
      },
      hasMore: false,
      total: 1,
      pageSize: 50,
      rows: [
        {
          employeeId: 'employee',
          userId: 'worker',
          employeeName: 'ბექა',
          date: '2026-11-05',
          timezone: 'Asia/Tbilisi',
          firstIn: '2026-11-05T06:00:00Z',
          lastOut: '2026-11-05T07:00:00Z',
          seconds: 3600,
          pending: 1,
          rejected: 0,
          open: 0,
          approvedOutsideSeconds: 0,
          corrected: false,
        },
      ],
    },
  }
}
beforeEach(() => {
  vi.clearAllMocks()
  api.self.mockResolvedValue(response())
})
describe('timesheet views', () => {
  it('opens the selected day sessions through validated URL state while retaining filters', async () => {
    const data = response()
    data.value.rows[0].corrected = true
    api.self.mockResolvedValue(data)
    const onChange = vi.fn()
    render(
      <TimesheetsWorkspace
        actor={actor}
        search={{ month: '2026-11', status: 'pending' }}
        onSearchChange={onChange}
        renderLink={(search) => <Link to="/timesheets" search={search} />}
      />,
    )
    const user = userEvent.setup()
    await user.click(
      await screen.findByRole('button', {
        name: '5 ნოემბერი, 2026 სესიების ნახვა',
      }),
    )
    expect(screen.getByText('შესწორებულია')).toBeVisible()
    expect(onChange).toHaveBeenCalledWith({
      month: '2026-11',
      status: 'pending',
      day: '2026-11-05',
      sessionPage: 0,
    })
  })
  it('lists absences between the days, also in a month without records', async () => {
    const data = response()
    data.value.absences = [
      {
        id: 'unpaid',
        kind: 'unpaid_day_off',
        startDate: '2026-11-03',
        endDate: '2026-11-03',
        status: 'pending',
      },
    ]
    api.self.mockResolvedValue(data)
    const view = () => (
      <TimesheetsWorkspace
        actor={actor}
        search={{ month: '2026-11' }}
        onSearchChange={vi.fn()}
        renderLink={(search) => <Link to="/timesheets" search={search} />}
      />
    )
    const first = render(view())
    const rows = within(await screen.findByRole('table')).getAllByRole('row')
    expect(rows[1]).toHaveTextContent('3 ნოეუხელფასო Day offმოლოდინში')
    expect(rows[2]).toHaveTextContent('5 ნოე')
    first.unmount()
    data.value.rows = []
    render(view())
    expect(await screen.findByText('უხელფასო Day off')).toBeVisible()
    expect(
      screen.queryByText('ამ თვეში ჩანაწერები არ არის'),
    ).not.toBeInTheDocument()
  })
  it('uses the self-service endpoint for personal timesheets', async () => {
    render(
      <TimesheetsWorkspace
        actor={actor}
        search={{ month: '2026-11' }}
        onSearchChange={vi.fn()}
        renderLink={(search) => <Link to="/timesheets" search={search} />}
      />,
    )
    await screen.findByRole('table')
    expect(api.self).toHaveBeenCalled()
  })
  it('preserves personal filters in server reads, sorting, and pagination links', async () => {
    const data = response()
    data.value.total = 101
    api.self.mockResolvedValue(data)
    render(
      <TimesheetsWorkspace
        actor={actor}
        search={{ month: '2026-11', status: 'pending', sort: 'date-desc' }}
        onSearchChange={vi.fn()}
        renderLink={(search) => <Link to="/timesheets" search={search} />}
      />,
    )
    await screen.findByRole('table')
    expect(api.self).toHaveBeenCalledWith({
      data: { month: '2026-11', status: 'pending', sort: 'date-desc', page: 0 },
    })
    expect(
      screen.queryByRole('columnheader', { name: 'თანამშრომელი' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'თვის არჩევა' }),
    ).toHaveTextContent('ნოემბერი 2026')
    const next = new URL(
      screen
        .getByRole('link', { name: 'შემდეგი გვერდი' })
        .getAttribute('href') ?? '',
      'http://localhost',
    )
    expect(next.searchParams.get('page')).toBe('1')
    expect(next.searchParams.get('status')).toBe('pending')
    expect(next.searchParams.get('month')).toBe('2026-11')
    const sort = new URL(
      screen.getByRole('link', { name: 'სამუშაო დღე' }).getAttribute('href') ??
        '',
      'http://localhost',
    )
    expect(sort.searchParams.get('sort')).toBe('date-asc')
    expect(sort.searchParams.get('status')).toBe('pending')
    expect(sort.searchParams.get('page')).toBe('0')
  })
  it('retains the departure date for overnight records in the compact table', async () => {
    const data = response()
    data.value.rows[0].lastOut = '2026-11-06T03:00:00Z'
    api.self.mockResolvedValue(data)
    render(
      <TimesheetsWorkspace
        actor={actor}
        search={{ month: '2026-11' }}
        onSearchChange={vi.fn()}
        renderLink={(search) => <Link to="/timesheets" search={search} />}
      />,
    )
    const table = await screen.findByRole('table')
    expect(table).toHaveTextContent('5 ნოე')
    expect(table).toHaveTextContent('6 ნოე')
    expect(table).toHaveTextContent('07:00')
  })
  it('keeps a failed read distinct from an empty month', async () => {
    api.self.mockResolvedValue({ ok: false, message: 'შეცდომა' })
    render(
      <TimesheetsWorkspace
        actor={actor}
        search={{ month: '2026-11' }}
        onSearchChange={vi.fn()}
        renderLink={(search) => <Link to="/timesheets" search={search} />}
      />,
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'სამუშაო საათები ვერ ჩაიტვირთა.',
    )
    await waitFor(() =>
      expect(screen.queryByRole('table')).not.toBeInTheDocument(),
    )
  })
})
