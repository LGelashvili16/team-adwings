import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  DEFAULT_TOP_LOADER_OPTIONS,
  TopLoaderContext,
} from '#/contexts/top-loader-context'
import type {
  TopLoaderContextValue,
  TopLoaderOptions,
  TopLoaderStartOptions,
} from '#/contexts/top-loader-context'
import {
  TopLoader,
  createTopLoaderController,
} from '#/components/common/top-loader'

/**
 * Root provider for the TanStack Router navigation top loader.
 *
 * Props:
 * - `enabled` (boolean, default `true`): Master on/off switch. When `false`, the bar is
 *   not rendered and no router listeners are attached.
 * - `options` (`Partial<TopLoaderOptions>`):
 *   - `height`: Bar thickness in px (default `3`).
 *   - `color`: Any CSS color or gradient (default `'var(--primary)'`).
 *   - `glowColor`: Optional glow/spinner color when `color` is a gradient.
 *   - `delayMs`: Delay in ms before showing (`0` shows on every navigation; `120-150` hides fast loads).
 *   - `minimumDurationMs`: Minimum visible duration in ms once shown (default `140`).
 *   - `trickleSpeedMs`: Interval in ms between trickle steps (default `220`).
 *   - `initialProgress`: Initial scale fraction `0..1` (default `0.08`).
 *   - `maxTrickleProgress`: Max scale fraction `0..1` while loading (default `0.94`).
 *   - `glow`: Subtle bar glow (default `true`).
 *   - `showSpinner`: Optional top-right corner spinner (default `false`).
 *   - `onlyOnPathChange`: Skip same-pathname search/hash updates (default `true`).
 *   - `timeoutMs`: Safety timeout in ms for stuck manual loads; `0` disables (default `30000`).
 *   - `zIndex`: Fixed container z-index (default `60`).
 *   - `className` / `barClassName`: Extra Tailwind classes on the container or bar.
 *
 * Full usage guide: `docs/platform/top-loader.md`.
 */
export function TopLoaderProvider({
  children,
  enabled: initialEnabled = true,
  options: initialOptions,
}: {
  children: ReactNode
  enabled?: boolean
  options?: Partial<TopLoaderOptions>
}) {
  const [enabledOverride, setEnabledOverride] = useState<boolean | null>(null)
  const [optionsOverride, setOptionsOverride] = useState<
    Partial<TopLoaderOptions>
  >({})

  const enabled = enabledOverride ?? initialEnabled
  const options = useMemo<TopLoaderOptions>(
    () => ({
      ...DEFAULT_TOP_LOADER_OPTIONS,
      ...initialOptions,
      ...optionsOverride,
    }),
    [initialOptions, optionsOverride],
  )

  const [controller] = useState(() =>
    createTopLoaderController(options, enabled),
  )

  const setEnabled = useCallback(
    (next: boolean) => {
      controller.setEnabled(next)
      setEnabledOverride(next)
    },
    [controller],
  )

  const updateOptions = useCallback((patch: Partial<TopLoaderOptions>) => {
    setOptionsOverride((current) => ({ ...current, ...patch }))
  }, [])

  const start = useCallback(
    (startOptions?: TopLoaderStartOptions) => {
      if (!enabled) return
      controller.start(startOptions)
    },
    [controller, enabled],
  )

  const done = useCallback(
    (force?: boolean) => {
      controller.done(force)
    },
    [controller],
  )

  const value = useMemo<TopLoaderContextValue>(
    () => ({
      enabled,
      setEnabled,
      options,
      updateOptions,
      start,
      done,
    }),
    [enabled, setEnabled, options, updateOptions, start, done],
  )

  return (
    <TopLoaderContext value={value}>
      {children}
      {enabled ? <TopLoader controller={controller} options={options} /> : null}
    </TopLoaderContext>
  )
}
