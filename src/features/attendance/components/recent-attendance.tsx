import { Badge } from '#/components/ui/badge'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { IconCalendarCheck } from '@tabler/icons-react'
import { Card, CardContent, CardHeader, CardTitle } from '#/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { formatAttendanceTime, formatWorkedTime } from '../attendance.rules'
import type { AttendanceDay, AttendanceOverview } from '../attendance.types'
import {
  forgottenSessionDayLabel,
  formatAttendanceDate,
} from '../attendance.presentation'
import { mergeAbsencesByDate } from '../attendance-absences.rules'
import { AttendanceAbsenceRow } from './attendance-absence-row'
import { AttendanceDeviationBadges } from './attendance-deviation-badges'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import { companyLocalDate } from '#/features/scheduling/scheduling.rules'

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, AttendanceDay>()
const columns = helper.columns([
  helper.accessor('date', { header: 'თარიღი' }),
  helper.accessor('firstIn', { header: 'შესვლა' }),
  helper.accessor('lastOut', { header: 'გასვლა' }),
  helper.accessor('seconds', { header: 'ნამუშევარი' }),
  helper.display({ id: 'status', header: 'სტატუსი' }),
])

const cellClassName = 'px-3 py-2.5 text-xs md:px-4 md:py-3.5 md:text-sm'

/** The attendance page's work log of recent days, with the absences between them. */
export function RecentAttendance({
  overview,
}: {
  overview: AttendanceOverview
}) {
  const table = useTable({
    features,
    columns,
    data: overview.recent,
    getRowId: (day) => day.date,
  })
  const historyRows = mergeAbsencesByDate(
    table.getRowModel().rows,
    overview.recentAbsences,
    (row) => row.original.date,
    'desc',
  )
  return (
    <Card className="overflow-hidden rounded-2xl pb-0">
      <CardHeader>
        <CardTitle className="text-card-title flex items-center gap-control-gap">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground md:size-9 md:rounded-xl">
            <IconCalendarCheck
              className="size-icon-md md:size-icon-lg"
              aria-hidden="true"
            />
          </span>
          <h2>ბოლო დასწრებები</h2>
        </CardTitle>
      </CardHeader>
      {!historyRows.length ? (
        <CardContent className="pb-6">
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/20 px-4 py-10 text-center">
            <IconCalendarCheck
              className="size-icon-xl text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-body text-muted-foreground">
              დასწრების ჩანაწერები ჯერ არ არის.
            </p>
          </div>
        </CardContent>
      ) : (
        <div className="border-t">
          <Table aria-label="ბოლო დასწრებები">
            <TableHeader className="bg-muted/40">
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id}>
                  {group.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      className="h-10 px-3 text-xs md:h-11 md:px-4 md:text-sm"
                    >
                      <table.FlexRender header={header} />
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {historyRows.map((entry) => {
                if (entry.kind === 'absence')
                  return (
                    <AttendanceAbsenceRow
                      key={entry.absence.id}
                      absence={entry.absence}
                      columnCount={columns.length}
                      cellClassName={cellClassName}
                    />
                  )
                const day = entry.row.original
                return (
                  <TableRow key={day.date}>
                    <TableCell className="px-3 py-2.5 text-xs font-medium whitespace-nowrap md:px-4 md:py-3.5 md:text-sm">
                      {formatAttendanceDate(day.date, true)}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-xs tabular-nums md:px-4 md:py-3.5 md:text-sm">
                      {formatAttendanceTime(day.firstIn, day.timezone)}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-xs tabular-nums md:px-4 md:py-3.5 md:text-sm">
                      {day.lastOut
                        ? `${companyLocalDate(new Date(day.lastOut), day.timezone) !== day.date ? `${formatAttendanceDate(companyLocalDate(new Date(day.lastOut), day.timezone), true)} ` : ''}${formatAttendanceTime(day.lastOut, day.timezone)}`
                        : 'ჯერ არ დაფიქსირებულა'}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-xs tabular-nums md:px-4 md:py-3.5 md:text-sm">
                      <div className="flex flex-col gap-1.5">
                        <span>{formatWorkedTime(day.seconds)}</span>
                        {day.gpsVisits && day.gpsVisits.length > 0 ? (
                          <GpsZoneVisitsPopover
                            visits={day.gpsVisits}
                            serverNow={overview.serverNow}
                            manualSession={{
                              startedAt: day.firstIn,
                              endedAt: day.lastOut,
                              timezone: day.timezone,
                            }}
                            compact
                          />
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2.5 md:px-4 md:py-3.5">
                      <div className="flex flex-wrap gap-1">
                        {day.incomplete ? (
                          <Badge variant={day.requiresReview ? 'red' : 'green'}>
                            {day.requiresReview
                              ? 'გადასამოწმებელია'
                              : day.date < overview.workday.date
                                ? 'წინა დღეს დაწყებული'
                                : 'მიმდინარე'}
                          </Badge>
                        ) : null}
                        {day.uncounted ? (
                          <Badge variant="red">
                            {forgottenSessionDayLabel}
                          </Badge>
                        ) : null}
                        <AttendanceDeviationBadges {...day} />
                        {!day.incomplete &&
                        !day.uncounted &&
                        !day.lateSeconds &&
                        !day.earlySeconds &&
                        !day.outsideSeconds ? (
                          <Badge variant="green">დროულად</Badge>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  )
}
