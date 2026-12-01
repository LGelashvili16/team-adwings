import { createContext } from 'react'

export interface TopLoaderOptions {
  /** Bar thickness in pixels. Default: 3. */
  height: number
  /** Any valid CSS color or gradient. Default: 'var(--primary)' (follows active theme and accent). */
  color: string
  /** Optional glow color override when using a CSS gradient for `color`. */
  glowColor?: string
  /** Milliseconds to wait before showing the bar. Set 0 to show on every navigation, or 120-150 to hide fast transitions. Default: 0. */
  delayMs: number
  /** Minimum time in milliseconds the bar stays visible once shown before completing. Default: 140. */
  minimumDurationMs: number
  /** Interval in milliseconds between asymptotic trickle steps. Default: 220. */
  trickleSpeedMs: number
  /** Initial scale fraction (0 to 1) when the bar becomes visible. Default: 0.08. */
  initialProgress: number
  /** Maximum scale fraction (0 to 1) reached while still loading. Default: 0.94. */
  maxTrickleProgress: number
  /** Subtle glow along the bar. Default: true. */
  glow: boolean
  /** Optional subtle corner spinner while loading. Default: false. */
  showSpinner: boolean
  /** Ignore search-param-only and hash-only updates on the same pathname. Default: true. */
  onlyOnPathChange: boolean
  /** Safety timeout in milliseconds before auto-completing a stuck manual load. Set 0 to disable. Default: 30000. */
  timeoutMs: number
  /** Stacking order for the fixed top viewport container. Default: 60. */
  zIndex: number
  /** Optional Tailwind classes applied to the fixed viewport container. */
  className?: string
  /** Optional Tailwind classes applied to the progress bar element. */
  barClassName?: string
}

export const DEFAULT_TOP_LOADER_OPTIONS: TopLoaderOptions = {
  height: 3,
  color: 'var(--primary)',
  delayMs: 0,
  minimumDurationMs: 140,
  trickleSpeedMs: 220,
  initialProgress: 0.08,
  maxTrickleProgress: 0.94,
  glow: true,
  showSpinner: false,
  onlyOnPathChange: true,
  timeoutMs: 30_000,
  zIndex: 60,
}

export interface TopLoaderStartOptions {
  /** Show immediately without waiting for delayMs. */
  immediate?: boolean
}

export interface TopLoaderContextValue {
  enabled: boolean
  setEnabled: (enabled: boolean) => void
  options: TopLoaderOptions
  updateOptions: (patch: Partial<TopLoaderOptions>) => void
  start: (options?: TopLoaderStartOptions) => void
  done: (force?: boolean) => void
}

export const TopLoaderContext = createContext<TopLoaderContextValue | null>(
  null,
)
