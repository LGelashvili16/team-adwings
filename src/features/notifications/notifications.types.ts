import type { NotificationLink } from './notification-destination'

export type NotificationItem = {
  id: string
  title: string
  body: string
  /** Server-resolved page the notification is about; null when there is none or the reader may not open it. */
  link: NotificationLink | null
  /** Name of the person the notification concerns, shown only while the reader may still see them. */
  subjectName: string | null
  createdAt: string
  seenAt: string | null
}

export type NotificationList = {
  items: Array<NotificationItem>
  unseenCount: number
  totalCount: number
  hasMore: boolean
}
