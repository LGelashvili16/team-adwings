import {
  IconClockPlay,
  IconDatabase,
  IconGauge,
  IconParking,
  IconRoute,
} from '@tabler/icons-react'
import { Card } from '#/components/ui/card'
import {
  formatGpsDistance,
  formatGpsDuration,
  formatGpsSpeed,
} from '../gps-history.format'
import type { GpsActivitySummary } from '../gps-track'

/** Period totals derived from the recorded route, shown above the map. */
export function GpsHistoryStats({
  summary,
  total,
  invalid,
}: {
  summary: GpsActivitySummary
  total: number
  invalid: number
}) {
  const trips = summary.activities.filter(
    (activity) => activity.kind === 'trip',
  ).length
  const tiles = [
    {
      label: 'მანძილი',
      value: formatGpsDistance(summary.distanceKm),
      caption: `${trips.toLocaleString('ka-GE')} მგზავრობა`,
      icon: IconRoute,
    },
    {
      label: 'მოძრაობაში',
      value: formatGpsDuration(summary.movingMs),
      caption:
        summary.movingMs > 0
          ? `საშუალოდ ${formatGpsSpeed(summary.averageSpeedKmh)}`
          : 'მოძრაობა არ დაფიქსირებულა',
      icon: IconClockPlay,
    },
    {
      label: 'გაჩერებები',
      value: summary.stopCount.toLocaleString('ka-GE'),
      caption:
        summary.stopCount > 0
          ? `ჯამში ${formatGpsDuration(summary.stoppedMs)}`
          : 'გაჩერება არ დაფიქსირებულა',
      icon: IconParking,
    },
    {
      label: 'მაქს. სიჩქარე',
      value: formatGpsSpeed(summary.maxSpeedKmh),
      caption: 'პერიოდის მაქსიმუმი',
      icon: IconGauge,
    },
    {
      label: 'GPS ჩანაწერები',
      value: total.toLocaleString('ka-GE'),
      caption:
        invalid > 0
          ? `${invalid.toLocaleString('ka-GE')} არავალიდური`
          : 'ყველა ვალიდურია',
      icon: IconDatabase,
    },
  ]
  return (
    <section aria-label="პერიოდის მაჩვენებლები">
      <dl className="grid grid-cols-2 gap-group-gap md:grid-cols-3 xl:grid-cols-5">
        {tiles.map(({ label, value, caption, icon: Icon }, index) => (
          <Card
            key={label}
            size="sm"
            className={
              index === tiles.length - 1
                ? 'col-span-2 gap-1 rounded-2xl px-(--card-spacing) md:col-span-1'
                : 'gap-1 rounded-2xl px-(--card-spacing)'
            }
          >
            <dt className="flex items-center gap-1.5 text-caption">
              <Icon className="size-icon-sm shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </dt>
            <dd className="text-xl font-semibold tracking-tight tabular-nums md:text-2xl">
              {value}
            </dd>
            <dd className="truncate text-caption tabular-nums">{caption}</dd>
          </Card>
        ))}
      </dl>
    </section>
  )
}
