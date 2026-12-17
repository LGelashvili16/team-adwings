import {
  IconLayoutDashboard,
  IconClock,
  IconCalendarStats,
  IconCalendarWeek,
  IconCalendarOff,
  IconBell,
  IconSpeakerphone,
  IconUserCircle,
  IconLock,
  IconCalendarCog,
  IconWallet,
  IconUsers,
  IconUser,
  IconCalendarCheck,
  IconLuggage,
  IconMailPlus,
  IconKey,
  IconChecklist,
  IconCalendarPause,
  IconShieldLock,
  IconBellCog,
  IconMapPin,
  IconGps,
  IconUserShield,
  IconMessageReport,
  IconBook2,
} from '@tabler/icons-react'
import type { Permission } from '#/lib/authorization/permissions'

export const navigationItems = [
  // Personal workspace (high priority first)
  {
    to: '/dashboard',
    icon: IconLayoutDashboard,
    label: 'მთავარი',
    permission: null,
  },
  {
    to: '/jobs',
    icon: IconMapPin,
    label: 'სამუშაოების რუკა',
    permission: null,
  },
  {
    to: '/attendance',
    icon: IconClock,
    label: 'დასწრება',
    permission: null,
  },
  { to: '/payroll', icon: IconWallet, label: 'ხელფასი', permission: null },
  {
    to: '/leave',
    icon: IconCalendarOff,
    label: 'შვებულება & ბიულეტენი',
    permission: null,
  },
  {
    to: '/schedule',
    icon: IconCalendarWeek,
    label: 'ჩემი განრიგი',
    permission: null,
  },
  {
    to: '/notifications',
    icon: IconBell,
    label: 'შეტყობინებები',
    permission: null,
  },
  {
    to: '/announcements',
    icon: IconSpeakerphone,
    label: 'განცხადებები',
    permission: null,
  },
  {
    to: '/complaints',
    icon: IconMessageReport,
    label: 'საჩივრები',
    permission: null,
  },
  {
    to: '/timesheets',
    secondary: true,
    icon: IconCalendarStats,
    label: 'სამუშაო საათები',
    permission: null,
  },
  {
    to: '/settings/profile',
    secondary: true,
    icon: IconUserCircle,
    label: 'ჩემი პროფილი',
    permission: null,
  },
  {
    to: '/settings/security',
    secondary: true,
    icon: IconLock,
    label: 'ანგარიშის უსაფრთხოება',
    permission: null,
  },
  // Management (high priority first)
  {
    to: '/manage/payroll/monthly',
    icon: IconWallet,
    label: 'ხელფასები',
    permission: 'payroll.read.all',
  },
  {
    // Attendance reviewers without payroll access reach the same live salaries table.
    to: '/manage/payroll/monthly',
    icon: IconChecklist,
    label: 'ხელფასების გადამოწმება',
    permission: ['payroll.attendance.review', 'payroll.gps.review'],
    hideWhenHasPermission: 'payroll.read.all',
  },
  {
    to: '/manage/attendance',
    icon: IconClock,
    label: 'დასწრებები',
    permission: [
      'attendance.read.all',
      'attendance.read.team',
      'timesheets.review.team',
    ],
  },
  {
    to: '/manage/employees',
    icon: IconUser,
    label: 'თანამშრომლები',
    permission: 'employees.manage',
  },
  {
    to: '/manage/teams',
    icon: IconUsers,
    label: 'გუნდები',
    permission: 'teams.manage',
  },
  {
    to: '/manage/gps',
    icon: IconGps,
    label: 'GPS მოწყობილობები',
    permission: 'gps.read',
  },
  {
    to: '/manage/devices',
    icon: IconShieldLock,
    label: 'დასწრების მოწყობილობები',
    permission: 'attendance.devices.manage',
  },
  {
    to: '/manage/leave',
    icon: IconCalendarCheck,
    label: 'შვებულება & ბიულეტენი',
    permission: 'leave.review',
  },
  {
    to: '/manage/business-trips',
    icon: IconLuggage,
    label: 'მივლინება',
    permission: 'business_trips.manage',
  },
  {
    to: '/manage/schedule',
    icon: IconCalendarCog,
    label: 'სამუშაო განრიგი',
    permission: 'attendance.configure',
  },
  {
    to: '/manage/announcements',
    icon: IconSpeakerphone,
    label: 'განცხადებების მართვა',
    permission: 'announcements.manage',
  },
  {
    to: '/manage/complaints',
    icon: IconMessageReport,
    label: 'საჩივრების მართვა',
    permission: ['complaints.review.all', 'complaints.review.assigned'],
  },
  {
    to: '/manage/guide',
    icon: IconBook2,
    label: 'სახელმძღვანელო',
    permission: 'guide.read',
  },
  // Administration (high priority first)
  {
    to: '/admin/access',
    icon: IconUserShield,
    label: 'მომხმარებლების წვდომა',
    permission: 'users.manage',
  },
  {
    to: '/admin/roles',
    icon: IconKey,
    label: 'როლები და უფლებები',
    permission: 'roles.manage',
  },
  {
    to: '/admin/settings/security',
    icon: IconShieldLock,
    label: 'უსაფრთხოების პოლიტიკა',
    permission: 'security.configure',
  },
  {
    to: '/admin/settings/notifications',
    icon: IconBellCog,
    label: 'შეტყობინებების პარამეტრები',
    permission: 'notifications.configure',
  },
  {
    to: '/admin/invitations',
    icon: IconMailPlus,
    label: 'მოწვევები',
    permission: 'invitations.manage',
  },
  {
    to: '/admin/settings/approvals',
    icon: IconChecklist,
    label: 'დადასტურების წესები',
    permission: 'approvals.configure',
  },
  {
    to: '/admin/settings/leave',
    icon: IconCalendarPause,
    label: 'შვებულების წესები',
    permission: 'leave.configure',
  },
  {
    to: '/admin/locations',
    icon: IconMapPin,
    label: 'სამუშაო ადგილები',
    permission: 'locations.manage',
  },
] as const satisfies ReadonlyArray<{
  to: string
  label: string
  icon: typeof IconLayoutDashboard
  permission: Permission | ReadonlyArray<Permission> | null
  hideWhenHasPermission?: Permission
  secondary?: boolean
}>

export function isNavigationItemActive(pathname: string, destination: string) {
  const path = pathname.replace(/\/$/, '')
  if (
    destination === '/manage/payroll' ||
    destination === '/manage/payroll/monthly'
  )
    return path === '/manage/payroll' || path.startsWith('/manage/payroll/')
  if (destination === '/attendance') {
    return (
      path === '/attendance' ||
      path.startsWith('/attendance/') ||
      path === '/timesheets' ||
      path.startsWith('/timesheets/')
    )
  }
  if (
    destination === '/manage/employees' ||
    destination === '/manage/attendance' ||
    destination === '/manage/gps' ||
    destination === '/manage/business-trips'
  ) {
    return path === destination || path.startsWith(`${destination}/`)
  }
  return path === destination
}
