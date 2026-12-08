import { useRef } from 'react'
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'

/** Finger travel, in CSS pixels, beyond which a press counts as a scroll attempt. */
const TAP_SLOP_PX = 10
/** A press held longer than this is treated as a hold or slow drag, not a tap. */
const TAP_MAX_DURATION_MS = 500

type TouchPress = {
  pointerId: number
  x: number
  y: number
  startedAt: number
  endedAt: number | null
  moved: boolean
  scrolled: boolean
  listeners: AbortController
}

/**
 * Clickable table rows navigate from `onClick`, but mobile browsers can still emit a
 * click after a short drag, a slow press or a scroll that moved less than their own tap
 * threshold. This hook watches the touch or pen press that precedes the click and lets
 * the row ignore clicks that were really scroll gestures. Mouse clicks are unaffected.
 */
export function useRowTapGuard() {
  const press = useRef<TouchPress | null>(null)

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    press.current?.listeners.abort()
    press.current = null
    if (event.pointerType === 'mouse' || !event.isPrimary) return

    const listeners = new AbortController()
    const state: TouchPress = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startedAt: event.timeStamp,
      endedAt: null,
      moved: false,
      scrolled: false,
      listeners,
    }
    press.current = state
    const options = { capture: true, passive: true, signal: listeners.signal }
    const doc = event.currentTarget.ownerDocument

    // Listeners live only for this press and are removed as soon as it ends, so the
    // click that follows can be judged without a mounted subscription or effect.
    doc.addEventListener(
      'pointermove',
      (move) => {
        if (move.pointerId !== state.pointerId) return
        if (
          Math.abs(move.clientX - state.x) > TAP_SLOP_PX ||
          Math.abs(move.clientY - state.y) > TAP_SLOP_PX
        )
          state.moved = true
      },
      options,
    )
    // Scroll does not bubble, but a capturing document listener sees the page and
    // any scrollable table container moving during the press.
    doc.addEventListener(
      'scroll',
      () => {
        state.scrolled = true
      },
      options,
    )
    const finish = (end: PointerEvent) => {
      if (end.pointerId !== state.pointerId) return
      state.endedAt = end.timeStamp
      if (end.type === 'pointercancel') state.moved = true
      listeners.abort()
    }
    doc.addEventListener('pointerup', finish, options)
    doc.addEventListener('pointercancel', finish, options)
  }

  /** Call from the row's click handler; true means the click should be ignored. */
  function isScrollGesture(): boolean {
    const state = press.current
    press.current = null
    if (!state) return false
    state.listeners.abort()
    const duration = (state.endedAt ?? performance.now()) - state.startedAt
    return state.moved || state.scrolled || duration > TAP_MAX_DURATION_MS
  }

  /**
   * For rows opened by a stretched link instead of a row click handler. Spread it on the
   * row, or on the link itself when the row also holds other buttons. Cancelling the
   * click in the capture phase stops both the browser's native navigation and the
   * router Link, which then also skips its own onClick handler.
   */
  function onClickCapture(event: ReactMouseEvent<HTMLElement>) {
    if (isScrollGesture()) event.preventDefault()
  }

  return {
    rowPointerProps: { onPointerDown },
    linkRowProps: { onPointerDown, onClickCapture },
    isScrollGesture,
  }
}
