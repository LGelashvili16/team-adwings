import { useMemo } from 'react'
import type { ReactElement } from 'react'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { IconChevronRight } from '@tabler/icons-react'
import { TimesheetSortTitle } from './timesheet-sort-title'
import {
  formatAttendanceDateTime,
  formatAttendanceTime,
  formatWorkedTime,
} from '#/features/attendance/attendance.rules'
import type { TimesheetDay, TimesheetSearch } from '../timesheets.types'
import { mergeAbsencesByDate } from '#/features/attendance/attendance-absences.rules'
import { AttendanceAbsenceRow } from '#/features/attendance/components/attendance-absence-row'
import type { AbsenceHistoryItem } from '#/features/leave/leave.types'
import { formatAttendanceDate } from '#/features/attendance/attendance.presentation'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import { companyLocalDate } from '#/features/scheduling/scheduling.rules'
import { formatGeorgianDate } from '#/lib/date-format'
import { cn } from '#/lib/utils'

function TimesheetTime({ value, day }: { value: string; day: TimesheetDay }) {
  const date = companyLocalDate(new Date(value), day.timezone)
  return (
    <div className="flex flex-col gap-1">
      <time dateTime={value}>{formatAttendanceTime(value, day.timezone)}</time>
      {date !== day.date ? (
        <span className="text-xs text-muted-foreground">
          {formatAttendanceDate(date, true)}
        </span>
      ) : null}
    </div>
  )
}

type Row = TimesheetDay & { month: string }
const features = tableFeatures({})
const helper = createColumnHelper<typeof features, Row>()
const makeColumns = (
  search?: TimesheetSearch,
  renderLink?: (search: TimesheetSearch) => ReactElement,
  compact = false,
  onOpenDay?: (date: string) => void,
) =>
  helper.columns([
    helper.accessor('employeeName', {
      header: () => (
        <TimesheetSortTitle
          label="თანამშრომელი"
          column="name"
          search={search}
          renderLink={renderLink}
        />
      ),
      cell: ({ row }) => row.original.employeeName,
    }),
    helper.accessor('date', {
      header: () => (
        <TimesheetSortTitle
          label="სამუშაო დღე"
          column="date"
          search={search}
          renderLink={renderLink}
        />
      ),
      cell: ({ row }) => (
        <time dateTime={row.original.date}>
          {compact
            ? formatAttendanceDate(row.original.date, true)
            : formatGeorgianDate(row.original.date)}
        </time>
      ),
    }),
    helper.accessor('firstIn', {
      header: 'პირველი შესვლა',
      cell: ({ row }) =>
        compact ? (
          <TimesheetTime value={row.original.firstIn} day={row.original} />
        ) : (
          formatAttendanceDateTime(row.original.firstIn, row.original.timezone)
        ),
    }),
    helper.accessor('lastOut', {
      header: 'ბოლო გასვლა',
      cell: ({ row }) =>
        row.original.lastOut ? (
          compact ? (
            <TimesheetTime value={row.original.lastOut} day={row.original} />
          ) : (
            formatAttendanceDateTime(
              row.original.lastOut,
              row.original.timezone,
            )
          )
        ) : (
          'მიმდინარე'
        ),
    }),
    helper.accessor('seconds', {
      header: () => (
        <TimesheetSortTitle
          label="აღრიცხული დრო"
          column="seconds"
          search={search}
          renderLink={renderLink}
        />
      ),
      cell: ({ row }) => {
        const gpsVisits = Array.isArray(row.original.gpsVisits)
          ? row.original.gpsVisits
          : []
        return (
          <div className="flex flex-col items-end gap-1.5 tabular-nums">
            <span>{formatWorkedTime(row.original.seconds)}</span>
            {gpsVisits.length > 0 ? (
              <GpsZoneVisitsPopover
                visits={gpsVisits}
                manualSession={{
                  startedAt: row.original.firstIn,
                  endedAt: row.original.lastOut,
                  timezone: row.original.timezone,
                }}
                compact
                align="end"
              />
            ) : null}
          </div>
        )
      },
    }),
    helper.accessor('approvedOutsideSeconds', {
      header: () => (
        <span className="whitespace-nowrap">
          დამტკიცებული
          <br />
          დამატებითი დრო
        </span>
      ),
      cell: ({ row }) => formatWorkedTime(row.original.approvedOutsideSeconds),
    }),
    helper.display({
      id: 'status',
      header: 'სტატუსი',
      cell: ({ row }) => {
        const day = row.original
        return (
          <div className="flex max-w-56 min-w-32 flex-wrap gap-1">
            {day.corrected ? (
              <Badge variant="secondary">შესწორებულია</Badge>
            ) : null}
            {day.open > 0 ? (
              <Badge variant="yellow">მიმდინარე ჩანაწერი</Badge>
            ) : null}
            {day.rejected > 0 ? (
              <Badge variant="red">უარყოფილი: {day.rejected}</Badge>
            ) : null}
            {day.open === 0 && day.pending === 0 && day.rejected === 0 ? (
              <Badge variant="green">დადასტურებული</Badge>
            ) : null}
          </div>
        )
      },
    }),
    ...(onOpenDay
      ? [
          helper.display({
            id: 'sessions',
            header: 'სესიები',
            cell: ({ row }) => (
              <Button
                variant="outline"
                depth="raised"
                size="sm"
                onClick={() => onOpenDay(row.original.date)}
                aria-label={`${formatGeorgianDate(row.original.date)} სესიების ნახვა`}
              >
                სესიები
                <IconChevronRight data-icon="inline-end" aria-hidden="true" />
              </Button>
            ),
          }),
        ]
      : []),
  ])

const cellClassName =
  'px-2.5 py-2.5 text-xs tabular-nums first:pl-4 last:pr-4 md:py-3.5 md:text-sm 2xl:px-3.5 2xl:first:pl-5 2xl:last:pr-5'

/** One employee's history without a chosen sort arrives in ascending date order. */
function absenceOrder(sort: TimesheetSearch['sort']) {
  if (sort === 'date-desc') return 'desc'
  return sort?.startsWith('seconds') ? 'none' : 'asc'
}

export function TimesheetDaysTable({
  rows,
  absences = [],
  search,
  renderLink,
  hideEmployee = false,
  onOpenDay,
}: {
  rows: Array<Row>
  /** Absence requests of the month, placed between the days by date. */
  absences?: ReadonlyArray<AbsenceHistoryItem>
  search?: TimesheetSearch
  renderLink?: (search: TimesheetSearch) => ReactElement
  hideEmployee?: boolean
  onOpenDay?: (date: string) => void
}) {
  const columns = useMemo(() => {
    const result = makeColumns(search, renderLink, hideEmployee, onOpenDay)
    return hideEmployee ? result.slice(1) : result
  }, [search, renderLink, hideEmployee, onOpenDay])
  const table = useTable({
    features,
    columns,
    data: rows,
    getRowId: (row) => `${row.employeeId}-${row.date}-${row.timezone}`,
  })
  const historyRows = mergeAbsencesByDate(
    table.getRowModel().rows,
    absences,
    (row) => row.original.date,
    absenceOrder(search?.sort),
  )
  return (
    <Table className={hideEmployee ? 'min-w-[44rem]' : 'min-w-[60rem]'}>
      <TableHeader className="bg-muted/40">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id}>
            {group.headers.map((header) => (
              <TableHead
                key={header.id}
                className={cn(
                  'h-10 px-2.5 text-xs whitespace-normal first:pl-4 last:pr-4 md:h-11 md:text-sm 2xl:px-3.5 2xl:first:pl-5 2xl:last:pr-5',
                  (header.column.id === 'firstIn' ||
                    header.column.id === 'lastOut') &&
                    'min-w-20',
                  (header.column.id === 'seconds' ||
                    header.column.id === 'approvedOutsideSeconds' ||
                    header.column.id === 'sessions') &&
                    'text-right',
                )}
                aria-sort={
                  search &&
                  (search.sort ?? 'date-desc').startsWith(
                    header.column.id === 'employeeName'
                      ? 'name'
                      : header.column.id,
                  )
                    ? (search.sort ?? 'date-desc').endsWith('desc')
                      ? 'descending'
                      : 'ascending'
                    : undefined
                }
              >
                <table.FlexRender header={header} />
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {historyRows.map((entry) =>
          entry.kind === 'absence' ? (
            <AttendanceAbsenceRow
              key={entry.absence.id}
              absence={entry.absence}
              columnCount={columns.length}
              cellClassName={cellClassName}
            />
          ) : (
            <TableRow key={entry.row.id}>
              {entry.row.getAllCells().map((cell) => (
                <TableCell
                  key={cell.id}
                  className={cn(
                    cellClassName,
                    (cell.column.id === 'seconds' ||
                      cell.column.id === 'approvedOutsideSeconds' ||
                      cell.column.id === 'sessions') &&
                      'text-right',
                  )}
                >
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ),
        )}
      </TableBody>
    </Table>
  )
}
