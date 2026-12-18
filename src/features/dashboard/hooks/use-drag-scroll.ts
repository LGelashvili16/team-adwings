import { useRef } from 'react'
import type { MouseEvent, PointerEvent } from 'react'

type DragState = {
  pointerId: number
  startX: number
  startScroll: number
  moved: boolean
  samples: Array<{ x: number; time: number }>
}

// Movement before a press becomes a drag, so an ordinary click on a tile still opens it.
const DRAG_THRESHOLD_PX = 6
// Only the last moments of the drag decide the release velocity.
const VELOCITY_WINDOW_MS = 100
// Apple's scroll deceleration rate: a flick travels velocity * rate / (1 - rate) further.
const DECELERATION_RATE = 0.998

/**
 * Mouse drag for a horizontal scroll-snap row, so desktop users can grab the GPS tiles the way
 * touch users swipe them. Touch and pen keep native scrolling. While dragging, the row follows
 * the pointer 1:1 from where it was grabbed with snapping paused (`data-dragging`); on release
 * the momentum is projected forward and the browser's snap settles on the nearest tile. A drag
 * never opens the tile under the pointer. Pointer handlers only, so no effect is needed.
 */
export function useDragScroll<T extends HTMLElement>() {
  const drag = useRef<DragState | null>(null)
  const suppressClick = useRef(false)

  function onPointerDown(event: PointerEvent<T>) {
    suppressClick.current = false
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const row = event.currentTarget
    if (row.scrollWidth <= row.clientWidth) return
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScroll: row.scrollLeft,
      moved: false,
      samples: [{ x: event.clientX, time: event.timeStamp }],
    }
  }

  function onPointerMove(event: PointerEvent<T>) {
    const state = drag.current
    if (!state || state.pointerId !== event.pointerId) return
    const row = event.currentTarget
    const offset = event.clientX - state.startX
    if (!state.moved) {
      if (Math.abs(offset) < DRAG_THRESHOLD_PX) return
      state.moved = true
      row.setPointerCapture(event.pointerId)
      row.dataset.dragging = 'true'
    }
    row.scrollLeft = state.startScroll - offset
    state.samples.push({ x: event.clientX, time: event.timeStamp })
    while (
      state.samples.length > 2 &&
      event.timeStamp - state.samples[0].time > VELOCITY_WINDOW_MS
    )
      state.samples.shift()
  }

  function onPointerEnd(event: PointerEvent<T>) {
    const state = drag.current
    if (!state || state.pointerId !== event.pointerId) return
    drag.current = null
    if (!state.moved) return
    const row = event.currentTarget
    if (row.hasPointerCapture(event.pointerId))
      row.releasePointerCapture(event.pointerId)
    delete row.dataset.dragging
    suppressClick.current = true
    const first = state.samples[0]
    const last = state.samples[state.samples.length - 1]
    const elapsed = last.time - first.time
    // Pixels per millisecond; a release after holding still carries no momentum.
    const velocity =
      elapsed > 0 && event.timeStamp - last.time < VELOCITY_WINDOW_MS
        ? (last.x - first.x) / elapsed
        : 0
    const projection = (velocity * DECELERATION_RATE) / (1 - DECELERATION_RATE)
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    row.scrollBy({
      left: -Math.max(-row.clientWidth, Math.min(row.clientWidth, projection)),
      behavior: reducedMotion ? 'auto' : 'smooth',
    })
  }

  // The click that ends a drag lands on whatever tile is under the pointer; swallow it.
  function onClickCapture(event: MouseEvent<T>) {
    if (!suppressClick.current) return
    suppressClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
    onClickCapture,
    // Links would otherwise start a native link drag instead of scrolling the row.
    onDragStart: (event: MouseEvent<T>) => event.preventDefault(),
  }
}
