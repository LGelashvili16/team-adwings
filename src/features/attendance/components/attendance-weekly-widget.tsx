import { Link } from '@tanstack/react-router'
import {
  IconArrowUpRight,
  IconCalendarCheck,
  IconChartBar,
  IconClock,
} from '@tabler/icons-react'
import { Badge } from '#/components/ui/badge'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import { attendanceWeek, formatAttendanceDuration } from '../attendance.rules'
import { formatAttendanceDate } from '../attendance.presentation'
import { useElapsedSeconds } from '../hooks/use-elapsed-seconds'
import type { AttendanceOverview } from '../attendance.types'
import { AttendanceWeeklyChart } from './attendance-weekly-chart'

const weekdayLabels = ['ორ', 'სა', 'ოთ', 'ხუ', 'პა', 'შა', 'კვ']

/** Short Georgian week range, collapsing the month when both ends share it: 7 - 13 დეკ. */
function formatWeekRange(start: string, end: string) {
  const sameMonth = start.slice(0, 7) === end.slice(0, 7)
  const from = sameMonth
    ? String(Number(start.slice(8)))
    : formatAttendanceDate(start, true)
  return `${from} - ${formatAttendanceDate(end, true)}`
}

export function AttendanceWeeklyWidget({
  overview,
}: {
  overview: AttendanceOverview
}) {
  const week = attendanceWeek(overview.workday.date)
  const running =
    overview.openSession !== null &&
    overview.openSession.workDate >= week.start &&
    overview.openSession.workDate <= overview.workday.date
  const elapsed = useElapsedSeconds(
    running,
    undefined,
    undefined,
    `${overview.serverNow}:${overview.openSession?.id ?? 'stopped'}`,
  )
  const seconds = overview.week.seconds + elapsed
  // An existing private query cache may predate this projection. Keep totals visible without inventing daily data.
  const daily = Array.isArray(overview.week.daily) ? overview.week.daily : null
  const days = weekdayLabels.map((label, index) => {
    const value = new Date(`${week.start}T12:00:00Z`)
    value.setUTCDate(value.getUTCDate() + index)
    const date = value.toISOString().slice(0, 10)
    return {
      date,
      label,
      seconds:
        (daily?.find((day) => day.date === date)?.seconds ?? 0) +
        (running && overview.openSession?.workDate === date ? elapsed : 0),
    }
  })
  const late = overview.week.lateSeconds > 0
  const workedMinutes = Math.floor(seconds / 60)
  return (
    <Card size="sm" className="@container/weekly h-full rounded-2xl">
      <CardHeader>
        <CardTitle className="text-card-title flex items-center gap-control-gap">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary md:size-9 md:rounded-xl">
            <IconChartBar
              className="size-icon-md md:size-icon-lg"
              aria-hidden="true"
            />
          </span>
          ამ კვირაში
        </CardTitle>
        <CardAction className="flex items-center gap-1 self-center">
          <span className="text-caption tabular-nums">
            {formatWeekRange(week.start, week.end)}
          </span>
          {/* The dashboard has no recent-attendance table; the full history is one click away. */}
          <Link
            to="/attendance"
            aria-label="დასწრების ისტორიის გახსნა"
            className="inline-flex size-control-sm shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <IconArrowUpRight className="size-icon-md" aria-hidden="true" />
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-3">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className="flex flex-col gap-0.5">
            {/* Whole hours and minutes read more precisely than decimal hours such as 38.8. */}
            <p className="text-metric text-foreground">
              {Math.floor(workedMinutes / 60)}
              <WorkedUnit>სთ</WorkedUnit> {workedMinutes % 60}
              <WorkedUnit>წთ</WorkedUnit>
            </p>
            <span className="text-xs text-muted-foreground">
              ნამუშევარი დრო
            </span>
          </div>
          {/* Wide cards stack the badges beside the hours to keep the card short; narrow cards wrap them below. */}
          <ul className="flex flex-wrap items-center gap-1.5 pb-1 @min-[20rem]/weekly:flex-col @min-[20rem]/weekly:items-end">
            <li>
              <Badge variant="secondary">
                <IconCalendarCheck
                  aria-hidden="true"
                  data-icon="inline-start"
                />
                {overview.week.days} სამუშაო დღე
              </Badge>
            </li>
            <li>
              <Badge variant={late ? 'orange' : 'green'}>
                <IconClock aria-hidden="true" data-icon="inline-start" />
                {late
                  ? `დაგვიანება ${formatAttendanceDuration(overview.week.lateSeconds)}`
                  : 'დაგვიანების გარეშე'}
              </Badge>
            </li>
          </ul>
        </div>
        {daily ? (
          <AttendanceWeeklyChart
            days={days}
            today={overview.workday.date}
            running={running}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}

function WorkedUnit({ children }: { children: string }) {
  return (
    // The space sits inside the smaller unit text, so the gap stays tight while the text still reads 38 სთ 48 წთ.
    <span className="text-lg font-medium tracking-normal text-muted-foreground md:text-xl">
      {' '}
      {children}
    </span>
  )
}
