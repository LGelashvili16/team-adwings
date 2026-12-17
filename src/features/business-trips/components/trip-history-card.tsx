import { IconHistory } from '@tabler/icons-react'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { formatGeorgianDateTime } from '#/lib/date-format'
import { tripEventLabels } from '../business-trips.presentation'
import type { BusinessTripHistoryEntry } from '../business-trips.types'

/** The trip's change history, newest first, with who changed it, when and why. */
export function TripHistoryCard({
  history,
  timezone,
}: {
  history: BusinessTripHistoryEntry[]
  timezone: string
}) {
  return (
    <Card className="shadow-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-card-title">
          <IconHistory
            className="size-icon-md text-muted-foreground"
            aria-hidden="true"
          />
          ცვლილებების ისტორია
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-3">
          {history.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-col gap-0.5 border-l-2 pl-3"
            >
              <span className="text-label">
                {tripEventLabels[entry.action]} · {entry.actorName}
              </span>
              <span className="text-caption tabular-nums">
                {formatGeorgianDateTime(entry.createdAt, timezone)}
              </span>
              <span className="text-body text-muted-foreground break-words">
                {entry.reason}
              </span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}
