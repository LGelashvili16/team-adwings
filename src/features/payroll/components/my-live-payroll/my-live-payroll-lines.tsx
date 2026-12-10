import { Badge } from '#/components/ui/badge'
import { formatGeorgianDate } from '#/lib/date-format'
import { cn } from '#/lib/utils'
import { monthlyAdjustmentLabels } from '../../monthly.rules'
import { formatSalary } from '../../salary.presentation'
import type { MonthlyAdjustment } from '../../monthly.schemas'

const kindVariant = {
  bonus: 'green',
  premium: 'blue',
  compensation: 'secondary',
  fine: 'red',
} as const

/** Bonuses, premiums and fines HR recorded for the period, each with its date and note. */
export function MyLivePayrollLines({
  lines,
}: {
  lines: readonly MonthlyAdjustment[]
}) {
  return (
    <section
      aria-labelledby="my-live-lines-heading"
      className="flex flex-col gap-control-gap"
    >
      <h3 id="my-live-lines-heading" className="text-sm font-semibold">
        ბონუსები, პრემიები და ჯარიმები
      </h3>
      {lines.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
          ამ პერიოდში ჩანაწერი არ არის.
        </p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card text-sm">
          {lines.map((line, index) => (
            <li
              key={`${line.kind}-${line.date ?? 'undated'}-${index}`}
              className="flex items-start justify-between gap-3 px-4 py-3"
            >
              <div className="flex min-w-0 flex-col items-start gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={kindVariant[line.kind]}>
                    {monthlyAdjustmentLabels[line.kind]}
                  </Badge>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {line.date
                      ? formatGeorgianDate(line.date)
                      : 'თარიღის გარეშე'}
                  </span>
                </div>
                {line.reason ? (
                  <p className="wrap-anywhere text-muted-foreground">
                    {line.reason}
                  </p>
                ) : null}
              </div>
              <span
                className={cn(
                  'shrink-0 font-semibold tabular-nums',
                  line.kind === 'fine' && 'text-destructive',
                )}
              >
                {line.kind === 'fine' ? '-' : '+'}
                {formatSalary({ amountMinor: line.amountMinor })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
