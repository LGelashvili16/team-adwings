import { Badge } from '#/components/ui/badge'
import { formatGeorgianDate } from '#/lib/date-format'
import { workLocationLabel } from '../scheduling.content'
import type { WorkLocationPlan } from '../scheduling.types'

export function WorkLocationOverrides({
  overrides,
}: {
  overrides: WorkLocationPlan['overrides']
}) {
  if (!overrides.length) return null
  return (
    <div className="flex flex-col gap-control-gap">
      <p className="text-label">უახლოესი ცვლილებები</p>
      <ul className="flex flex-wrap gap-control-gap">
        {overrides.map(({ date, remote }) => (
          <li
            key={date}
            className="flex flex-wrap items-center gap-control-gap rounded-xl border border-border/70 bg-muted/25 px-3 py-1.5 text-xs tabular-nums"
          >
            <time dateTime={date}>{formatGeorgianDate(date)}</time>
            <Badge variant={remote ? 'sky' : 'secondary'}>
              {workLocationLabel(remote)}
            </Badge>
          </li>
        ))}
      </ul>
    </div>
  )
}
