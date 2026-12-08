import {
  useMutation,
  useMutationState,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'
import { notificationKeys } from '#/features/notifications/notifications.queries'
import { removeAnnouncement } from '../announcements.functions'
import { announcementKeys } from '../announcements.queries'

const fallbackMessage = 'განცხადება ვერ წაიშალა. სცადეთ ხელახლა.'

/** Deletes an announcement for every user and refreshes this actor's announcement and inbox caches. */
export function useDeleteAnnouncement(actorId: string) {
  const client = useQueryClient()
  const mutationKey = [...announcementKeys.all(actorId), 'delete']
  const pendingIds = useMutationState({
    filters: { mutationKey, status: 'pending' },
    select: (mutation) =>
      typeof mutation.state.variables === 'string'
        ? mutation.state.variables
        : null,
  }).filter((id): id is string => id !== null)
  const mutation = useMutation({
    mutationKey,
    mutationFn: async (id: string) => {
      // Transport and framework errors may be English; only service results carry Georgian copy.
      const result = await removeAnnouncement({ data: { id } }).catch(() => {
        throw new Error(fallbackMessage)
      })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    onSuccess: async () => {
      toast.success('განცხადება წაიშალა ყველა მომხმარებლისთვის.')
      await Promise.all([
        client.invalidateQueries({ queryKey: announcementKeys.all(actorId) }),
        client.invalidateQueries({ queryKey: notificationKeys.own(actorId) }),
      ])
    },
    onError: (error) => toast.error(error.message || fallbackMessage),
  })
  return { ...mutation, pendingIds }
}
