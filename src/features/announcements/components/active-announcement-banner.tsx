import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  IconArrowRight,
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

const quietButton =
  'text-current hover:bg-current/10 hover:text-current focus-visible:ring-current/25'

/**
 * Top-of-app banner for unread banner announcements. One banner is shown at a time, most
 * severe first; the pager reaches the others. Confirming marks the announcement read on the
 * server, so it stays hidden on every device. The shell reveals and collapses smoothly
 * (see `.announcement-banner` in styles.css) and keeps the last banner rendered while closing.
 */
export function ActiveAnnouncementBanner({ actorId }: { actorId: string }) {
  const client = useQueryClient()
  const query = useQuery(activeBannersQuery(actorId))
  const items = query.data ?? []
  const [selectedId, setSelectedId] = useState<string | null>(null)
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
  if (!display) return null
  const open = current !== null
  const total = items.length
  function select(offset: number) {
    const next = items.at(currentIndex + offset)
    if (next) setSelectedId(next.id)
  }
  return (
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
                <Link
                  to="/announcements"
                  search={{ announcementId: display.id }}
                  className="group/link inline-flex items-center gap-1 rounded-sm text-xs font-semibold whitespace-nowrap underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-current/25"
                >
                  დაწვრილებით
                  <IconArrowRight
                    aria-hidden="true"
                    className="hidden size-icon-sm transition-transform @xl:block duration-(--duration-normal) ease-out motion-safe:group-hover/link:translate-x-0.5"
                  />
                </Link>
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
  )
}
