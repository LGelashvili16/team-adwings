import { IconArrowDown, IconArrowRight, IconArrowUp } from '@tabler/icons-react'
import { cn } from 'cn'
import { Button } from '#/components/ui/button'
import { formatSpanDate } from './session-span.presentation'
import type { SessionSpanView } from './session-span.presentation'

/** Moves to the first card of another day in the review sheet; it may be in another week group. */
function focusReviewDate(date: string) {
  const card = document.querySelector<HTMLElement>(
    `[data-review-date="${date}"]`,
  )
  if (!card) return
  const reduceMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches
  card.scrollIntoView({
    block: 'center',
    behavior: reduceMotion ? 'auto' : 'smooth',
  })
  card.focus({ preventScroll: true })
}

function PartLink({
  date,
  direction,
  reachable,
}: {
  date: string
  direction: 'previous' | 'next'
  /** False when the other part is filtered out or belongs to another month. */
  reachable: boolean
}) {
  const label =
    direction === 'previous'
      ? `სესიის დასაწყისი: ${formatSpanDate(date)}`
      : `სესიის გაგრძელება: ${formatSpanDate(date)}`
  if (!reachable) {
    return <span className="text-xs text-muted-foreground">{label}</span>
  }
  const Icon = direction === 'previous' ? IconArrowUp : IconArrowDown
  return (
    <Button
      type="button"
      variant="link"
      size="xs"
      className="h-auto p-0 text-muted-foreground hover:text-foreground"
      onClick={() => focusReviewDate(date)}
    >
      <Icon data-icon="inline-start" aria-hidden="true" />
      {label}
    </Button>
  )
}

/**
 * Shows that this day's time belongs to a session crossing midnight: the whole
 * session as a bar with this day's part solid, and a link to the other part.
 */
export function SessionSpanStrip({
  view,
  isDateVisible,
}: {
  view: SessionSpanView
  isDateVisible: (date: string) => boolean
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-muted/40 px-3 py-2.5">
      <div className="flex items-baseline justify-between gap-3 text-xs tabular-nums">
        <span className="inline-flex flex-wrap items-center gap-1 text-muted-foreground">
          <span>სესია · {view.startLabel}</span>
          <IconArrowRight className="size-3" aria-hidden="true" />
          <span className="sr-only"> - </span>
          <span>{view.endLabel}</span>
        </span>
        <span className="font-medium text-foreground">{view.totalLabel}</span>
      </div>
      <div aria-hidden="true" className="flex h-1.5 gap-0.5">
        {view.segments.map((segment) => (
          <span
            key={segment.date}
            style={{ flexGrow: segment.share }}
            className={cn(
              'basis-0 rounded-full',
              segment.current
                ? 'bg-muted-foreground'
                : 'bg-muted-foreground/25',
            )}
          />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="relative h-4 text-[11px] text-muted-foreground tabular-nums"
      >
        {view.ticks.map((tick) => (
          <span
            key={`${tick.share}:${tick.label}`}
            style={{ left: `${tick.share * 100}%` }}
            className={cn(
              'absolute top-0 whitespace-nowrap',
              tick.share === 0
                ? ''
                : tick.share === 1
                  ? '-translate-x-full'
                  : '-translate-x-1/2',
            )}
          >
            {tick.label}
          </span>
        ))}
      </div>
      <p className="sr-only">{view.partLabel}</p>
      {view.previousDate || view.nextDate ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {view.previousDate ? (
            <PartLink
              date={view.previousDate}
              direction="previous"
              reachable={isDateVisible(view.previousDate)}
            />
          ) : null}
          {view.nextDate ? (
            <PartLink
              date={view.nextDate}
              direction="next"
              reachable={isDateVisible(view.nextDate)}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
