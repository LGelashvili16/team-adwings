import { useMutation, useQueryClient } from '@tanstack/react-query'
import { IconAppWindow, IconCheck } from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { markAnnouncement } from '../announcements.functions'
import { activeBannersQuery, announcementKeys } from '../announcements.queries'
import type { ActiveAnnouncementBanner as BannerItem } from '../announcements.types'
import { AnnouncementBannerView } from './announcement-banner-view'

/**
 * One banner in the stack, with its own confirmation. გასაგებია marks the announcement read on
 * the server, so it stays hidden on every device; the row then collapses on its own while the
 * others stay (see `.announcement-banner` in styles.css). The row stays mounted while closing.
 */
export function ActiveAnnouncementBannerRow({
  actorId,
  item,
  open,
  onRead,
  onClosed,
  onConfirmed,
}: {
  actorId: string
  item: BannerItem
  open: boolean
  onRead: (item: BannerItem) => void
  onClosed: (id: string) => void
  onConfirmed: (id: string) => void
}) {
  const client = useQueryClient()
  const mutation = useMutation({
    mutationFn: async () => {
      const result = await markAnnouncement({
        data: { id: item.id, action: 'read' },
      })
      if (!result.ok) throw new Error(result.message)
    },
    onSuccess: async () => {
      // Functional update: other rows may have been confirmed since this one rendered.
      client.setQueryData(activeBannersQuery(actorId).queryKey, (current) =>
        current?.filter((banner) => banner.id !== item.id),
      )
      onConfirmed(item.id)
      toast.success('განცხადება მონიშნულია წაკითხულად.')
      await client.invalidateQueries({
        queryKey: announcementKeys.all(actorId),
      })
    },
    onError: () => toast.error('მონიშვნა ვერ მოხერხდა. სცადეთ ხელახლა.'),
    retry: false,
  })
  return (
    <div
      data-banner-id={item.id}
      data-state={open ? 'open' : 'closed'}
      inert={!open}
      className="announcement-banner"
      onTransitionEnd={(event) => {
        if (!open && event.target === event.currentTarget) onClosed(item.id)
      }}
    >
      <div className="min-h-0 overflow-hidden">
        <AnnouncementBannerView
          id={item.id}
          title={item.title}
          excerpt={item.excerpt}
          banner={item.banner}
          controls={
            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="link"
                size="sm"
                aria-haspopup="dialog"
                onClick={() => onRead(item)}
                className="h-auto px-0 text-xs font-semibold text-current focus-visible:ring-current/25"
              >
                დაწვრილებით
                <IconAppWindow
                  aria-hidden="true"
                  className="hidden size-icon-sm @xl:block"
                />
              </Button>
              <Button
                data-banner-confirm
                variant="outline"
                depth="raised"
                size="sm"
                className="text-foreground"
                disabled={mutation.isPending}
                aria-busy={mutation.isPending}
                onClick={() => mutation.mutate()}
              >
                {mutation.isPending ? (
                  <Spinner data-icon="inline-start" aria-hidden="true" />
                ) : (
                  <IconCheck data-icon="inline-start" aria-hidden="true" />
                )}
                გასაგებია
              </Button>
            </div>
          }
        />
      </div>
    </div>
  )
}
