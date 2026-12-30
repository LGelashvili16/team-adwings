import { useId } from 'react'
import {
  IconBeach,
  IconCalendarDollar,
  IconCalendarEvent,
  IconCalendarX,
  IconChevronRight,
  IconClockHour4,
  IconClockPlus,
  IconMapPin,
  IconMoon,
  IconPlane,
  IconRoute,
} from '@tabler/icons-react'
import type { Icon } from '@tabler/icons-react'
import { Button } from '#/components/ui/button'
import type { AttendancePayrollItemKind } from '#/features/payroll/attendance-payroll.types'
import type { ReviewReasonGroup } from '../review-sheet.reasons'

const kindIcons: Record<AttendancePayrollItemKind, Icon> = {
  fixed_rest_day_bonus: IconBeach,
  fixed_overtime: IconClockPlus,
  fixed_evening_premium: IconMoon,
  salary_start_check: IconCalendarEvent,
  missing_scheduled_day: IconCalendarX,
  worked_unpaid_day: IconCalendarDollar,
  hourly_earning: IconClockHour4,
  gps_job_earning: IconMapPin,
  gps_travel: IconRoute,
  fixed_gps_travel: IconRoute,
  business_trip_day: IconPlane,
  business_trip_pay: IconPlane,
}

/** Day numbers shown on a tile before the rest collapse into "+N". */
const SHOWN_DAYS = 6

/** The group's days as day-of-month numbers, such as "1, 2, 3, 8 +4". */
function describeDays(items: ReviewReasonGroup['items']) {
  const days = [...new Set(items.map((item) => Number(item.date.slice(8))))]
  const shown = days.slice(0, SHOWN_DAYS).join(', ')
  const rest = days.length - SHOWN_DAYS
  return rest > 0 ? `${shown} +${rest}` : shown
}

/**
 * One group of similar waiting items as a tile, in the manner of smart lists: the kind's icon
 * and the count lead, the reason and the days follow. The whole tile opens the bulk decision.
 */
export function ReasonGroupTile({
  group,
  disabled,
  onDecide,
}: {
  group: ReviewReasonGroup
  disabled: boolean
  onDecide: (group: ReviewReasonGroup) => void
}) {
  const reasonsId = useId()
  const sample = group.items.at(0)
  const KindIcon = sample ? kindIcons[sample.itemKind] : IconCalendarX
  const count = group.items.length

  return (
    <Button
      type="button"
      variant="outline"
      depth="raised"
      // A short name for the action; the reasons and days are its description.
      aria-label={`${group.kindLabel}, ${count} ჩანაწერი. ერთად გადაწყვეტა`}
      aria-describedby={reasonsId}
      disabled={disabled}
      onClick={() => onDecide(group)}
      className="group/tile h-auto w-full flex-col items-stretch gap-2.5 rounded-xl p-3 text-left font-normal whitespace-normal"
    >
      <span className="flex items-start justify-between gap-3">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-badge-yellow text-badge-yellow-foreground"
        >
          <KindIcon className="size-icon-md" />
        </span>
        <span className="text-2xl leading-none font-semibold text-foreground tabular-nums">
          {count}
        </span>
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-label font-semibold text-foreground">
          {group.kindLabel}
        </span>
        {/* One line per reason, so a shared first reason cannot hide the one that differs. */}
        <span id={reasonsId} className="text-caption flex flex-col gap-0.5">
          {group.reasonLabels.map((label) => (
            <span key={label} className="line-clamp-2">
              {label}
            </span>
          ))}
          <span className="sr-only">დღეები: {describeDays(group.items)}</span>
        </span>
      </span>
      <span className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-2">
        <span className="text-caption truncate tabular-nums" aria-hidden="true">
          {describeDays(group.items)}
        </span>
        <span
          aria-hidden="true"
          className="text-caption inline-flex shrink-0 items-center gap-0.5 font-medium text-primary"
        >
          ერთად გადაწყვეტა
          <IconChevronRight className="size-icon-sm transition-transform group-hover/tile:translate-x-0.5" />
        </span>
      </span>
    </Button>
  )
}
