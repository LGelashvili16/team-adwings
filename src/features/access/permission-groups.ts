import {
  IconBuilding,
  IconClock,
  IconMapPin,
  IconMessageReport,
  IconShieldLock,
  IconUsers,
  IconWallet,
} from '@tabler/icons-react'
import type { Permission } from '#/lib/authorization/permissions'

/**
 * Every permission in exactly one business area, in display order. The role catalogue and the
 * individual exceptions editor share it, so a permission is always found in the same place.
 */
export const permissionGroups = [
  {
    id: 'workspace',
    label: 'მართვის სივრცე',
    icon: IconBuilding,
    permissions: ['manage.access', 'guide.read'],
  },
  {
    id: 'attendance',
    label: 'დასწრება და განრიგი',
    icon: IconClock,
    permissions: [
      'attendance.read.all',
      'attendance.read.team',
      'timesheets.review.team',
      'attendance.review.team',
      'attendance.review.self',
      'attendance.correct.all',
      'attendance.correct.self',
      'attendance.record.manage',
      'attendance.clock.assist',
      'attendance.configure',
      'attendance.devices.manage',
      'attendance.devices.approve.self',
    ],
  },
  {
    id: 'jobs',
    label: 'სამუშაოები, გუნდები და GPS',
    icon: IconMapPin,
    permissions: [
      'jobs.manage',
      'jobs.claim',
      'jobs.complete.manage',
      'jobs.edit.all',
      'jobs.assign',
      'teams.manage',
      'gps.read',
      'gps.manage',
    ],
  },
  {
    id: 'employees',
    label: 'თანამშრომლები და შვებულება',
    icon: IconUsers,
    permissions: [
      'employees.manage',
      'employees.employment.manage',
      'leave.review',
      'leave.configure',
      'leave.allowance.manage.self',
      'business_trips.manage',
    ],
  },
  {
    id: 'payroll',
    label: 'ხელფასები',
    icon: IconWallet,
    permissions: [
      'payroll.read.all',
      'payroll.manage',
      'payroll.terms.manage',
      'payroll.terms.manage.self',
      'payroll.configure',
      'payroll.attendance.review',
      'payroll.gps.review',
    ],
  },
  {
    id: 'communication',
    label: 'განცხადებები და საჩივრები',
    icon: IconMessageReport,
    permissions: [
      'announcements.manage',
      'complaints.review.all',
      'complaints.review.assigned',
      'complaints.read.confidential',
    ],
  },
  {
    id: 'administration',
    label: 'ადმინისტრირება',
    icon: IconShieldLock,
    permissions: [
      'admin.access',
      'users.manage',
      'roles.manage',
      'company.configure',
      'security.configure',
      'notifications.configure',
    ],
  },
] as const satisfies ReadonlyArray<{
  id: string
  label: string
  icon: typeof IconClock
  permissions: ReadonlyArray<Permission>
}>

export type PermissionGroup = {
  id: (typeof permissionGroups)[number]['id']
  label: string
  icon: typeof IconClock
  permissions: ReadonlyArray<Permission>
}
