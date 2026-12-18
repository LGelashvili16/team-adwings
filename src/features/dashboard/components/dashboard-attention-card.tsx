import {
  IconArrowUpRight,
  IconChevronRight,
  IconCircleCheck,
} from '@tabler/icons-react'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { cn } from '#/lib/utils'
import type { Icon } from '@tabler/icons-react'
import type { ReactNode } from 'react'

/** Semantic tone of an attention card while it has items; a clear card is always neutral. */
export type AttentionTone = 'red' | 'yellow'

const toneClass = {
  red: 'bg-badge-red text-badge-red-foreground',
  yellow: 'bg-badge-yellow text-badge-yellow-foreground',
} as const satisfies Record<AttentionTone, string>

/**
 * Calm summary card in the Apple manner: one icon tile, one large number with a quiet caption
 * and a short list of who needs action. The accent colour appears only while something is
 * waiting, so a clear day reads as quiet rather than as another coloured block.
 */
export function AttentionCard({
  title,
  icon: HeaderIcon,
  tone,
  count,
  countCaption,
  countDetail,
  clearText,
  headerLink,
  children,
  footer,
}: {
  title: string
  icon: Icon
  tone: AttentionTone
  count: number
  countCaption: string
  /** Optional quiet second line under the number, such as the period it covers. */
  countDetail?: string
  clearText: string
  headerLink?: ReactNode
  children?: ReactNode
  footer?: ReactNode
}) {
  const waiting = count > 0
  return (
    // h-full lets the dashboard row stretch the card to its neighbour column; it has no effect
    // where the parent has no set height.
    <Card size="sm" className="h-full rounded-2xl">
      <CardHeader>
        <div className="flex items-center justify-between gap-control-gap">
          <CardTitle className="text-card-title flex min-w-0 items-center gap-control-gap">
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-(--duration-normal) md:size-9 md:rounded-xl',
                waiting ? toneClass[tone] : 'bg-muted text-muted-foreground',
              )}
            >
              <HeaderIcon
                className="size-icon-md md:size-icon-lg"
                aria-hidden="true"
              />
            </span>
            <span className="min-w-0">{title}</span>
          </CardTitle>
          {headerLink}
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {waiting ? (
          <>
            <div className="flex flex-col gap-0.5">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-metric tracking-tight tabular-nums">
                  {count}
                </span>
                <span className="text-caption text-muted-foreground">
                  {countCaption}
                </span>
              </p>
              {countDetail ? (
                <p className="text-caption text-muted-foreground">
                  {countDetail}
                </p>
              ) : null}
            </div>
            {children}
            {/* Pinned to the bottom when the card is stretched, so the list stays at the top. */}
            {footer ? <div className="mt-auto">{footer}</div> : null}
          </>
        ) : (
          <p className="flex items-center gap-2 rounded-xl bg-muted/40 px-3 py-3 text-body text-muted-foreground">
            <IconCircleCheck
              className="size-icon-md shrink-0 text-badge-green-foreground"
              aria-hidden="true"
            />
            {clearText}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

/** Grouped inset list, like a settings table: rows share one surface and hairline dividers. */
export function AttentionList({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <ul
      aria-label={label}
      className="flex flex-col divide-y divide-border/60 overflow-hidden rounded-xl bg-muted/40"
    >
      {children}
    </ul>
  )
}

/** One list row; the whole row is the link target, with the name first and quiet detail below. */
export function AttentionRow({
  name,
  detail,
  trailing,
  renderLink,
}: {
  name: string
  detail: string
  trailing?: ReactNode
  renderLink: (props: { className: string; children: ReactNode }) => ReactNode
}) {
  return (
    <li>
      {renderLink({
        className:
          'group/row flex min-h-control-touch items-center gap-3 px-3 py-2 transition-colors duration-(--duration-normal) hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset',
        children: (
          <>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-label">{name}</span>
              <span className="truncate text-caption text-muted-foreground">
                {detail}
              </span>
            </span>
            {trailing}
            <IconChevronRight
              className="size-icon-md shrink-0 text-muted-foreground/70 transition-colors group-hover/row:text-foreground"
              aria-hidden="true"
            />
          </>
        ),
      })}
    </li>
  )
}

/** Icon-only header link, matching the other dashboard cards. */
export const attentionHeaderLinkClass =
  'inline-flex size-control-sm shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function AttentionHeaderIcon() {
  return <IconArrowUpRight className="size-icon-md" aria-hidden="true" />
}
