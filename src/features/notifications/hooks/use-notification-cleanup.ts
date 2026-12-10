import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { cleanUpOldNotifications } from '../notification-cleanup.functions'
import { notificationCleanupKeys } from '../notification-cleanup.queries'
import { notificationKeys } from '../notifications.queries'
import type { NotificationCleanupInput } from '../notification-cleanup.schemas'

const cleanupFailedMessage = 'ძველი შეტყობინებები ვერ წაიშალა. სცადეთ ხელახლა.'
const countFormatter = new Intl.NumberFormat('ka-GE')

export function formatNotificationCount(value: number) {
  return countFormatter.format(value)
}

/** Permanently removes older notifications for every account, then refreshes the admin's own views. */
export function useNotificationCleanup(actorId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [...notificationCleanupKeys.all(actorId), 'run'],
    mutationFn: async (data: NotificationCleanupInput) => {
      // Transport and permission failures surface the same Georgian message as handled server errors.
      const result = await cleanUpOldNotifications({ data }).catch(() => null)
      if (!result?.ok) throw new Error(result?.message ?? cleanupFailedMessage)
      return result.value
    },
    retry: false,
    onSuccess: async ({ deletedCount }) => {
      toast.success(
        deletedCount > 0
          ? `წაიშალა ${formatNotificationCount(deletedCount)} ძველი შეტყობინება.`
          : 'წასაშლელი ძველი შეტყობინება აღარ მოიძებნა.',
      )
      // Other accounts refresh through their realtime notification signal.
      await Promise.all([
        client.invalidateQueries({
          queryKey: notificationCleanupKeys.all(actorId),
        }),
        client.invalidateQueries({ queryKey: notificationKeys.own(actorId) }),
      ])
    },
    onError: (error) => toast.error(error.message || cleanupFailedMessage),
  })
}
