import {
  useMutation,
  useMutationState,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  clearOwnNotificationsPopup,
  markOwnNotifications,
  markOwnNotificationsAsUnseen,
  markAllOwnNotifications,
  removeAllOwnNotifications,
  removeOwnNotification,
} from '../notifications.functions'
import { notificationKeys } from '../notifications.queries'

export function useClearNotificationsPopup(actorId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [...notificationKeys.own(actorId), 'clear-popup'],
    mutationFn: async () => {
      const result = await clearOwnNotificationsPopup({ data: {} })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    onSuccess: async () => {
      toast.success('შეტყობინებები გასუფთავდა.')
      await client.invalidateQueries({
        queryKey: notificationKeys.own(actorId),
      })
    },
    onError: () => toast.error('გასუფთავება ვერ მოხერხდა. სცადეთ ხელახლა.'),
  })
}

export function useDeleteNotification(actorId: string) {
  const client = useQueryClient()
  const pendingIds = useMutationState({
    filters: {
      mutationKey: [...notificationKeys.own(actorId), 'delete'],
      status: 'pending',
    },
    select: (mutation) =>
      typeof mutation.state.variables === 'string'
        ? [mutation.state.variables]
        : [],
  }).flat()
  const mutation = useMutation({
    mutationKey: [...notificationKeys.own(actorId), 'delete'],
    mutationFn: async (id: string) => {
      const result = await removeOwnNotification({ data: { id } })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    onSuccess: async () => {
      toast.success('შეტყობინება წაიშალა.')
      await client.invalidateQueries({
        queryKey: notificationKeys.own(actorId),
      })
    },
    onError: (error) =>
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : 'შეტყობინება ვერ წაიშალა. სცადეთ ხელახლა.',
      ),
  })
  return { ...mutation, pendingIds }
}

export function useDeleteAllNotifications(actorId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [...notificationKeys.own(actorId), 'delete-all'],
    mutationFn: async () => {
      const result = await removeAllOwnNotifications({ data: {} })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    onSuccess: async () => {
      toast.success('ყველა შეტყობინება წაიშალა.')
      await client.invalidateQueries({
        queryKey: notificationKeys.own(actorId),
      })
    },
    onError: (error) =>
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : 'შეტყობინებები ვერ წაიშალა. სცადეთ ხელახლა.',
      ),
  })
}

export function useMarkNotificationsSeen(actorId: string) {
  return useNotificationSeenState(actorId, true)
}

export function useMarkNotificationsUnseen(actorId: string) {
  return useNotificationSeenState(actorId, false)
}

export function useMarkAllNotificationsSeen(actorId: string) {
  return useNotificationSeenState(actorId, true, true)
}

function useNotificationSeenState(actorId: string, seen: boolean, all = false) {
  const client = useQueryClient()
  const pendingIds = useMutationState({
    filters: {
      mutationKey: [...notificationKeys.own(actorId), 'mark-seen'],
      status: 'pending',
    },
    select: (mutation) => {
      const ids = mutation.state.variables
      return Array.isArray(ids)
        ? ids.filter((id): id is string => typeof id === 'string')
        : []
    },
  }).flat()
  const mutation = useMutation({
    mutationKey: [...notificationKeys.own(actorId), 'mark-seen'],
    mutationFn: async (ids: Array<string>) => {
      const action = seen ? markOwnNotifications : markOwnNotificationsAsUnseen
      const result = all
        ? await markAllOwnNotifications({ data: {} })
        : await action({ data: { ids } })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    onSuccess: async () => {
      toast.success(
        seen
          ? 'შეტყობინებები ნანახად მოინიშნა.'
          : 'შეტყობინებები წაუკითხავად მოინიშნა.',
      )
      await client.invalidateQueries({
        queryKey: notificationKeys.own(actorId),
      })
    },
    onError: () => toast.error('მონიშვნა ვერ მოხერხდა. სცადეთ ხელახლა.'),
  })
  return { ...mutation, pendingIds }
}

/**
 * Opening a notification is the acknowledgement: the navigation itself confirms the action,
 * so only a failure is announced. The unread count and every list refresh after the write.
 */
export function useOpenNotification(actorId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [...notificationKeys.own(actorId), 'open'],
    mutationFn: async (id: string) => {
      const result = await markOwnNotifications({ data: { ids: [id] } })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    onSettled: () =>
      client.invalidateQueries({ queryKey: notificationKeys.own(actorId) }),
    onError: () =>
      toast.error('შეტყობინება ნანახად ვერ მოინიშნა. სცადეთ ხელახლა.'),
  })
}
