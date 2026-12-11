import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconAppWindow,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
} from '@tabler/icons-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Spinner } from '#/components/ui/spinner'
import { markAnnouncement } from '../announcements.functions'
import { activeBannersQuery, announcementKeys } from '../announcements.queries'
import type { ActiveAnnouncementBanner as BannerItem } from '../announcements.types'
import { AnnouncementBannerView } from './announcement-banner-view'
import { AnnouncementReader } from './announcement-reader'

const quietButton =
  'text-current hover:bg-current/10 hover:text-current focus-visible:ring-current/25'

/**
 * Top-of-app banner for unread banner announcements. One banner is shown at a time, most
 * severe first; the pager reaches the others. Confirming marks the announcement read on the
 * server, so it stays hidden on every device. დაწვრილებით opens the full text in the reader
 * window over the current page; reading it there hides the banner too. The shell reveals and collapses smoothly
 * (see `.announcement-banner` in styles.css) and keeps the last banner rendered while closing.
 */
export function ActiveAnnouncementBanner({ actorId }: { actorId: string }) {
  const client = useQueryClient()
  const query = useQuery(activeBannersQuery(actorId))
  const items = query.data ?? []
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [reading, setReading] = useState<BannerItem | null>(null)
  const currentIndex = Math.max(
    0,
    items.findIndex((item) => item.id === selectedId),
  )
  const current = items.at(currentIndex) ?? null
  // Retain the last banner during the closing transition; adjusted during render, not in an effect.
  const [lastShown, setLastShown] = useState<BannerItem | null>(null)
  if (current && current !== lastShown) setLastShown(current)
  const mutation = useMutation({
    mutationFn: async (id: string) => {
      const result = await markAnnouncement({ data: { id, action: 'read' } })
      if (!result.ok) throw new Error(result.message)
    },
    onSuccess: async (_, id) => {
      const remaining = items.filter((item) => item.id !== id)
      client.setQueryData(activeBannersQuery(actorId).queryKey, remaining)
      // The closing banner becomes inert; keep keyboard focus inside the page.
      if (remaining.length === 0)
        document.getElementById('main-content')?.focus()
      toast.success('განცხადება მონიშნულია წაკითხულად.')
      await client.invalidateQueries({
        queryKey: announcementKeys.all(actorId),
      })
    },
    onError: () => toast.error('მონიშვნა ვერ მოხერხდა. სცადეთ ხელახლა.'),
    retry: false,
  })
  const display = current ?? lastShown
  // The reader outlives the banner: reading there can remove the last banner while it is open.
  const reader = reading ? (
    <AnnouncementReader
      key={reading.id}
      id={reading.id}
      preview={reading}
      actorId={actorId}
      onClose={() => {
        setReading(null)
        // Focus would return to the banner link, which is inert once the last banner is read.
        const banners = client.getQueryData(
          activeBannersQuery(actorId).queryKey,
        )
        if (!banners?.length) document.getElementById('main-content')?.focus()
      }}
    />
  ) : null
  if (!display) return reader
  const open = current !== null
  const total = items.length
  function select(offset: number) {
    const next = items.at(currentIndex + offset)
    if (next) setSelectedId(next.id)
  }
  return (
    <>
      <section
        aria-label="მნიშვნელოვანი განცხადება"
        data-state={open ? 'open' : 'closed'}
        inert={!open}
        className="announcement-banner shrink-0"
        onTransitionEnd={(event) => {
          if (!open && event.target === event.currentTarget) setLastShown(null)
        }}
      >
        <div className="min-h-0 overflow-hidden">
          <AnnouncementBannerView
            id={display.id}
            title={display.title}
            excerpt={display.excerpt}
            banner={display.banner}
            controls={
              <>
                {total > 1 ? (
                  <div
                    role="group"
                    aria-label="ბანერების გადართვა"
                    className="flex items-center"
                  >
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className={quietButton}
                      aria-label="წინა განცხადება"
                      disabled={currentIndex === 0}
                      onClick={() => select(-1)}
                    >
                      <IconChevronLeft aria-hidden="true" />
                    </Button>
                    <span className="min-w-10 text-center text-xs font-medium tabular-nums">
                      <span className="sr-only">განცხადება </span>
                      {currentIndex + 1} / {total}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className={quietButton}
                      aria-label="შემდეგი განცხადება"
                      disabled={currentIndex >= total - 1}
                      onClick={() => select(1)}
                    >
                      <IconChevronRight aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
                <div className="ml-auto flex items-center gap-2">
                  <Button
                    variant="link"
                    size="sm"
                    aria-haspopup="dialog"
                    onClick={() => setReading(display)}
                    className="h-auto px-0 text-xs font-semibold text-current focus-visible:ring-current/25"
                  >
                    დაწვრილებით
                    <IconAppWindow
                      aria-hidden="true"
                      className="hidden size-icon-sm @xl:block"
                    />
                  </Button>
                  <Button
                    variant="outline"
                    depth="raised"
                    size="sm"
                    className="text-foreground"
                    disabled={mutation.isPending}
                    aria-busy={mutation.isPending}
                    onClick={() => mutation.mutate(display.id)}
                  >
                    {mutation.isPending ? (
                      <Spinner data-icon="inline-start" aria-hidden="true" />
                    ) : (
                      <IconCheck data-icon="inline-start" aria-hidden="true" />
                    )}
                    გასაგებია
                  </Button>
                </div>
              </>
            }
          />
        </div>
      </section>
      {reader}
    </>
  )
}
