import { Fragment, useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { IconArrowDown } from '@tabler/icons-react'
import { SESSION_ANCHOR_ATTRIBUTE } from './session-chain'
import type { SessionChainLink, SessionChainRun } from './session-chain'

type Bracket = { key: string; top: number; height: number }

/** Vertical centre of a link's two session bars, relative to the run. */
function measureBrackets(
  run: HTMLElement,
  links: readonly SessionChainLink[],
): Bracket[] {
  const runTop = run.getBoundingClientRect().top
  const anchorCentre = (date: string, sessionId: string) => {
    const anchor = run.querySelector(
      `[data-review-date="${CSS.escape(date)}"] [${SESSION_ANCHOR_ATTRIBUTE}="${CSS.escape(sessionId)}"]`,
    )
    if (!anchor) return null
    const box = anchor.getBoundingClientRect()
    return Math.round(box.top + box.height / 2 - runTop)
  }
  return links.flatMap((link) => {
    const top = anchorCentre(link.fromDate, link.sessionId)
    const bottom = anchorCentre(link.toDate, link.sessionId)
    if (top === null || bottom === null || bottom <= top) return []
    return [
      { key: `${link.sessionId}:${link.fromDate}`, top, height: bottom - top },
    ]
  })
}

function linksFromKey(key: string): SessionChainLink[] {
  if (!key) return []
  return key.split(',').flatMap((part) => {
    const [sessionId, fromDate, toDate] = part.split('|')
    return sessionId && fromDate && toDate
      ? [{ sessionId, fromDate, toDate }]
      : []
  })
}

const sameBrackets = (a: readonly Bracket[], b: readonly Bracket[]) =>
  a.length === b.length &&
  a.every(
    (bracket, index) =>
      bracket.key === b[index]?.key &&
      bracket.top === b[index]?.top &&
      bracket.height === b[index]?.height,
  )

/** Text between two chained cards; it also tells screen readers why the cards belong together. */
function SessionChainLabel() {
  return (
    <p className="text-caption flex h-8 items-center gap-1.5 pl-3">
      <IconArrowDown className="size-icon-xs" aria-hidden="true" />
      სესია გრძელდება მომდევნო დღეს
    </p>
  )
}

/**
 * Renders the cards of one run. When an overnight session joins two cards, a rounded bracket in
 * the left gutter runs from the session bar on the first card to the same session's bar on the
 * next, so the pair reads as one piece of work split at midnight.
 */
export function SessionChainRunView<TEntry>({
  run,
  entryKey,
  renderEntry,
}: {
  run: SessionChainRun<TEntry>
  entryKey: (entry: TEntry) => string
  renderEntry: (entry: TEntry) => ReactNode
}) {
  const [brackets, setBrackets] = useState<Bracket[]>([])
  // The run is rebuilt on every render, so the ref callback depends on a stable text key.
  const linksKey = run.links
    .map((link) => [link.sessionId, link.fromDate, link.toDate].join('|'))
    .join(',')

  // The bars' positions are browser layout, which React does not know: a ResizeObserver
  // re-measures whenever the run changes size, for example when a decision form opens.
  const measureRef = useCallback(
    (node: HTMLDivElement | null) => {
      const links = linksFromKey(linksKey)
      if (!node || links.length === 0) return
      const measure = () => {
        const next = measureBrackets(node, links)
        setBrackets((current) => (sameBrackets(current, next) ? current : next))
      }
      measure()
      if (typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(measure)
      observer.observe(node)
      return () => observer.disconnect()
    },
    [linksKey],
  )

  if (run.links.length === 0) {
    return run.entries.map((entry) => (
      <Fragment key={entryKey(entry)}>{renderEntry(entry)}</Fragment>
    ))
  }

  return (
    <div ref={measureRef} className="relative flex flex-col">
      {brackets.map((bracket) => (
        <span
          key={bracket.key}
          aria-hidden="true"
          style={{ top: bracket.top, height: bracket.height }}
          className="pointer-events-none absolute -left-3.5 w-3.5 rounded-l-lg border-2 border-r-0 border-muted-foreground/80"
        />
      ))}
      {run.entries.map((entry, index) => (
        <Fragment key={entryKey(entry)}>
          {index > 0 ? <SessionChainLabel /> : null}
          {renderEntry(entry)}
        </Fragment>
      ))}
    </div>
  )
}
