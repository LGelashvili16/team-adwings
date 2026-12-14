import { IconMapPin } from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import { formatAttendanceTime } from '../attendance.rules'
import type { AttendanceOverview } from '../attendance.types'

/**
 * Tells an hourly employee, whose GPS zone time is paid, that their crew tracker is inside a
 * job zone right now. Status only: zone time is paid after review, so no running total is shown.
 */
export function AttendanceGpsZonePanel({
  overview,
}: {
  overview: AttendanceOverview
}) {
  const zone = overview.gpsZone
  if (overview.salaryKind !== 'hourly' || !zone) return null
  return (
    <section
      aria-label="GPS ზონა"
      className="relative flex items-center gap-3 overflow-hidden rounded-xl border border-border/60 bg-muted/30 p-3 md:gap-4 md:p-4"
    >
      <span
        className="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-badge-sky text-badge-sky-foreground md:size-11"
        aria-hidden="true"
      >
        <span className="absolute inset-0 animate-ping rounded-xl bg-badge-sky opacity-40 [animation-duration:2.4s] motion-reduce:hidden" />
        <IconMapPin className="relative size-icon-lg" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-caption font-medium">GPS ზონა</span>
          <Badge variant="sky">ზონაშია</Badge>
        </div>
        <p
          className="truncate text-sm font-medium text-foreground"
          title={zone.jobTitle}
        >
          {zone.jobTitle}
        </p>
        <p className="text-caption">
          შესვლა:{' '}
          <time dateTime={zone.enteredAt} className="tabular-nums">
            {formatAttendanceTime(zone.enteredAt, overview.workday.timezone)}
          </time>
        </p>
      </div>
    </section>
  )
}
