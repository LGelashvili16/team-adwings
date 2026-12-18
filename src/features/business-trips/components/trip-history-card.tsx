import {
  IconBan,
  IconHistory,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconRoute,
} from '@tabler/icons-react'
import { cn } from 'cn'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import { formatGeorgianDateTime } from '#/lib/date-format'
import { tripEventLabels } from '../business-trips.presentation'
import type { BusinessTripEventAction } from '#/db/schema/business-trips/business-trip.schema'
import type { BusinessTripHistoryEntry } from '../business-trips.types'

/**
 * One icon per kind of change. Only a cancellation is colored: it is the one change that stops
 * the trip being paid, so it should stand out in the history.
 */
const eventIcons: Record<
  BusinessTripEventAction,
  { icon: typeof IconPlus; tone: string }
> = {
  created: { icon: IconPlus, tone: 'bg-muted text-muted-foreground' },
  updated: { icon: IconPencil, tone: 'bg-muted text-muted-foreground' },
  route_recalculated: {
    icon: IconRefresh,
    tone: 'bg-muted text-muted-foreground',
  },
  drive_corrected: { icon: IconRoute, tone: 'bg-muted text-muted-foreground' },
  cancelled: { icon: IconBan, tone: 'bg-destructive/10 text-destructive' },
}

/** The trip's change history, newest first, as a timeline: what changed, who, when and why. */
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
        <ol className="flex flex-col">
          {history.map((entry, index) => {
            const { icon: Icon, tone } = eventIcons[entry.action]
            const last = index === history.length - 1
            return (
              <li key={entry.id} className="relative flex gap-3 pb-5 last:pb-0">
                {/* The rail joins each change to the one before it; the oldest has none below. */}
                {last ? null : (
                  <span
                    aria-hidden="true"
                    className="absolute top-9 bottom-1 left-4 w-px -translate-x-1/2 bg-border"
                  />
                )}
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-full',
                    tone,
                  )}
                >
                  <Icon className="size-icon-sm" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1">
                  <span className="font-medium">
                    {tripEventLabels[entry.action]}
                  </span>
                  <span className="text-caption">
                    <time dateTime={entry.createdAt} className="tabular-nums">
                      {formatGeorgianDateTime(entry.createdAt, timezone)}
                    </time>
                    {' · '}
                    {/* A name moves to the next line whole rather than splitting. */}
                    <span className="whitespace-nowrap">{entry.actorName}</span>
                  </span>
                  <p className="mt-1 text-sm break-words text-muted-foreground">
                    {entry.reason}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      </CardContent>
    </Card>
  )
}
