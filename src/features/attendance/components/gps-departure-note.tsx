import { IconRoute } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { formatAttendanceTime, formatWorkedTime } from '../attendance.rules'
import type { GpsDepartureInfo } from '../attendance.types'

/** Why GPS left a session open for HR, in HR's words. */
const flagReasonLabels: Record<
  NonNullable<GpsDepartureInfo['flagReason']>,
  string
> = {
  trip_before_session:
    'მანქანა ობიექტისკენ სესიის დაწყებამდე დაიძრა, ამიტომ თანამშრომელი მასში არ იყო.',
  no_clear_trip:
    'GPS-ით გამგზავრების დრო ვერ დადგინდა, მაგალითად ტრეკერი გზაში არ აგზავნიდა სიგნალს.',
}

/**
 * GPS evidence on a session: a badge when the server ended it as the job's vehicle left, with the
 * departure and, for HR, the stops on the way it walked over so a working stop can be given back.
 * A flagged session is shown only to reviewers (`showReview`), with the reason it stayed open.
 */
export function GpsDepartureNote({
  departure,
  timezone,
  showReview,
}: {
  departure: GpsDepartureInfo
  timezone: string
  showReview: boolean
}) {
  if (departure.outcome === 'flagged') {
    if (!showReview || !departure.flagReason) return null
    return (
      <div className="flex flex-col items-start gap-1">
        <Badge variant="yellow">GPS: გასვლა გადასამოწმებელია</Badge>
        <span className="max-w-64 text-xs text-muted-foreground">
          {flagReasonLabels[departure.flagReason]}
        </span>
      </div>
    )
  }
  if (!departure.departedAt) return null
  const time = formatAttendanceTime(departure.departedAt, timezone)
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge variant="sky">
        <IconRoute data-icon="inline-start" aria-hidden="true" />
        GPS-ით დასრულდა
      </Badge>
      <span className="max-w-64 text-xs text-muted-foreground">
        {departure.trigger === 'office_exit'
          ? `სამუშაოს მანქანა ოფისიდან ${time}-ზე გავიდა.`
          : `სამუშაოს მანქანა ობიექტისკენ ${time}-ზე დაიძრა.`}
      </span>
      {showReview && departure.crewCorrected ? (
        <span className="max-w-64 text-xs text-badge-yellow-foreground">
          GPS ვიზიტის შემსრულებლებიდან თანამშრომელი ამოღებულია, ამიტომ ეს
          დასრულება შეიძლება არასწორი იყოს. გადაამოწმეთ გასვლის დრო.
        </span>
      ) : null}
      {showReview && departure.silentExit ? (
        <span className="max-w-64 text-xs text-badge-yellow-foreground">
          ტრეკერი ოფისიდან გასვლის შემდეგ გაითიშა, ამიტომ გასვლის დრო მისი
          პირველი სიგნალით დადგინდა ზონის გარეთ. გადაამოწმეთ.
        </span>
      ) : null}
      {showReview && departure.stops.length > 0 ? (
        <ul
          aria-label="გაჩერებები გზაში"
          className="flex flex-col gap-0.5 text-xs text-muted-foreground"
        >
          {departure.stops.map((stop) => (
            <li key={stop.startAt} className="tabular-nums">
              გაჩერება {formatAttendanceTime(stop.startAt, timezone)} -{' '}
              {formatAttendanceTime(stop.endAt, timezone)} (
              {formatWorkedTime(
                (Date.parse(stop.endAt) - Date.parse(stop.startAt)) / 1000,
              )}
              )
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
