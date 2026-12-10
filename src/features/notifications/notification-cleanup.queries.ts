import { queryOptions } from '@tanstack/react-query'
import { getNotificationCleanupPreview } from './notification-cleanup.functions'
import type { NotificationRetentionPeriod } from './notification-cleanup.schemas'

export const notificationCleanupKeys = {
  all: (actorId: string) => ['notification-cleanup', actorId] as const,
  preview: (actorId: string, retentionPeriod: NotificationRetentionPeriod) =>
    [...notificationCleanupKeys.all(actorId), retentionPeriod] as const,
}

export const notificationCleanupPreviewQuery = (
  actorId: string,
  retentionPeriod: NotificationRetentionPeriod,
) =>
  queryOptions({
    queryKey: notificationCleanupKeys.preview(actorId, retentionPeriod),
    queryFn: () => getNotificationCleanupPreview({ data: { retentionPeriod } }),
    staleTime: 0,
    retry: false,
  })
