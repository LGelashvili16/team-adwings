import { notificationDestinationSchema } from './notifications.schemas'
import type { NotificationDestination } from './notifications.schemas'

/** Only known application routes can be composed from persisted destination data. */
export function notificationDestination(input: unknown, actorId: string) {
  const parsed = notificationDestinationSchema.safeParse(input)
  if (!parsed.success) return null
  const value = parsed.data
  switch (value.kind) {
    case 'leave':
      return {
        to: value.review ? '/manage/leave' : '/leave',
        search: { requestId: value.requestId },
      } as const
    case 'schedule':
      return { to: '/schedule' } as const
    case 'job':
      return {
        to: '/jobs',
        search: { pin: value.jobId, view: 'list' },
      } as const
    case 'jobs':
      return { to: '/jobs' } as const
    case 'devices':
      return { to: '/manage/devices' } as const
    case 'security':
      return { to: '/settings/security' } as const
    case 'attendance_clock':
      return { to: '/attendance' } as const
    case 'payroll':
      return { to: '/payroll', search: { month: value.month } } as const
    case 'attendance':
      return value.userId === actorId
        ? ({
            to: '/timesheets',
            search: { month: value.workDate.slice(0, 7) },
          } as const)
        : ({
            to: '/manage/attendance/$userId',
            params: { userId: value.userId },
            search: { date: value.workDate },
          } as const)
  }
}

/** Current reader capabilities, derived on the server from the authenticated actor. */
export type NotificationViewer = {
  id: string
  /** Management area access, required by every `/manage` page. */
  manage: boolean
  /** Company-wide attendance reading. */
  attendanceCompany: boolean
  /** Attendance or timesheet reading limited to directly assigned employees. */
  attendanceTeam: boolean
  devices: boolean
  leaveReview: boolean
  complaintReview: boolean
}

/** Persisted inbox row fields needed to present one notification. */
export type NotificationRow = {
  title: string
  destination: unknown
  announcementId: string | null
  complaintId: string | null
  subjectUserId: string | null
  subjectName: string | null
  /** The reader is currently a direct attendance reviewer of the subject. */
  subjectAssigned: boolean
}

export type NotificationLink =
  | NonNullable<ReturnType<typeof notificationDestination>>
  | {
      to: '/announcements'
      search: { announcementId: string }
    }
  | {
      to: '/manage/complaints' | '/complaints'
      search: { complaintId: string }
    }

/**
 * Whether the reader may currently open another person's records for this destination.
 * Delivery chose authorized recipients, but grants and reviewer assignments can change later,
 * so names and management links are rechecked on every read. Target pages still authorize independently.
 */
function canOpenOtherPerson(
  destination: NotificationDestination,
  viewer: NotificationViewer,
  subjectAssigned: boolean,
) {
  if (!viewer.manage) return false
  switch (destination.kind) {
    case 'attendance':
      return (
        viewer.attendanceCompany || (viewer.attendanceTeam && subjectAssigned)
      )
    case 'devices':
      return viewer.devices
    case 'leave':
      return destination.review && viewer.leaveReview
    default:
      return false
  }
}

/** Legacy rows predate typed destinations; their titles are fixed workflow copy, never user input. */
function legacyLink(row: NotificationRow, viewer: NotificationViewer) {
  if (row.title === 'მოწყობილობის დადასტურება')
    return viewer.manage && viewer.devices
      ? ({ to: '/manage/devices' } as const)
      : null
  if (row.title.includes('მოწყობილობ'))
    return { to: '/settings/security' } as const
  if (row.title.includes('სამუშაოს დაწყებ') || row.title.includes('დასწრებ'))
    return { to: '/attendance' } as const
  if (row.title.includes('განრიგ')) return { to: '/schedule' } as const
  return null
}

/**
 * Server-side presentation: the only place an inbox row becomes a link and a visible subject name.
 * Returns no link when the reader cannot open the related page, and no name for the reader themself.
 */
export function presentNotification(
  row: NotificationRow,
  viewer: NotificationViewer,
): { link: NotificationLink | null; subjectName: string | null } {
  const parsed = notificationDestinationSchema.safeParse(row.destination)
  if (parsed.success) {
    const destination = parsed.data
    const aboutOther =
      (destination.kind === 'attendance' && destination.userId !== viewer.id) ||
      destination.kind === 'devices' ||
      (destination.kind === 'leave' && destination.review)
    const allowed =
      !aboutOther ||
      canOpenOtherPerson(destination, viewer, row.subjectAssigned)
    const showSubject =
      allowed &&
      aboutOther &&
      row.subjectUserId !== null &&
      row.subjectUserId !== viewer.id
    return {
      link: allowed ? notificationDestination(destination, viewer.id) : null,
      subjectName: showSubject ? row.subjectName?.trim() || null : null,
    }
  }
  if (row.announcementId)
    return {
      link: {
        to: '/announcements',
        search: { announcementId: row.announcementId },
      },
      subjectName: null,
    }
  // Complaint notifications never carry a subject: complaints may be anonymous.
  if (row.complaintId)
    return {
      link: {
        to:
          viewer.manage && viewer.complaintReview
            ? '/manage/complaints'
            : '/complaints',
        search: { complaintId: row.complaintId },
      },
      subjectName: null,
    }
  return { link: legacyLink(row, viewer), subjectName: null }
}
