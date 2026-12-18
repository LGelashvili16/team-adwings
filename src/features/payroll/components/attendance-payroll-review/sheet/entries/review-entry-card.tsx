import { Children, Fragment } from 'react'
import type { ReactNode } from 'react'
import { cn } from 'cn'
import { formatGeorgianWeekdayDate } from '#/features/payroll/attendance-payroll.calendar'

/**
 * The card's state. Only a waiting item gets a coloured border and a voided one a muted
 * surface; every other state is named by the status badge in the heading, so colour is never
 * the only signal.
 */
export type ReviewEntryTone =
  'attention' | 'adjusted' | 'settled' | 'rest' | 'neutral' | 'voided'

/**
 * Shared card for reviewable items and plain worked days: the heading, an inset
 * time-and-pay panel, then notes and actions.
 */
export function ReviewEntryCard({
  date,
  tone,
  children,
}: {
  /** Day of the card; links between the parts of an overnight session move focus here. */
  date: string
  tone: ReviewEntryTone
  children: ReactNode
}) {
  return (
    <article
      data-review-date={date}
      tabIndex={-1}
      className={cn(
        'flex scroll-my-4 flex-col gap-3 rounded-2xl border bg-background/70 p-3.5 shadow-card transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        tone === 'attention' && 'border-badge-yellow-foreground/35',
        tone === 'voided' && 'bg-muted/20',
      )}
    >
      {children}
    </article>
  )
}

/** Card heading: the date with one line of quiet metadata, and the amount with its time. */
export function ReviewEntryCardHeader({
  date,
  title,
  meta,
  aside,
  actions,
}: {
  date: string
  /** Replaces the date heading when the card already sits under its day, as in the review sheet. */
  title?: string
  /** Short facts joined by dots; the first is usually the single status badge. */
  meta: ReactNode
  aside: ReactNode
  /** Optional menu beside the amount, such as the day's attendance time correction. */
  actions?: ReactNode
}) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h4 className="text-label font-semibold text-foreground">
          {title ?? formatGeorgianWeekdayDate(date)}
        </h4>
        <EntryMeta>{meta}</EntryMeta>
      </div>
      <div className="flex shrink-0 items-start gap-1.5">
        <div className="flex flex-col items-end gap-0.5 text-right tabular-nums">
          {aside}
        </div>
        {actions}
      </div>
    </header>
  )
}

/** Inline facts separated by middle dots; empty children are skipped so no dot dangles. */
export function EntryMeta({ children }: { children: ReactNode }) {
  const items = Children.toArray(children).filter(Boolean)
  if (items.length === 0) return null
  return (
    <div className="text-caption flex flex-wrap items-center gap-x-1.5 gap-y-1 tabular-nums">
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 ? <span aria-hidden="true">·</span> : null}
          {item}
        </Fragment>
      ))}
    </div>
  )
}

/**
 * Groups when the time was worked (overnight session strips) with how it was paid (band rows)
 * in one inset panel, so the two read as a single record of the day.
 */
export function EntryTimePanel({
  sessionSpans,
  children,
}: {
  sessionSpans?: ReactNode
  children?: ReactNode
}) {
  const hasSpans = Children.toArray(sessionSpans).length > 0
  const hasRows = Children.toArray(children).length > 0
  if (!hasSpans && !hasRows) return null
  return (
    <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 bg-muted/25">
      {sessionSpans}
      {children}
    </div>
  )
}
