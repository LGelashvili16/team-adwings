import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppSidebar } from './app-sidebar'
import { SidebarProvider, SidebarTrigger } from '#/components/ui/sidebar'
import { WorkspaceUserMenu } from './workspace-user-menu'
import { AttendanceNavigation } from '#/features/attendance/components/attendance-navigation'
import type { AnchorHTMLAttributes } from 'react'
import type { PermissionOverrides, Role } from '#/lib/authorization/permissions'

const viewport = vi.hoisted(() => ({ mobile: false }))
vi.mock('#/hooks/use-mobile', () => ({ useIsMobile: () => viewport.mobile }))
const location = vi.hoisted(() => ({ pathname: '/dashboard' }))
vi.mock('@tanstack/react-router', () => ({
  useLocation: () => location.pathname,
  Link: ({
    to,
    search: _search,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & {
    to: string
    search?: unknown
  }) => <a href={to} {...props} />,
}))

function renderSidebar(
  role: Role | ReadonlyArray<Role>,
  inset = false,
  permissionOverrides?: PermissionOverrides,
  hasUnreadAnnouncements = false,
  hasUnreadComplaints = false,
  hasUnreadNotifications = false,
  hasUnreadJobs = false,
  hasPendingDeviceRequests = false,
  hasUnreadOwnComplaints = false,
  leave: {
    hasPendingLeaveRequests?: boolean
    hasUnreadOwnLeave?: boolean
  } = {},
) {
  return render(
    <SidebarProvider>
      {viewport.mobile ? <SidebarTrigger /> : null}
      <AppSidebar
        hasUnreadAnnouncements={hasUnreadAnnouncements}
        hasUnreadComplaints={hasUnreadComplaints}
        hasUnreadOwnComplaints={hasUnreadOwnComplaints}
        hasUnreadNotifications={hasUnreadNotifications}
        hasUnreadJobs={hasUnreadJobs}
        hasPendingDeviceRequests={hasPendingDeviceRequests}
        {...leave}
        inset={inset}
        actor={{
          id: 'test',
          name: 'ტესტი',
          email: null,
          emailVerified: false,
          roles: typeof role === 'string' ? [role] : [...role],
          permissionOverrides,
        }}
      />
    </SidebarProvider>,
  )
}

describe('workspace navigation', () => {
  it('gives accountants payroll access without a settings shortcut or account administration', () => {
    renderSidebar('accountant')
    expect(screen.getByRole('link', { name: 'ხელფასი' })).toHaveAttribute(
      'href',
      '/payroll',
    )
    expect(screen.getByRole('link', { name: 'ხელფასები' })).toHaveAttribute(
      'href',
      '/manage/payroll/monthly',
    )
    expect(
      screen.queryByRole('link', { name: 'ხელფასების პარამეტრები' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'მომხმარებლების წვდომა' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'თანამშრომლები' }),
    ).not.toBeInTheDocument()
  })
  it('keeps non-payroll managers on personal payroll even with management payroll overrides', () => {
    renderSidebar('supervisor', false, {
      allow: ['payroll.read.all', 'payroll.configure'],
      deny: [],
    })
    expect(screen.getByRole('link', { name: 'ხელფასი' })).toHaveAttribute(
      'href',
      '/payroll',
    )
    expect(
      screen.queryByRole('link', { name: 'ხელფასები' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'ხელფასების პარამეტრები' }),
    ).not.toBeInTheDocument()
  })
  it('shows an accessible jobs dot only when this account has unread jobs', () => {
    const view = renderSidebar(
      'employee',
      false,
      undefined,
      false,
      false,
      false,
      true,
    )
    expect(
      screen.getByRole('link', { name: /სამუშაოების რუკა.*ახალი სამუშაოები/ }),
    ).toHaveAttribute('href', '/jobs')
    expect(
      view.container.querySelector('[data-slot="jobs-unread-dot"]'),
    ).toHaveAttribute('aria-hidden', 'true')
    view.unmount()
    const readView = renderSidebar('employee')
    expect(
      readView.container.querySelector('[data-slot="jobs-unread-dot"]'),
    ).toBeNull()
  })
  it('shows the leave review dot only on the management link while requests await review', () => {
    const args = [false, false, false, false, false, false] as const
    const { container } = renderSidebar(
      'hr_manager',
      false,
      undefined,
      ...args,
      { hasPendingLeaveRequests: true },
    )
    expect(
      screen.getByRole('link', {
        name: /შვებულება & ბიულეტენი.*განსახილველი მოთხოვნები/,
      }),
    ).toHaveAttribute('href', '/manage/leave')
    expect(
      container.querySelectorAll('[data-slot="leave-pending-dot"]'),
    ).toHaveLength(1)
    expect(
      container.querySelector('[data-slot="own-leave-unread-dot"]'),
    ).toBeNull()
  })
  it('shows the own leave dot to employees and never the review dot without access', () => {
    const args = [false, false, false, false, false, false] as const
    const { container } = renderSidebar('employee', false, undefined, ...args, {
      hasPendingLeaveRequests: true,
      hasUnreadOwnLeave: true,
    })
    expect(
      screen.getByRole('link', {
        name: /შვებულება & ბიულეტენი.*ახალი განახლებები მოთხოვნებზე/,
      }),
    ).toHaveAttribute('href', '/leave')
    expect(
      container.querySelector('[data-slot="leave-pending-dot"]'),
    ).toBeNull()
  })
  it('labels the notification unread dot accessibly on the sidebar link', () => {
    const { container } = renderSidebar(
      'employee',
      false,
      undefined,
      false,
      false,
      true,
    )
    expect(
      screen.getByRole('link', {
        name: /შეტყობინებები.*წაუკითხავი შეტყობინებები/,
      }),
    ).toHaveAttribute('href', '/notifications')
    expect(
      container.querySelector('[data-slot="notification-sidebar-unread-dot"]'),
    ).toHaveAttribute('aria-hidden', 'true')
  })
  it('labels the announcement unread dot accessibly without adding another header icon', () => {
    const { container } = renderSidebar('employee', false, undefined, true)
    expect(
      screen.getByRole('link', {
        name: /განცხადებები.*წაუკითხავი განცხადებები/,
      }),
    ).toHaveAttribute('href', '/announcements')
    expect(
      container.querySelector('[data-slot="announcement-unread-dot"]'),
    ).toHaveAttribute('aria-hidden', 'true')
  })
  it('shows the dedicated work schedule entry and keeps only it active on that page', () => {
    location.pathname = '/manage/schedule'
    const { container } = renderSidebar('owner')
    expect(
      screen.getByRole('link', { name: 'სამუშაო განრიგი' }),
    ).toHaveAttribute('data-active')
    expect(
      container.querySelector('a[href="/manage/attendance"]'),
    ).not.toHaveAttribute('data-active')
    expect(
      screen.queryByRole('link', { name: 'დასწრების წესები' }),
    ).not.toBeInTheDocument()
  })
  it('hides sections revoked by explicit individual permission denials', () => {
    renderSidebar('admin', false, {
      allow: [],
      deny: ['admin.access', 'manage.access'],
    })
    expect(screen.queryByText('ადმინისტრირება')).not.toBeInTheDocument()
    expect(screen.queryByText('მართვა')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'მთავარი' })).toBeInTheDocument()
  })
  beforeEach(() => {
    location.pathname = '/dashboard'
    viewport.mobile = false
  })
  it.each(['hr_manager', 'admin', 'owner'] as const)(
    'places company attendance and rules in team management for %s',
    async (role) => {
      renderSidebar(role, true)
      expect(screen.getByText('მართვა')).toHaveAttribute(
        'data-slot',
        'sidebar-group-label',
      )
      expect(
        screen.queryByRole('button', { name: 'მართვა' }),
      ).not.toBeInTheDocument()
      if (role === 'hr_manager') {
        expect(
          screen.queryByRole('link', { name: 'გუნდები' }),
        ).not.toBeInTheDocument()
      } else {
        expect(screen.getByRole('link', { name: 'გუნდები' })).toHaveAttribute(
          'href',
          '/manage/teams',
        )
      }
      expect(
        screen.queryByRole('link', { name: 'მართვის მიმოხილვა' }),
      ).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'დასწრებები' })).toHaveAttribute(
        'href',
        '/manage/attendance',
      )
      expect(
        screen.queryByRole('link', {
          name: 'ყველა თანამშრომლის სამუშაო საათები',
        }),
      ).not.toBeInTheDocument()
      expect(
        screen.getByRole('link', { name: 'სამუშაო განრიგი' }),
      ).toHaveAttribute('href', '/manage/schedule')
      expect(
        screen.getByRole('link', { name: 'თანამშრომლები' }),
      ).toHaveAttribute('href', '/manage/employees')
      if (role === 'hr_manager')
        expect(
          screen.queryByRole('button', { name: 'ადმინისტრირება' }),
        ).not.toBeInTheDocument()
      else
        expect(
          screen.getByRole('button', { name: 'ადმინისტრირება' }),
        ).toBeInTheDocument()
      // The guide sits at the bottom of the sidebar, outside the management list.
      expect(
        screen.getByRole('link', { name: 'სახელმძღვანელო' }),
      ).toHaveAttribute('href', '/manage/guide')
    },
  )
  it('keeps personal and admin navigation together on admin routes with a real account menu', async () => {
    location.pathname = '/manage/attendance'
    const user = userEvent.setup({ skipHover: true })
    const actor = {
      id: 'test',
      name: 'ტესტი მომხმარებელი',
      email: null,
      emailVerified: false,
      roles: ['admin'] as const,
    }
    const onSignOut = vi.fn(async () => {})
    const { container } = render(
      <SidebarProvider>
        <AppSidebar
          actor={{ ...actor, roles: [...actor.roles] }}
          inset
          footer={
            <WorkspaceUserMenu
              actor={{ ...actor, roles: [...actor.roles] }}
              signingOut={false}
              onSignOut={onSignOut}
            />
          }
        />
      </SidebarProvider>,
    )
    expect(container.querySelector('[data-slot="sidebar"]')).toHaveAttribute(
      'data-variant',
      'inset',
    )
    expect(screen.getByText('ჩემი სივრცე')).toHaveAttribute(
      'data-slot',
      'sidebar-group-label',
    )
    expect(screen.getByText('მართვა')).toHaveAttribute(
      'data-slot',
      'sidebar-group-label',
    )
    expect(
      screen.queryByRole('link', { name: 'მომხმარებლები' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'დასწრება' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ანგარიშის მენიუ' }))
    expect(
      await screen.findByRole('menuitem', { name: 'ჩემი პროფილი' }),
    ).toHaveAttribute('href', '/settings/profile')
    await user.click(screen.getByRole('menuitem', { name: 'გამოსვლა' }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })
  it.each(['admin', 'owner'] as const)(
    'shows all workspace sections to %s',
    (role) => {
      const { container } = renderSidebar(role)
      const leaveLinks = screen.getAllByRole('link', {
        name: 'შვებულება & ბიულეტენი',
      })
      expect(
        leaveLinks.some(
          (link) => link.getAttribute('href') === '/manage/leave',
        ),
      ).toBe(true)
      expect(
        Array.from(
          container.querySelectorAll(
            '[data-slot="sidebar-content"] a[href^="/manage/"]',
          ),
        ).map((link) => link.textContent.trim()),
      ).toEqual([
        'ხელფასები',
        'დასწრებები',
        'თანამშრომლები',
        'გუნდები',
        'GPS მოწყობილობები',
        'დასწრების მოწყობილობები',
        'შვებულება & ბიულეტენი',
        'მივლინება',
        'სამუშაო განრიგი',
        'განცხადებების მართვა',
        'საჩივრების მართვა',
        'სახელმძღვანელო',
      ])
      expect(screen.getByText('ჩემი სივრცე')).toBeInTheDocument()
      expect(screen.getByText('მართვა')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'მთავარი' })).toHaveAttribute(
        'href',
        '/dashboard',
      )
      expect(screen.getByText('ადმინისტრირება')).toBeInTheDocument()
      expect(
        screen.queryByRole('link', { name: 'საათების განხილვა' }),
      ).not.toBeInTheDocument()
    },
  )
  it('keeps personal work, team management and platform access for admins', () => {
    renderSidebar('admin')
    expect(screen.getByRole('link', { name: 'მთავარი' })).toHaveAttribute(
      'href',
      '/dashboard',
    )
    expect(screen.getByRole('link', { name: 'დასწრება' })).toBeInTheDocument()
    expect(screen.getByText('ადმინისტრირება')).toBeInTheDocument()
    expect(screen.getByText('მართვა')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'თანამშრომლები' })).toHaveAttribute(
      'href',
      '/manage/employees',
    )
    expect(screen.getByRole('link', { name: 'დასწრებები' })).toHaveAttribute(
      'href',
      '/manage/attendance',
    )
  })
  it('combines administration and the explicitly assigned management role', () => {
    renderSidebar(['admin', 'supervisor'])
    expect(screen.getByRole('link', { name: 'დასწრებები' })).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'საათების განხილვა' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText('ადმინისტრირება')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'სამუშაო განრიგი' }),
    ).toHaveAttribute('href', '/manage/schedule')
  })
  it('opens employee management under the management group for HR without admin links', async () => {
    location.pathname = '/manage/employees/worker-123'
    renderSidebar('hr_manager', true)
    expect(screen.getByText('მართვა')).toHaveAttribute(
      'data-slot',
      'sidebar-group-label',
    )
    expect(screen.getByRole('link', { name: 'თანამშრომლები' })).toHaveAttribute(
      'href',
      '/manage/employees',
    )
    expect(screen.getByRole('link', { name: 'თანამშრომლები' })).toHaveAttribute(
      'data-active',
    )
    expect(
      screen.queryByRole('button', { name: 'ადმინისტრირება' }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'მომხმარებლები' }),
    ).not.toBeInTheDocument()
  })
  it.each(['supervisor', 'hr_manager'] as const)(
    'keeps platform configuration out of the %s workspace',
    (role) => {
      renderSidebar(role)
      expect(screen.getByText('მართვა')).toBeInTheDocument()
      expect(screen.queryByText('ადმინისტრირება')).not.toBeInTheDocument()
      expect(
        screen.queryByRole('link', { name: 'მომხმარებლები' }),
      ).not.toBeInTheDocument()
    },
  )
  it.each(['owner', 'hr_manager'] as const)(
    'uses one attendance workspace for %s without duplicate management routes',
    (role) => {
      location.pathname = '/manage/attendance/worker'
      const { container } = renderSidebar(role)
      expect(
        container.querySelector('a[href="/manage/attendance"]'),
      ).toHaveAttribute('data-active')
      for (const path of [
        '/manage/company-attendance',
        '/manage/attendance/exceptions',
        '/manage/timesheets',
      ])
        expect(
          container.querySelector(`a[href="${path}"]`),
        ).not.toBeInTheDocument()
      expect(
        screen.getByRole('link', { name: 'სამუშაოების რუკა' }),
      ).toHaveAttribute('href', '/jobs')
    },
  )
  it.each([
    { roles: ['supervisor'], paths: ['teams', 'gps'] },
    {
      roles: ['hr_manager'],
      paths: [
        'payroll/monthly',
        'attendance',
        'employees',
        'gps',
        'devices',
        'leave',
        'business-trips',
        'schedule',
        'announcements',
        'complaints',
        'guide',
      ],
    },
    {
      roles: ['accountant', 'hr_manager'],
      paths: [
        'payroll/monthly',
        'attendance',
        'employees',
        'gps',
        'devices',
        'leave',
        'business-trips',
        'schedule',
        'announcements',
        'complaints',
        'guide',
      ],
    },
    { roles: ['sales_manager'], paths: [] },
    { roles: ['production_specialist'], paths: [] },
  ] satisfies Array<{ roles: Array<Role>; paths: Array<string> }>)(
    'renders exactly the management pages granted to $roles',
    ({ roles, paths }) => {
      const { container } = renderSidebar(roles)
      expect(
        Array.from(container.querySelectorAll('a[href^="/manage/"]'), (link) =>
          link.getAttribute('href'),
        ),
      ).toEqual(paths.map((path) => `/manage/${path}`))
    },
  )
  it.each(['admin', 'owner'] as const)(
    'keeps personal navigation visible on admin pages for %s',
    (role) => {
      location.pathname = '/manage/attendance'
      renderSidebar(role)
      expect(
        screen.getByRole('link', { name: 'თანამშრომლები' }),
      ).toHaveAttribute('href', '/manage/employees')
      expect(
        screen.getByRole('link', { name: 'სამუშაო განრიგი' }),
      ).toHaveAttribute('href', '/manage/schedule')
      for (const name of ['ადმინისტრირების მიმოხილვა', 'მოწვევები'])
        expect(screen.queryByRole('link', { name })).not.toBeInTheDocument()
      expect(
        screen.getByRole('link', { name: 'როლები და უფლებები' }),
      ).toBeInTheDocument()
      for (const name of [
        'კომპანიის პარამეტრები',
        'ინტეგრაციები',
        'მოქმედებების ჟურნალი',
      ])
        expect(screen.queryByRole('link', { name })).not.toBeInTheDocument()
      expect(
        screen.getByRole('link', { name: 'მომხმარებლების წვდომა' }),
      ).toHaveAttribute('href', '/admin/access')
      expect(
        screen.queryByRole('link', { name: 'სამუშაო სივრცეში დაბრუნება' }),
      ).not.toBeInTheDocument()
      expect(screen.getByText('ჩემი სივრცე')).toBeInTheDocument()
      expect(screen.getByText('მართვა')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'დასწრება' })).toBeInTheDocument()
    },
  )
  it('hides administration and management from employees', () => {
    const { container } = renderSidebar('employee')
    expect(
      screen.getByRole('link', { name: 'შვებულება & ბიულეტენი' }),
    ).toHaveAttribute('href', '/leave')
    expect(
      Array.from(
        container.querySelectorAll('[data-slot="sidebar-content"] a'),
      ).map((link) => link.textContent.trim()),
    ).toEqual([
      'მთავარი',
      'სამუშაოების რუკა',
      'დასწრება',
      'ხელფასი',
      'შვებულება & ბიულეტენი',
      'ჩემი განრიგი',
      'შეტყობინებები',
      'განცხადებები',
      'საჩივრები',
    ])
    for (const name of [
      'დასწრების ისტორია',
      'დროის შესწორებები',
      'სამუშაო საათები',
      'ჩემი პროფილი',
      'ანგარიშის უსაფრთხოება',
      'სამუშაო სივრცეში დაწყება',
    ]) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument()
    }
    expect(screen.queryByText('ადმინისტრირება')).not.toBeInTheDocument()
    expect(screen.queryByText('მართვა')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'ადმინისტრირების მიმოხილვა' }),
    ).not.toBeInTheDocument()
  })
  it('keeps attendance selected and its supporting pages reachable', async () => {
    location.pathname = '/attendance'
    const { container } = renderSidebar('employee')
    expect(container.querySelector('a[href="/attendance"]')).toHaveAttribute(
      'data-active',
    )
    render(
      <AttendanceNavigation>
        <h1>დასწრების ჩანაწერები</h1>
      </AttendanceNavigation>,
    )
    expect(screen.getByRole('tab', { name: 'დასწრება' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      screen.queryByRole('tab', { name: 'დროის შესწორებები' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('tab', { name: 'სამუშაო საათები' }),
    ).toHaveAttribute('href', '/timesheets')
    expect(
      screen.queryByRole('tab', { name: 'დასწრების ისტორია' }),
    ).not.toBeInTheDocument()
    const attendance = screen.getByRole('tab', { name: 'დასწრება' })
    expect(attendance).toHaveAttribute('aria-selected', 'true')
    expect(attendance).toHaveAttribute('data-active')
    expect(attendance).toHaveClass('data-active:text-white')
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    }
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('დასწრება')
    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      'დასწრების ჩანაწერები',
    )
    const user = userEvent.setup({ skipHover: true })
    attendance.focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'სამუშაო საათები' })).toHaveFocus()
    expect(attendance).toHaveAttribute('aria-selected', 'true')
  })
  it('uses timesheets for personal attendance history', () => {
    location.pathname = '/timesheets'
    render(
      <AttendanceNavigation>
        <h1>ჩემი სამუშაო საათები</h1>
      </AttendanceNavigation>,
    )
    expect(
      screen.getByRole('tab', { name: 'სამუშაო საათები' }),
    ).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      'ჩემი სამუშაო საათები',
    )
    expect(
      screen.queryByRole('tab', { name: 'დასწრების ისტორია' }),
    ).not.toBeInTheDocument()
  })
})

it.each(['hr_manager', 'admin'] as const)(
  'shows the complaint unread dot to %s beside the visible destination',
  (role) => {
    const { container } = renderSidebar(role, true, undefined, false, true)
    expect(
      screen.getByRole('link', {
        name: /საჩივრების მართვა.*წაუკითხავი საჩივრები/,
      }),
    ).toBeInTheDocument()
    expect(
      container.querySelector('[data-slot="complaint-unread-dot"]'),
    ).toHaveAttribute('aria-hidden', 'true')
  },
)
it('shows a complaint dot on the management destination without granting employees review access', () => {
  const { container, unmount } = renderSidebar(
    'hr_manager',
    false,
    undefined,
    false,
    true,
  )
  expect(
    screen.getByRole('link', {
      name: /საჩივრების მართვა.*წაუკითხავი საჩივრები/,
    }),
  ).toHaveAttribute('href', '/manage/complaints')
  expect(
    container.querySelector('[data-slot="complaint-unread-dot"]'),
  ).toBeInTheDocument()
  unmount()
  renderSidebar('employee', false, undefined, false, true)
  expect(
    screen.queryByRole('link', { name: /საჩივრების მართვა/ }),
  ).not.toBeInTheDocument()
})

it.each(['hr_manager', 'admin'] as const)(
  'shows the pending device dot to %s beside the attendance devices destination',
  (role) => {
    const { container } = renderSidebar(
      role,
      true,
      undefined,
      false,
      false,
      false,
      false,
      true,
    )
    expect(
      screen.getByRole('link', {
        name: /დასწრების მოწყობილობები.*დასადასტურებელი მოწყობილობები/,
      }),
    ).toHaveAttribute('href', '/manage/devices')
    expect(
      container.querySelector('[data-slot="device-pending-dot"]'),
    ).toHaveAttribute('aria-hidden', 'true')
  },
)

it('hides the pending device dot when there are no pending requests or no review permission', () => {
  const { container, unmount } = renderSidebar(
    'hr_manager',
    true,
    undefined,
    false,
    false,
    false,
    false,
    false,
  )
  expect(
    container.querySelector('[data-slot="device-pending-dot"]'),
  ).not.toBeInTheDocument()
  unmount()
  renderSidebar('employee', true, undefined, false, false, false, false, true)
  expect(
    screen.queryByRole('link', { name: /დასწრების მოწყობილობები/ }),
  ).not.toBeInTheDocument()
})

it('opens desktop administration on hover and closes with Escape', async () => {
  const user = userEvent.setup({ skipHover: true })
  renderSidebar('owner', true)
  const trigger = screen.getByRole('button', { name: 'ადმინისტრირება' })
  await user.hover(trigger)
  expect(
    await screen.findByRole('menuitem', { name: 'მომხმარებლების წვდომა' }),
  ).toHaveAttribute('href', '/admin/access')
  // The guide is a sidebar link above this menu, not one of its items.
  expect(
    screen.queryByRole('menuitem', { name: 'სახელმძღვანელო' }),
  ).not.toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
})
it('keeps workspace and management titles static on mobile', async () => {
  viewport.mobile = true
  location.pathname = '/dashboard'
  renderSidebar('owner', true)
  await userEvent
    .setup()
    .click(screen.getByRole('button', { name: 'მენიუს გახსნა ან დახურვა' }))
  for (const name of ['ჩემი სივრცე', 'მართვა']) {
    expect(screen.getByText(name)).toHaveAttribute(
      'data-slot',
      'sidebar-group-label',
    )
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
  }
  expect(screen.getByRole('link', { name: 'თანამშრომლები' })).toHaveAttribute(
    'href',
    '/manage/employees',
  )
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  viewport.mobile = false
})

it('shows an accessible personal complaint dot for new reviewer activity', () => {
  const { container, unmount } = renderSidebar(
    'employee',
    false,
    undefined,
    false,
    false,
    false,
    false,
    false,
    true,
  )
  expect(
    screen.getByRole('link', {
      name: /საჩივრები.*ახალი კომენტარები საჩივრებზე/,
    }),
  ).toHaveAttribute('href', '/complaints')
  expect(
    container.querySelector('[data-slot="own-complaint-unread-dot"]'),
  ).toHaveAttribute('aria-hidden', 'true')
  unmount()
  const read = renderSidebar('employee')
  expect(
    read.container.querySelector('[data-slot="own-complaint-unread-dot"]'),
  ).not.toBeInTheDocument()
})
