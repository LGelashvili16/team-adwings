import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { MAX_VISIBLE_BANNERS } from '../announcements.banner'
import { activeBannersQuery } from '../announcements.queries'
import type { ActiveAnnouncementBanner as BannerItem } from '../announcements.types'
import { ActiveAnnouncementBannerRow } from './active-announcement-banner-row'
import { AnnouncementReader } from './announcement-reader'

type ShownBanner = { item: BannerItem; open: boolean }

/**
 * Rows to render: the visible banners, plus banners that just left the list, kept closed at
 * their place until their collapse transition ends.
 */
function reconcileShown(
  previous: Array<ShownBanner>,
  visible: Array<BannerItem>,
): Array<ShownBanner> {
  const visibleIds = new Set(visible.map((item) => item.id))
  const rows = visible.map((item) => ({ item, open: true }))
  previous.forEach((entry, index) => {
    if (visibleIds.has(entry.item.id)) return
    rows.splice(Math.min(index, rows.length), 0, {
      item: entry.item,
      open: false,
    })
  })
  return rows
}
function sameRows(left: Array<ShownBanner>, right: Array<ShownBanner>) {
  return (
    left.length === right.length &&
    left.every(
      (entry, index) =>
        entry.item === right[index].item && entry.open === right[index].open,
    )
  )
}

/**
 * Top-of-app stack of unread banner announcements: up to MAX_VISIBLE_BANNERS at once, most
 * severe first (the server orders them). Further banners wait and move up as the shown ones are
 * confirmed. დაწვრილებით opens the full text in the reader window over the current page;
 * reading it there hides that banner too.
 */
export function ActiveAnnouncementBanner({ actorId }: { actorId: string }) {
  const client = useQueryClient()
  const query = useQuery(activeBannersQuery(actorId))
  const items = query.data ?? []
  const visible = items.slice(0, MAX_VISIBLE_BANNERS)
  const waiting = items.length - visible.length
  const sectionRef = useRef<HTMLElement>(null)
  const [reading, setReading] = useState<BannerItem | null>(null)
  // Adjusted during render, not in an effect, so closing rows stay mounted for their transition.
  const [shown, setShown] = useState<Array<ShownBanner>>([])
  const nextShown = reconcileShown(shown, visible)
  if (!sameRows(nextShown, shown)) setShown(nextShown)

  function moveFocusFrom(id: string) {
    const section = sectionRef.current
    const row = section?.querySelector(`[data-banner-id="${id}"]`)
    // Rescue focus held by the closing, now inert, row, or already dropped to the body because
    // its confirm button was disabled while saving; never steal focus the user moved elsewhere.
    const active = document.activeElement
    if (active && active !== document.body && !row?.contains(active)) return
    const next = section?.querySelector<HTMLElement>(
      `[data-banner-id][data-state="open"]:not([data-banner-id="${id}"]) [data-banner-confirm]`,
    )
    if (next) next.focus()
    else document.getElementById('main-content')?.focus()
  }

  // The reader outlives the banner: reading there can remove the last banner while it is open.
  const reader = reading ? (
    <AnnouncementReader
      key={reading.id}
      id={reading.id}
      preview={reading}
      actorId={actorId}
      onClose={() => {
        setReading(null)
        // Focus would return to the banner link, which is inert once that banner is read.
        const banners = client.getQueryData(
          activeBannersQuery(actorId).queryKey,
        )
        if (!banners?.some((banner) => banner.id === reading.id)) {
          document.getElementById('main-content')?.focus()
        }
      }}
    />
  ) : null
  if (shown.length === 0) return reader
  const open = shown.some((entry) => entry.open)
  return (
    <>
      <section
        ref={sectionRef}
        aria-label="მნიშვნელოვანი განცხადებები"
        data-state={open ? 'open' : 'closed'}
        className="shrink-0"
      >
        {shown.map((entry) => (
          <ActiveAnnouncementBannerRow
            key={entry.item.id}
            actorId={actorId}
            item={entry.item}
            open={entry.open}
            onRead={setReading}
            onConfirmed={moveFocusFrom}
            onClosed={(id) =>
              setShown((rows) =>
                rows.filter((row) => row.open || row.item.id !== id),
              )
            }
          />
        ))}
        {waiting > 0 ? (
          <p className="border-b bg-muted/40 px-4 py-1.5 text-xs text-muted-foreground md:px-5">
            რიგში კიდევ {waiting} ბანერია. ზემოთ მოცემულის დადასტურებისას
            შემდეგი გამოჩნდება.
          </p>
        ) : null}
      </section>
      {reader}
    </>
  )
}
