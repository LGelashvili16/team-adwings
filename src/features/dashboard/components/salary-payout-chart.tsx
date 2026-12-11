import { useId } from 'react'
import { format, parseISO } from 'date-fns'
import { IconReceipt } from '@tabler/icons-react'
import { ka } from 'date-fns/locale'
import { motion, useReducedMotion } from 'motion/react'
import { formatGeorgianMonth } from '#/lib/date-format'
import { cn } from '#/lib/utils'
import { formatSalary } from '#/features/payroll/salary.presentation'
import type { SalaryPayoutTrend } from '../dashboard-widgets.rules'

const barEase = [0.23, 1, 0.32, 1] as const
// A month with a tiny or zero payout still shows a visible sliver.
const minimumBarRatio = 0.08

/**
 * Recent payouts as capsule bars, matching the weekly hours chart. The latest month is solid,
 * earlier months are hatched, and every bar carries its month and amount for screen readers.
 */
export function SalaryPayoutChart({ trend }: { trend: SalaryPayoutTrend }) {
  const reducedMotion = useReducedMotion()
  const latestIndex = trend.months.length - 1
  return (
    <figure
      aria-label="ბოლო თვეების გაცემული ხელფასი"
      className="flex min-h-0 flex-1 flex-col"
    >
      <ol
        className="grid min-h-0 flex-1 gap-2"
        style={{
          gridTemplateColumns: `repeat(${trend.months.length}, minmax(0, 1fr))`,
        }}
      >
        {trend.months.map((entry, index) => {
          const latest = index === latestIndex
          const description = `${formatGeorgianMonth(entry.month)}: ${formatSalary({ amountMinor: entry.totalMinor })}`
          return (
            <li
              key={entry.month}
              aria-label={description}
              title={description}
              className="group/month flex min-h-0 flex-col items-center gap-1.5"
            >
              <span className="flex min-h-16 w-full max-w-9 flex-1 items-end overflow-hidden rounded-full bg-muted/70">
                <motion.span
                  aria-hidden="true"
                  initial={{ scaleY: reducedMotion ? 1 : 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.3,
                    delay: reducedMotion ? 0 : index * 0.04,
                    ease: barEase,
                  }}
                  style={{
                    height: `${Math.max(minimumBarRatio, entry.ratio) * 100}%`,
                  }}
                  className={cn(
                    'block w-full origin-bottom rounded-full',
                    latest
                      ? 'bg-linear-to-t from-badge-green-foreground to-badge-green-foreground/75'
                      : 'bg-badge-green-foreground/20 bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--badge-green-foreground)_40%,transparent)_0_2px,transparent_2px_6px)] transition-colors group-hover/month:bg-badge-green-foreground/35',
                  )}
                />
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'text-xs',
                  latest
                    ? 'font-semibold text-foreground'
                    : 'text-muted-foreground',
                )}
              >
                {format(parseISO(entry.month), 'LLL', { locale: ka })}
              </span>
            </li>
          )
        })}
      </ol>
    </figure>
  )
}

/**
 * Empty state in the chart's footprint: a faint diagonal line pattern, cleared around the
 * centered note so the text stays readable, keeps the card's shape before the first statement.
 */
export function SalaryPayoutEmpty() {
  const patternId = useId()
  return (
    <div className="relative flex min-h-20 flex-1 flex-col items-center justify-center gap-2 overflow-hidden rounded-xl px-4 py-3">
      <svg
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute inset-0 size-full text-badge-green-foreground/[0.16] [mask-image:radial-gradient(ellipse_at_center,transparent_20%,black_90%)]"
      >
        <defs>
          <pattern
            id={patternId}
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="10"
              stroke="currentColor"
              strokeWidth="1"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
      <span
        aria-hidden="true"
        className="relative flex size-9 items-center justify-center rounded-xl bg-card text-muted-foreground ring-1 ring-border/70"
      >
        <IconReceipt className="size-icon-md" />
      </span>
      <p className="relative max-w-60 text-center text-xs leading-relaxed text-muted-foreground">
        გაცემული უწყისი, ბონუსები და ჯარიმები ჯერ არ დაფიქსირებულა.
      </p>
    </div>
  )
}
