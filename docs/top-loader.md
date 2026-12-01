# Navigation top loader

Team Adwings renders a zero-dependency navigation progress bar at the top edge of the viewport using TanStack Router lifecycle events (`onBeforeLoad`, `onLoad`, `onResolved`).

## Architecture and performance

- `src/contexts/top-loader-context.ts`: Shared option types, defaults (`DEFAULT_TOP_LOADER_OPTIONS`), and `TopLoaderContext`.
- `src/providers/top-loader-provider.tsx`: Root provider mounted in `src/providers/app-providers.tsx`. Exposes stable, memoized controls only.
- `src/components/common/top-loader.tsx`: Imperative DOM controller (`createTopLoaderController`) and `<TopLoader />` component.
- `src/hooks/use-top-loader.ts`: `useTopLoader()` hook for manual control and runtime configuration.

Progress updates mutate `transform: translate3d(...)` and `opacity` directly on DOM refs rather than React state, so neither `AppProviders` nor active routes re-render while navigation trickles or completes. Only GPU-composited properties (`transform`, `opacity`) animate, and `will-change` is cleared when idle.

## Turning it on or off

### Global switch in code

Set `TOP_LOADER_ENABLED` in `src/providers/app-providers.tsx`:

```tsx
const TOP_LOADER_ENABLED = false
```

When disabled, `<TopLoader />` unmounts completely and detaches all TanStack Router listeners.

### Runtime toggle from any component

```tsx
import { useTopLoader } from '#/hooks/use-top-loader'

function ExampleToggle() {
  const { enabled, setEnabled } = useTopLoader()
  return (
    <button type="button" onClick={() => setEnabled(!enabled)}>
      {enabled ? 'Disable' : 'Enable'}
    </button>
  )
}
```

## Available options

Configure defaults in `topLoaderOptions` inside `src/providers/app-providers.tsx`, or override them at runtime with `updateOptions(...)`.

| Option               | Type                  | Default            | Description                                                                                                                           |
| -------------------- | --------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `height`             | `number`              | `3`                | Bar thickness in pixels.                                                                                                              |
| `color`              | `string`              | `'var(--primary)'` | Any valid CSS color or gradient. Defaults to the active theme and user accent token.                                                  |
| `glowColor`          | `string \| undefined` | `undefined`        | Optional solid color used for the glow and spinner when `color` is a CSS gradient.                                                    |
| `delayMs`            | `number`              | `0`                | Wait time in ms before showing. Keep `0` to show on every pathname change, or set `120`-`150` to suppress fast/preloaded transitions. |
| `minimumDurationMs`  | `number`              | `140`              | Minimum time in ms the bar stays visible once shown so quick transitions still sweep cleanly.                                         |
| `trickleSpeedMs`     | `number`              | `220`              | Interval in ms between asymptotic progress increments while loading.                                                                  |
| `initialProgress`    | `number`              | `0.08`             | Starting scale fraction (`0` to `1`) when the bar appears.                                                                            |
| `maxTrickleProgress` | `number`              | `0.94`             | Maximum scale fraction (`0` to `1`) reached before completion.                                                                        |
| `glow`               | `boolean`             | `true`             | Adds a subtle glow along the bar.                                                                                                     |
| `showSpinner`        | `boolean`             | `false`            | Renders a small corner spinner at top-right while loading.                                                                            |
| `onlyOnPathChange`   | `boolean`             | `true`             | Ignores search-param-only and hash-only updates on the same route (such as debounced search, filters, and pagination).                |
| `timeoutMs`          | `number`              | `30000`            | Safety timeout in ms before auto-completing a stuck load. Set `0` to disable.                                                         |
| `zIndex`             | `number`              | `60`               | Fixed viewport stacking order.                                                                                                        |
| `className`          | `string \| undefined` | `undefined`        | Extra classes for the fixed container (`[data-slot="top-loader"]`).                                                                   |
| `barClassName`       | `string \| undefined` | `undefined`        | Extra classes for the progress bar (`[data-slot="top-loader-bar"]`).                                                                  |

## Manual control for slow actions

Automatic navigation tracking runs on route transitions, and you can also drive the same bar for slow non-navigation actions (for example generating a PDF report):

```tsx
import { useTopLoader } from '#/hooks/use-top-loader'

function ExportButton() {
  const topLoader = useTopLoader()

  async function handleExport() {
    topLoader.start({ immediate: true })
    try {
      await exportReport()
    } finally {
      topLoader.done()
    }
  }

  return (
    <button type="button" onClick={() => void handleExport()}>
      Export
    </button>
  )
}
```

- Manual `start()` / `done()` calls are reference-counted, so overlapping requests wait until every caller finishes.
- Pass `done(true)` to force-complete all active loads immediately.
- Calling `updateOptions({ height: 4, showSpinner: true })` updates styling at runtime without resetting an active bar.

## Accessibility and reduced motion

- The container is `aria-hidden="true"` and `pointer-events-none` so it never intercepts clicks or interrupts screen readers.
- When the user prefers reduced motion (`prefers-reduced-motion: reduce`), horizontal transform trickling is skipped and the bar fades in and out as a static full-width indicator.
