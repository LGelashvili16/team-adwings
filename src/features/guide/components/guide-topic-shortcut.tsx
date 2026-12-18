import { getRouteApi, Link } from '@tanstack/react-router'
import { IconArrowRight } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import { hasPermission } from '#/lib/authorization/permissions'
import type { Permission } from '#/lib/authorization/permissions'
import type { GuideTopicId } from '../guide.schemas'

const route = getRouteApi('/_authenticated/manage/guide')

/**
 * The page each topic explains, opened with the filter that topic talks about when there is one.
 * Null for a topic with no page in the app, such as the VPS servers.
 */
function shortcutFor(topic: GuideTopicId): {
  label: string
  /** Null when every signed-in account can open the page. */
  permission: Permission | null
  link: React.ReactElement
} | null {
  switch (topic) {
    case 'clock':
      return {
        label: 'დასწრებების გახსნა',
        permission: 'attendance.read.all',
        link: <Link to="/manage/attendance" />,
      }
    case 'auto-checkout':
      return {
        label: 'დასწრების წესები',
        permission: 'attendance.configure',
        link: <Link to="/manage/schedule" />,
      }
    case 'clock-block':
      return {
        label: 'დაბლოკილების ნახვა',
        permission: 'attendance.read.all',
        link: (
          <Link to="/manage/attendance" search={{ attendance: 'blocked' }} />
        ),
      }
    case 'review':
      return {
        label: 'გადასამოწმებლების ნახვა',
        permission: 'attendance.read.all',
        link: (
          <Link
            to="/manage/attendance"
            search={{ attendance: 'needs-check' }}
          />
        ),
      }
    case 'schedule':
      return {
        label: 'განრიგის გახსნა',
        permission: 'attendance.configure',
        link: <Link to="/manage/schedule" />,
      }
    case 'leave':
      return {
        label: 'მოთხოვნების გახსნა',
        permission: 'leave.review',
        link: <Link to="/manage/leave" />,
      }
    case 'business-trips':
      return {
        label: 'მივლინებების გახსნა',
        permission: 'business_trips.manage',
        link: <Link to="/manage/business-trips" />,
      }
    case 'payroll':
      return {
        label: 'ხელფასების გახსნა',
        permission: 'payroll.read.all',
        link: <Link to="/manage/payroll/monthly" />,
      }
    case 'employees':
      return {
        label: 'თანამშრომლების გახსნა',
        permission: 'employees.manage',
        link: <Link to="/manage/employees" search={{ page: 1 }} />,
      }
    case 'devices':
      return {
        label: 'მოწყობილობების გახსნა',
        permission: 'attendance.devices.manage',
        link: <Link to="/manage/devices" />,
      }
    case 'gps':
      return {
        label: 'GPS-ის გახსნა',
        permission: 'gps.read',
        link: <Link to="/manage/gps" />,
      }
    case 'timesheets':
      return {
        label: 'დასწრებების გახსნა',
        permission: 'attendance.read.all',
        link: <Link to="/manage/attendance" />,
      }
    case 'jobs':
      return {
        label: 'რუკის გახსნა',
        permission: null,
        link: <Link to="/jobs" />,
      }
    case 'teams':
      return {
        label: 'გუნდების გახსნა',
        permission: 'teams.manage',
        link: <Link to="/manage/teams" />,
      }
    case 'announcements':
      return {
        label: 'განცხადებების მართვა',
        permission: 'announcements.manage',
        link: <Link to="/manage/announcements" />,
      }
    case 'complaints':
      return {
        label: 'საჩივრების მართვა',
        permission: 'complaints.review.all',
        link: <Link to="/manage/complaints" />,
      }
    case 'notifications':
      return {
        label: 'შეტყობინებების გახსნა',
        permission: null,
        link: <Link to="/notifications" />,
      }
    case 'servers':
      return null
  }
}

/** Hidden when the reader lacks the page's permission, so the guide never links to a dead end. */
export function GuideTopicShortcut({ topic }: { topic: GuideTopicId }) {
  const { actor } = route.useRouteContext()
  const shortcut = shortcutFor(topic)
  if (!shortcut) return null
  if (shortcut.permission && !hasPermission(actor, shortcut.permission))
    return null
  return (
    <Button
      nativeButton={false}
      role="link"
      variant="outline"
      depth="raised"
      className="w-fit shrink-0"
      render={shortcut.link}
    >
      {shortcut.label}
      <IconArrowRight data-icon="inline-end" aria-hidden="true" />
    </Button>
  )
}
