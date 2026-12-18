import { useRef, useState } from 'react'
import type { AttendancePayrollItem } from '#/features/payroll/attendance-payroll.types'
import { reviewDayRowId } from '../entries/review-day-row'
import { defaultExpandedDate, nextWaitingDate } from '../review-sheet.days'
import type { ReviewDayGroup } from '../review-sheet.days'

/** The accordion panel's 200ms height transition, with room for a late first frame. */
const PANEL_TRANSITION_MS = 320
const ALIGN_TICK_MS = 16

/**
 * Keeps a day row at the top of the sheet body while the day that was open above it collapses,
 * then moves focus to its trigger. Panel heights change on every frame of the transition, so a
 * single scroll would land where the row was before the collapse; the row is re-aligned on short
 * timer ticks until the transition ends. Timers rather than animation frames keep the final
 * alignment even where frames are paused. A newer reveal cancels an older one through `isCurrent`.
 */
function pinDayRow(date: string, isCurrent: () => boolean) {
  const deadline = performance.now() + PANEL_TRANSITION_MS
  const align = () => {
    const row = document.getElementById(reviewDayRowId(date))
    if (!row || !isCurrent()) return
    row.scrollIntoView({ block: 'start' })
    if (performance.now() < deadline) {
      window.setTimeout(align, ALIGN_TICK_MS)
      return
    }
    row
      .querySelector<HTMLElement>('[data-slot="accordion-trigger"]')
      ?.focus({ preventScroll: true })
  }
  window.setTimeout(align, 0)
}

/**
 * Which day of the review sheet is open, and moving between days: a session link opens the
 * other part's day, and a decision that clears a day opens the next one still waiting.
 */
export function useReviewDayNavigation({
  days,
}: {
  /** Visible days in list order. */
  days: readonly ReviewDayGroup[]
}) {
  // `undefined` until the reviewer picks a day; `null` once they close every day.
  const [chosenDate, setChosenDate] = useState<string | null | undefined>()
  const chosenIsVisible =
    typeof chosenDate === 'string' &&
    days.some((day) => day.date === chosenDate)
  // A chosen day that left the list (its last item was decided under "waiting") gives way to
  // the first day still waiting.
  const expandedDate =
    chosenDate === null
      ? null
      : chosenIsVisible
        ? chosenDate
        : defaultExpandedDate(days)

  const revealCount = useRef(0)
  const revealDate = (date: string | null) => {
    if (!date) return
    setChosenDate(date)
    revealCount.current += 1
    const reveal = revealCount.current
    pinDayRow(date, () => revealCount.current === reveal)
  }

  /**
   * After a saved decision on a waiting item: stay while the day still waits, otherwise open the
   * next waiting day. Correcting an item that was already decided keeps the reviewer in place.
   */
  const advanceAfterDecision = (item: AttendancePayrollItem) => {
    if (item.reviewStatus !== 'needs_review') return
    const day = days.find((candidate) => candidate.date === item.date)
    if (!day || day.needsReviewCount > 1) return
    revealDate(nextWaitingDate(days, item.date))
  }

  return {
    expandedDate,
    setExpandedDate: setChosenDate,
    revealDate,
    advanceAfterDecision,
  }
}
