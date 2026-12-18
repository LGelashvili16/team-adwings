import type { ReactNode } from 'react'
import { cn } from 'cn'

/**
 * The month title with its arrows above the days it controls: the month calendar, or the week
 * strip while a week is chosen. `stale` marks days that still belong to the previous month
 * while the next one loads; they are dimmed and cannot be pressed, but the arrows stay usable
 * so the reviewer can keep stepping.
 */
export function ReviewCalendarCard({
  monthControl,
  stale,
  children,
}: {
  monthControl: ReactNode
  stale: boolean
  children: ReactNode
}) {
  return (
    <section
      aria-label="კალენდარი"
      className="flex flex-col gap-2.5 rounded-xl border border-border/70 bg-card p-2.5 shadow-card"
    >
      {monthControl}
      <div
        inert={stale}
        aria-busy={stale}
        className={cn('transition-opacity', stale && 'opacity-50')}
      >
        {children}
      </div>
    </section>
  )
}
