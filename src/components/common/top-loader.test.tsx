import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TopLoaderProvider } from '#/providers/top-loader-provider'
import { useTopLoader } from '#/hooks/use-top-loader'

type Listener = (event: Record<string, unknown>) => void

const routerMocks = vi.hoisted(() => {
  const listeners = new Map<string, Set<Listener>>()
  const subscribe = vi.fn((type: string, fn: Listener) => {
    let set = listeners.get(type)
    if (!set) {
      set = new Set()
      listeners.set(type, set)
    }
    set.add(fn)
    return () => {
      set.delete(fn)
    }
  })
  return {
    listeners,
    subscribe,
    emit(type: string, event: Record<string, unknown> = {}) {
      for (const fn of listeners.get(type) ?? []) fn(event)
    },
    clear() {
      listeners.clear()
      subscribe.mockClear()
    },
  }
})

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ subscribe: routerMocks.subscribe }),
}))

beforeEach(() => {
  vi.useFakeTimers()
  routerMocks.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('TopLoaderProvider and TopLoader', () => {
  it('shows immediately by default, animates without re-rendering children, and respects delayMs when configured', () => {
    const childRender = vi.fn()
    function Child() {
      childRender()
      return <span>content</span>
    }

    const { container, rerender } = render(
      <TopLoaderProvider>
        <Child />
      </TopLoaderProvider>,
    )
    expect(screen.getByText('content')).toBeVisible()
    expect(childRender).toHaveBeenCalledTimes(1)

    const root = container.querySelector(
      '[data-slot="top-loader"]',
    ) as HTMLDivElement
    const bar = container.querySelector(
      '[data-slot="top-loader-bar"]',
    ) as HTMLDivElement
    expect(root.dataset.state).toBe('idle')
    expect(bar.className).not.toContain('scale-x-0')
    expect(bar.style.transform).toBe('translate3d(-100%, 0px, 0px)')
    expect(bar.style.boxShadow).toBe('')
    expect(
      container.querySelector('[data-slot="top-loader-glow"]'),
    ).toBeInTheDocument()

    // Default delayMs=0 shows immediately on pathname navigation, trickles via transform, then finishes and fades out.
    act(() => {
      routerMocks.emit('onBeforeLoad', {
        fromLocation: { pathname: '/dashboard' },
        toLocation: { pathname: '/manage/employees' },
        pathChanged: true,
        hrefChanged: true,
      })
    })
    expect(root.dataset.state).toBe('loading')
    expect(root.style.opacity).toBe('1')
    expect(bar.style.transform).toBe('translate3d(-92%, 0px, 0px)')

    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(bar.style.transform).not.toBe('translate3d(-92%, 0px, 0px)')
    expect(bar.style.transform).not.toBe('translate3d(0%, 0px, 0px)')

    act(() => {
      routerMocks.emit('onResolved', {})
      vi.advanceTimersByTime(180)
    })
    expect(root.dataset.state).toBe('finishing')
    expect(bar.style.transform).toBe('translate3d(0%, 0px, 0px)')
    expect(root.style.opacity).toBe('0')

    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(root.dataset.state).toBe('idle')
    expect(bar.style.transform).toBe('translate3d(-100%, 0px, 0px)')
    // Children never re-rendered during the entire loading lifecycle.
    expect(childRender).toHaveBeenCalledTimes(1)

    // When delayMs is set, fast navigations that finish before delayMs never appear.
    rerender(
      <TopLoaderProvider options={{ delayMs: 150 }}>
        <Child />
      </TopLoaderProvider>,
    )
    act(() => {
      routerMocks.emit('onBeforeLoad', {
        fromLocation: { pathname: '/dashboard' },
        toLocation: { pathname: '/jobs' },
        pathChanged: true,
        hrefChanged: true,
      })
      vi.advanceTimersByTime(100)
      routerMocks.emit('onLoad', {})
    })
    expect(root.dataset.state).toBe('idle')
    expect(bar.className).not.toContain('scale-x-0')
    expect(bar.style.transform).toBe('translate3d(-100%, 0px, 0px)')
    expect(root.style.opacity).toBe('')
  })

  it('ignores search-param-only navigations by default and respects onlyOnPathChange=false', () => {
    const { container, rerender } = render(
      <TopLoaderProvider>
        <div />
      </TopLoaderProvider>,
    )
    const root = container.querySelector(
      '[data-slot="top-loader"]',
    ) as HTMLDivElement

    act(() => {
      routerMocks.emit('onBeforeLoad', {
        fromLocation: { pathname: '/jobs' },
        toLocation: { pathname: '/jobs' },
        pathChanged: false,
        hrefChanged: true,
      })
      vi.advanceTimersByTime(200)
    })
    expect(root.dataset.state).toBe('idle')

    rerender(
      <TopLoaderProvider options={{ onlyOnPathChange: false }}>
        <div />
      </TopLoaderProvider>,
    )
    act(() => {
      routerMocks.emit('onBeforeLoad', {
        fromLocation: { pathname: '/jobs' },
        toLocation: { pathname: '/jobs' },
        pathChanged: false,
        hrefChanged: true,
      })
      vi.advanceTimersByTime(200)
    })
    expect(root.dataset.state).toBe('loading')
  })

  it('can be turned off via prop or runtime hook and applies custom options', () => {
    let controls: ReturnType<typeof useTopLoader> | null = null
    function Controls() {
      controls = useTopLoader()
      return null
    }

    const { container } = render(
      <TopLoaderProvider
        options={{
          height: 4,
          color: '#2563eb',
          glow: false,
          showSpinner: true,
        }}
      >
        <Controls />
      </TopLoaderProvider>,
    )
    const bar = container.querySelector(
      '[data-slot="top-loader-bar"]',
    ) as HTMLDivElement
    expect(bar.style.height).toBe('4px')
    expect(bar.style.background).toBe('rgb(37, 99, 235)')
    expect(bar.style.boxShadow).toBe('')
    expect(
      container.querySelector('[data-slot="top-loader-glow"]'),
    ).not.toBeInTheDocument()
    expect(
      container.querySelector('[data-slot="top-loader-spinner"]'),
    ).toBeInTheDocument()

    // Manual start/done supports reference counting.
    act(() => {
      controls?.start({ immediate: true })
      controls?.start()
    })
    const root = container.querySelector(
      '[data-slot="top-loader"]',
    ) as HTMLDivElement
    expect(root.dataset.state).toBe('loading')

    act(() => {
      controls?.done()
      vi.advanceTimersByTime(300)
    })
    expect(root.dataset.state).toBe('loading')

    act(() => {
      controls?.done()
      vi.advanceTimersByTime(500)
    })
    expect(root.dataset.state).toBe('idle')
    expect(bar.className).not.toContain('scale-x-0')
    expect(bar.style.transform).toBe('translate3d(-100%, 0px, 0px)')

    // Runtime disable unmounts the bar and detaches router listeners.
    act(() => {
      controls?.setEnabled(false)
    })
    expect(
      container.querySelector('[data-slot="top-loader"]'),
    ).not.toBeInTheDocument()
    expect(routerMocks.listeners.get('onBeforeLoad')?.size ?? 0).toBe(0)

    // Re-enabling mounts the bar and re-attaches cleanly.
    act(() => {
      controls?.setEnabled(true)
    })
    const reenabled = container.querySelector(
      '[data-slot="top-loader"]',
    ) as HTMLDivElement
    expect(reenabled).toBeInTheDocument()
    act(() => {
      routerMocks.emit('onBeforeLoad', {
        fromLocation: { pathname: '/dashboard' },
        toLocation: { pathname: '/jobs' },
        pathChanged: true,
        hrefChanged: true,
      })
    })
    expect(reenabled.dataset.state).toBe('loading')
  })

  it('uses an opacity-only static indicator under prefers-reduced-motion', () => {
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    const { container } = render(
      <TopLoaderProvider options={{ delayMs: 0 }}>
        <div />
      </TopLoaderProvider>,
    )
    const root = container.querySelector(
      '[data-slot="top-loader"]',
    ) as HTMLDivElement
    const bar = container.querySelector(
      '[data-slot="top-loader-bar"]',
    ) as HTMLDivElement

    act(() => {
      routerMocks.emit('onBeforeLoad', {
        fromLocation: { pathname: '/dashboard' },
        toLocation: { pathname: '/payroll' },
        pathChanged: true,
        hrefChanged: true,
      })
    })
    expect(root.dataset.state).toBe('loading')
    expect(root.style.opacity).toBe('1')
    expect(bar.style.transform).toBe('translate3d(0%, 0px, 0px)')
    expect(bar.style.transition).toBe('none')
  })
})
