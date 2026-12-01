import { useCallback, useEffect } from 'react'
import type { CSSProperties } from 'react'
import { useRouter } from '@tanstack/react-router'
import { cn } from '#/lib/utils'
import type {
  TopLoaderOptions,
  TopLoaderStartOptions,
} from '#/contexts/top-loader-context'

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
const COMPLETE_MS = 180
const FADE_OUT_MS = 200

type Phase = 'idle' | 'delayed' | 'running' | 'finishing'

export interface TopLoaderController {
  attach: (container: HTMLDivElement | null, bar: HTMLDivElement | null) => void
  setOptions: (options: TopLoaderOptions) => void
  setEnabled: (enabled: boolean) => void
  startNavigation: () => void
  endNavigation: () => void
  start: (options?: TopLoaderStartOptions) => void
  done: (force?: boolean) => void
  destroy: () => void
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function progressTransform(progress: number) {
  const offset = Number(((progress - 1) * 100).toFixed(2))
  return `translate3d(${offset}%, 0, 0)`
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * Imperative progress controller that drives GPU-composited DOM styles directly,
 * avoiding React re-renders across the application while navigation trickles.
 */
export function createTopLoaderController(
  initialOptions: TopLoaderOptions,
  initialEnabled = true,
): TopLoaderController {
  let options = initialOptions
  let enabled = initialEnabled
  let containerEl: HTMLDivElement | null = null
  let barEl: HTMLDivElement | null = null
  let phase: Phase = 'idle'
  let progress = 0
  let navActive = false
  let manualCount = 0
  let shownAt = 0

  let delayTimer: ReturnType<typeof setTimeout> | null = null
  let trickleTimer: ReturnType<typeof setInterval> | null = null
  let finishTimer: ReturnType<typeof setTimeout> | null = null
  let hideTimer: ReturnType<typeof setTimeout> | null = null
  let safetyTimer: ReturnType<typeof setTimeout> | null = null
  let rafId: number | null = null

  function clearTimers() {
    if (delayTimer !== null) {
      clearTimeout(delayTimer)
      delayTimer = null
    }
    if (trickleTimer !== null) {
      clearInterval(trickleTimer)
      trickleTimer = null
    }
    if (finishTimer !== null) {
      clearTimeout(finishTimer)
      finishTimer = null
    }
    if (hideTimer !== null) {
      clearTimeout(hideTimer)
      hideTimer = null
    }
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer)
      safetyTimer = null
    }
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId)
      rafId = null
    }
  }

  function resetVisual() {
    clearTimers()
    phase = 'idle'
    progress = 0
    shownAt = 0
    if (containerEl) {
      containerEl.dataset.state = 'idle'
      containerEl.style.transition = ''
      containerEl.style.opacity = ''
      containerEl.style.willChange = ''
    }
    if (barEl) {
      barEl.style.transition = ''
      barEl.style.transform = progressTransform(0)
      barEl.style.willChange = ''
    }
  }

  function applyScale(next: number, durationMs: number) {
    progress = next
    if (!barEl) return
    barEl.style.transition =
      durationMs > 0 ? `transform ${durationMs}ms ${EASE_OUT}` : 'none'
    barEl.style.transform = progressTransform(next)
  }

  function nextTrickleProgress(current: number) {
    const cap = clamp(options.maxTrickleProgress, 0.5, 0.99)
    if (current >= cap) return cap
    const remaining = cap - current
    const factor = current < 0.45 ? 0.22 : current < 0.78 ? 0.1 : 0.04
    return Math.min(cap, current + Math.max(remaining * factor, 0.005))
  }

  function armSafetyTimeout() {
    if (safetyTimer !== null) {
      clearTimeout(safetyTimer)
      safetyTimer = null
    }
    if (options.timeoutMs > 0) {
      safetyTimer = setTimeout(() => {
        navActive = false
        manualCount = 0
        completeVisual()
      }, options.timeoutMs)
    }
  }

  function beginVisual() {
    if (!enabled || !containerEl || !barEl) return
    clearTimers()
    phase = 'running'
    shownAt = Date.now()
    armSafetyTimeout()

    const reduced = prefersReducedMotion()
    const initial = clamp(options.initialProgress, 0.02, 0.5)

    containerEl.dataset.state = 'loading'
    containerEl.style.willChange = 'opacity'
    containerEl.style.transition = `opacity 160ms ${EASE_OUT}`

    if (reduced) {
      barEl.style.willChange = ''
      applyScale(1, 0)
      containerEl.style.opacity = '1'
      return
    }

    barEl.style.willChange = 'transform'
    applyScale(initial, 0)
    containerEl.style.opacity = '1'

    const startTrickling = () => {
      if (phase !== 'running') return
      const speed = Math.max(60, options.trickleSpeedMs)
      applyScale(nextTrickleProgress(progress), speed)
      trickleTimer = setInterval(() => {
        if (phase !== 'running') return
        applyScale(nextTrickleProgress(progress), speed)
      }, speed)
    }

    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(() => {
        rafId = null
        startTrickling()
      })
    } else {
      startTrickling()
    }
  }

  function completeVisual() {
    if (phase === 'idle') return
    if (phase === 'delayed') {
      clearTimers()
      phase = 'idle'
      return
    }
    if (phase === 'finishing') return

    clearTimers()
    phase = 'finishing'

    if (!containerEl || !barEl) {
      phase = 'idle'
      return
    }

    const reduced = prefersReducedMotion()
    containerEl.dataset.state = 'finishing'

    const fadeOut = () => {
      if (!containerEl) {
        resetVisual()
        return
      }
      containerEl.style.transition = `opacity ${FADE_OUT_MS}ms ${EASE_OUT}`
      containerEl.style.opacity = '0'
      hideTimer = setTimeout(resetVisual, FADE_OUT_MS)
    }

    if (reduced) {
      fadeOut()
      return
    }

    applyScale(1, COMPLETE_MS)
    finishTimer = setTimeout(fadeOut, COMPLETE_MS)
  }

  function activate(immediate = false) {
    if (!enabled) return
    if (phase === 'running') {
      armSafetyTimeout()
      return
    }
    if (phase === 'finishing') {
      beginVisual()
      return
    }
    if (phase === 'delayed') {
      if (immediate) beginVisual()
      return
    }

    const delay = immediate ? 0 : Math.max(0, options.delayMs)
    if (delay === 0) {
      beginVisual()
      return
    }
    phase = 'delayed'
    delayTimer = setTimeout(() => {
      delayTimer = null
      if (navActive || manualCount > 0) beginVisual()
      else phase = 'idle'
    }, delay)
  }

  function maybeComplete() {
    if (navActive || manualCount > 0) return
    if (phase === 'idle' || phase === 'finishing') return
    if (phase === 'delayed') {
      clearTimers()
      phase = 'idle'
      return
    }

    const remainingMin = Math.max(
      0,
      options.minimumDurationMs - (Date.now() - shownAt),
    )
    if (remainingMin === 0) {
      completeVisual()
      return
    }
    if (finishTimer !== null) clearTimeout(finishTimer)
    finishTimer = setTimeout(() => {
      finishTimer = null
      if (!navActive && manualCount === 0) completeVisual()
    }, remainingMin)
  }

  return {
    attach(container, bar) {
      containerEl = container
      barEl = bar
      if (!container || !bar) {
        clearTimers()
        if (phase !== 'idle') {
          phase = 'idle'
          progress = 0
        }
        return
      }
      enabled = true
      resetVisual()
      if (navActive || manualCount > 0) activate()
    },
    setOptions(next) {
      options = next
    },
    setEnabled(next) {
      enabled = next
      if (!next) {
        navActive = false
        manualCount = 0
        resetVisual()
      }
    },
    startNavigation() {
      if (!enabled) return
      navActive = true
      activate(false)
    },
    endNavigation() {
      if (!navActive) return
      navActive = false
      maybeComplete()
    },
    start(startOptions) {
      if (!enabled) return
      manualCount += 1
      activate(Boolean(startOptions?.immediate))
    },
    done(force = false) {
      if (force) {
        navActive = false
        manualCount = 0
      } else {
        manualCount = Math.max(0, manualCount - 1)
      }
      maybeComplete()
    },
    destroy() {
      enabled = false
      navActive = false
      manualCount = 0
      resetVisual()
      containerEl = null
      barEl = null
    },
  }
}

export function TopLoader({
  controller,
  options,
}: {
  controller: TopLoaderController
  options: TopLoaderOptions
}) {
  // Outside RouterProvider (for example in isolated tests), useRouter({ warn: false }) returns undefined at runtime.
  const router = useRouter({ warn: false }) as
    ReturnType<typeof useRouter> | undefined

  const attachContainer = useCallback(
    (node: HTMLDivElement | null) => {
      const bar =
        node?.querySelector<HTMLDivElement>('[data-slot="top-loader-bar"]') ??
        null
      controller.attach(node, bar)
      return () => {
        controller.destroy()
      }
    },
    [controller],
  )

  useEffect(() => {
    controller.setOptions(options)
    if (!router) return
    const unsubBeforeLoad = router.subscribe('onBeforeLoad', (event) => {
      // Initial SSR hydration has no fromLocation; only animate client transitions.
      if (!event.fromLocation) return
      const changed = options.onlyOnPathChange
        ? event.pathChanged
        : event.hrefChanged
      if (!changed) return
      controller.startNavigation()
    })
    const unsubLoad = router.subscribe('onLoad', () => {
      controller.endNavigation()
    })
    const unsubResolved = router.subscribe('onResolved', () => {
      controller.endNavigation()
    })
    return () => {
      unsubBeforeLoad()
      unsubLoad()
      unsubResolved()
    }
  }, [controller, options, router])

  const containerStyle: CSSProperties = {
    zIndex: options.zIndex,
  }

  const glowBase =
    options.glowColor ??
    (options.color.includes('gradient(') ? 'var(--primary)' : options.color)

  const barStyle: CSSProperties = {
    height: `${options.height}px`,
    background: options.color,
  }

  const headGlowStyle: CSSProperties = {
    boxShadow: `0 0 12px 1px color-mix(in oklab, ${glowBase} 85%, transparent), 0 0 5px color-mix(in oklab, ${glowBase} 95%, transparent)`,
    transform: 'rotate(3deg) translate(0px, -4px)',
  }

  return (
    <div
      ref={attachContainer}
      data-slot="top-loader"
      data-state="idle"
      aria-hidden="true"
      style={containerStyle}
      className={cn(
        'pointer-events-none fixed inset-x-0 top-0 overflow-x-clip opacity-0',
        options.className,
      )}
    >
      <div
        data-slot="top-loader-bar"
        style={barStyle}
        className={cn('relative w-full rounded-r-full', options.barClassName)}
      >
        {options.glow ? (
          <span
            data-slot="top-loader-glow"
            style={headGlowStyle}
            className="pointer-events-none absolute top-0 right-0 block h-full w-24 opacity-100"
          />
        ) : null}
      </div>
      {options.showSpinner ? (
        <div
          data-slot="top-loader-spinner"
          style={{
            borderColor: `color-mix(in oklab, ${glowBase} 25%, transparent)`,
            borderTopColor: glowBase,
          }}
          className="fixed top-3 right-3 size-3.5 animate-spin rounded-full border-2 motion-reduce:animate-none"
        />
      ) : null}
    </div>
  )
}
