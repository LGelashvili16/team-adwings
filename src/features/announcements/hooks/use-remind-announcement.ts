import {
  useMutation,
  useMutationState,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'
import { remindAnnouncement } from '../announcements.functions'
import { announcementKeys } from '../announcements.queries'

const fallbackMessage = 'განცხადება ხელახლა ვერ გამოჩნდა. სცადეთ ხელახლა.'

/** Shows a modal or banner again to every recipient and refreshes this manager's announcement caches. */
export function useRemindAnnouncement(actorId: string) {
  const client = useQueryClient()
  const mutationKey = [...announcementKeys.all(actorId), 'remind']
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
      const result = await remindAnnouncement({ data: { id } }).catch(() => {
        throw new Error(fallbackMessage)
      })
      if (!result.ok) throw new Error(result.message)
      return result.value
    },
    onSuccess: async () => {
      toast.success('განცხადება ხელახლა გამოჩნდება ყველა მიმღებთან.')
      await client.invalidateQueries({
        queryKey: announcementKeys.all(actorId),
      })
    },
    onError: (error) => toast.error(error.message || fallbackMessage),
  })
  return { ...mutation, pendingIds }
}
