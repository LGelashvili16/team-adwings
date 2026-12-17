import type { ReactNode } from 'react'
import type { TopLoaderOptions } from '#/contexts/top-loader-context'
import { ModalProvider } from './modal-provider'
import { PwaProvider } from './pwa-provider'
import { TopLoaderProvider } from './top-loader-provider'
import { Toaster } from '#/components/ui/sonner'

/**
 * Root navigation top loader settings.
 * Toggle `TOP_LOADER_ENABLED` to turn the top loader on or off globally.
 * See `docs/platform/top-loader.md` for runtime control via `useTopLoader()`.
 */
const TOP_LOADER_ENABLED = true

const topLoaderOptions: Partial<TopLoaderOptions> = {
  // Bar thickness in pixels (default: 3)
  height: 3,
  // Any CSS color or gradient; defaults to active theme/accent primary token (default: 'var(--primary)')
  color: 'var(--primary)',
  // Optional glow/spinner color override when `color` is a CSS gradient (default: undefined)
  // glowColor: 'var(--primary)',
  // Wait in ms before showing; 0 shows on every navigation, 120-150 hides fast transitions (default: 0)
  delayMs: 0,
  // Minimum visible duration in ms once shown before completing (default: 140)
  minimumDurationMs: 140,
  // Interval in ms between asymptotic trickle steps while loading (default: 220)
  trickleSpeedMs: 220,
  // Initial bar width fraction 0..1 when shown (default: 0.08)
  initialProgress: 0.08,
  // Maximum bar width fraction 0..1 reached while waiting for load (default: 0.94)
  maxTrickleProgress: 0.94,
  // Subtle glow along the bar (default: true)
  glow: true,
  // Optional small corner spinner at top-right while loading (default: false)
  showSpinner: false,
  // Ignore search-param-only and hash-only updates on the same pathname (default: true)
  onlyOnPathChange: true,
  // Safety timeout in ms before auto-completing a stuck manual load; 0 disables (default: 30000)
  timeoutMs: 30_000,
  // Fixed viewport stacking order (default: 60)
  zIndex: 60,
  // Optional Tailwind classes on the fixed container or progress bar
  // className: undefined,
  // barClassName: undefined,
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <TopLoaderProvider enabled={TOP_LOADER_ENABLED} options={topLoaderOptions}>
      <PwaProvider>
        <ModalProvider>
          {children}
          <Toaster />
        </ModalProvider>
      </PwaProvider>
    </TopLoaderProvider>
  )
}
