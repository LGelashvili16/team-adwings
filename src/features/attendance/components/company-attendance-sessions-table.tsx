import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { Badge } from '#/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import {
  formatAttendanceDateTime,
  formatAttendanceLocalInput,
  formatWorkedTime,
  sessionMetrics,
  needsSessionReview,
  sessionNeedsCheck,
} from '../attendance.rules'
import {
  autoClosedSessionBadge,
  needsCheckSessionLabel,
  scheduleClosedSessionLabel,
  uncountedSessionLabel,
} from '../attendance.presentation'
import type { CompanyAttendanceSession } from '../company-attendance.types'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import { matchGpsVisitsForSession } from '#/features/gps/gps-visit.types'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { AbsenceHistoryItem } from '#/features/leave/leave.types'
import { mergeAbsencesByDate } from '../attendance-absences.rules'
import { AttendanceAbsenceRow } from './attendance-absence-row'
import { AttendanceDeviationBadges } from './attendance-deviation-badges'
import { AttendanceRecordButton } from './attendance-record-sheet'
import { GpsPayrollReviewLink } from './gps-payroll-review-link'
import { GpsDepartureNote } from './gps-departure-note'
import { useMemo } from 'react'

type SessionRowInput = CompanyAttendanceSession & {
  serverNow: string
}
type Row = SessionRowInput & {
  matchedGpsVisits: EmployeeGpsZoneVisit[]
  /** Employee whose GPS chip links to their payroll sheet; null hides the link. */
  gpsPayrollUserId: string | null
}
const features = tableFeatures({})
const helper = createColumnHelper<typeof features, Row>()
const columns = helper.columns([
  helper.accessor('startedAt', {
    header: 'შესვლა',
    cell: ({ row }) => (
      <div className="flex min-w-44 flex-col gap-1">
        <span className="whitespace-nowrap tabular-nums">
          {formatAttendanceDateTime(
            row.original.startedAt,
            row.original.timezone,
          )}
        </span>
        <span className="text-xs text-muted-foreground">
          აღრიცხა: {row.original.startedBy ?? 'ისტორიული ჩანაწერი'}
        </span>
      </div>
    ),
  }),
  helper.accessor('endedAt', {
    header: 'გასვლა',
    cell: ({ row }) => (
      <div className="flex min-w-44 flex-col gap-1">
        <span className="whitespace-nowrap tabular-nums">
          {row.original.endedAt
            ? formatAttendanceDateTime(
                row.original.endedAt,
                row.original.timezone,
              )
            : 'მიმდინარე'}
        </span>
        {row.original.endedAt ? (
          <span className="text-xs text-muted-foreground">
            აღრიცხა:{' '}
            {row.original.endedBy ??
              (row.original.gpsDeparture?.outcome === 'closed'
                ? 'სისტემა (GPS)'
                : row.original.autoClosedAt || row.original.scheduleClosedAt
                  ? 'სისტემა'
                  : 'ისტორიული ჩანაწერი')}
          </span>
        ) : null}
      </div>
    ),
  }),
  helper.display({
    id: 'duration',
    header: 'აღრიცხული დრო',
    cell: ({ row }) => (
      <div className="flex flex-col gap-1.5 tabular-nums">
        <span>
          {formatWorkedTime(
            sessionMetrics(
              row.original.startedAt,
              row.original.endedAt,
              row.original.expectedStartAt,
              row.original.expectedEndAt,
              row.original.serverNow,
              row.original,
            ).seconds,
          )}
        </span>
        {row.original.matchedGpsVisits.length > 0 ? (
          <GpsZoneVisitsPopover
            visits={row.original.matchedGpsVisits}
            serverNow={row.original.serverNow}
            manualSession={{
              startedAt: row.original.startedAt,
              endedAt: row.original.endedAt,
              timezone: row.original.timezone,
            }}
            compact
            footer={
              row.original.gpsPayrollUserId ? (
                <GpsPayrollReviewLink
                  userId={row.original.gpsPayrollUserId}
                  visits={row.original.matchedGpsVisits}
                />
              ) : null
            }
          />
        ) : null}
      </div>
    ),
  }),
  helper.accessor('reviewState', {
    header: 'სტატუსი',
    cell: ({ row }) => {
      const item = row.original
      const metrics = sessionMetrics(
        item.startedAt,
        item.endedAt,
        item.expectedStartAt,
        item.expectedEndAt,
        item.serverNow,
        item,
      )
      return (
        <div className="flex min-w-36 flex-col gap-1.5">
          {item.manuallyRecorded ? (
            <Badge variant="secondary">ხელით აღრიცხული</Badge>
          ) : null}
          {item.autoClosedAt
            ? (() => {
                const autoClosed = autoClosedSessionBadge(item.reviewState)
                return (
                  <Badge variant={autoClosed.variant}>{autoClosed.label}</Badge>
                )
              })()
            : null}
          {item.uncounted ? (
            <Badge variant="red">{uncountedSessionLabel}</Badge>
          ) : null}
          {item.gpsDeparture ? (
            <GpsDepartureNote
              departure={item.gpsDeparture}
              timezone={item.timezone}
              showReview={item.canReview || item.canCorrect}
            />
          ) : null}
          {item.scheduleClosedAt ? (
            <Badge variant="secondary">{scheduleClosedSessionLabel}</Badge>
          ) : null}
          {item.endedAt && !item.autoClosedAt && sessionNeedsCheck(item) ? (
            <Badge variant="yellow">{needsCheckSessionLabel}</Badge>
          ) : null}
          {item.reviewState === 'approved' ||
          item.reviewState === 'rejected' ? (
            <Badge variant={item.reviewState === 'approved' ? 'green' : 'red'}>
              {item.reviewState === 'approved' ? 'დადასტურებული' : 'უარყოფილი'}
            </Badge>
          ) : null}
          <AttendanceDeviationBadges
            corrected={Boolean(
              (item.originalStartedAt &&
                item.originalStartedAt !== item.startedAt) ||
              (item.endedAt &&
                item.originalEndedAt !== item.endedAt &&
                (!item.autoClosedAt || item.autoClosedAt !== item.endedAt)),
            )}
            {...metrics}
            lateSeconds={item.isFirstOfDay ? metrics.lateSeconds : 0}
            earlyStartSeconds={
              item.isFirstOfDay ? metrics.earlyStartSeconds : 0
            }
            earlySeconds={item.isLastOfDay ? metrics.earlySeconds : 0}
            approvedOutsideSeconds={item.approvedOutsideSeconds}
          />
          {!item.endedAt &&
          needsSessionReview(
            item.startedAt,
            item.serverNow,
            item.maxOpenHours,
          ) ? (
            <Badge variant="red">ხანგრძლივი ჩანაწერი გადასამოწმებელია</Badge>
          ) : null}
        </div>
      )
    },
  }),
  helper.display({
    id: 'schedule',
    header: 'დაგეგმილი განრიგი',
    cell: ({ row }) => {
      const { expectedStartAt, expectedEndAt, timezone } = row.original
      if (expectedStartAt === expectedEndAt)
        return <Badge variant="secondary">არასამუშაო დღე</Badge>
      const start = formatAttendanceLocalInput(expectedStartAt, timezone)
      const end = formatAttendanceLocalInput(expectedEndAt, timezone)
      const overnight = start.slice(0, 10) !== end.slice(0, 10)
      return (
        <span className="whitespace-nowrap tabular-nums">
          <time dateTime={expectedStartAt}>{start.slice(11)}</time>
          {' - '}
          <time dateTime={expectedEndAt}>
            {overnight
              ? formatAttendanceDateTime(expectedEndAt, timezone)
              : end.slice(11)}
          </time>
        </span>
      )
    },
  }),
  helper.display({
    id: 'actions',
    header: 'მოქმედებები',
    cell: ({ row }) => <AttendanceRecordButton session={row.original} />,
  }),
])
const cellClassName =
  'px-2.5 py-2.5 text-xs whitespace-normal first:pl-4 last:pr-4 md:py-3.5 md:text-sm 2xl:px-4'

export function CompanyAttendanceSessionsTable({
  rows,
  absences = [],
  gpsVisits = [],
  gpsPayrollUserId = null,
}: {
  rows: Array<SessionRowInput>
  /** Absence requests of the period, placed between the sessions by date. */
  absences?: ReadonlyArray<AbsenceHistoryItem>
  gpsVisits?: readonly EmployeeGpsZoneVisit[]
  gpsPayrollUserId?: string | null
}) {
  const enrichedRows = useMemo<Array<Row>>(
    () =>
      rows.map((session) => ({
        ...session,
        matchedGpsVisits: matchGpsVisitsForSession(
          session,
          gpsVisits,
          session.serverNow,
        ),
        gpsPayrollUserId,
      })),
    [rows, gpsVisits, gpsPayrollUserId],
  )
  const visibleColumns = useMemo(
    () =>
      enrichedRows.some((row) => row.canReview || row.canCorrect)
        ? columns
        : columns.filter((column) => column.id !== 'actions'),
    [enrichedRows],
  )
  const table = useTable({
    features,
    columns: visibleColumns,
    data: enrichedRows,
    getRowId: (row) => row.id,
  })
  // Week and month periods list the newest session first.
  const historyRows = mergeAbsencesByDate(
    table.getRowModel().rows,
    absences,
    (row) => row.original.date,
    'desc',
  )
  return (
    <Table className="min-w-[48rem]">
      <TableHeader className="bg-muted/40">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id}>
            {group.headers.map((header) => (
              <TableHead
                key={header.id}
                className="h-10 px-2.5 text-xs whitespace-nowrap first:pl-4 last:pr-4 md:h-11 md:text-sm 2xl:px-4"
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
              columnCount={visibleColumns.length}
              cellClassName={cellClassName}
            />
          ) : (
            <TableRow key={entry.row.id}>
              {entry.row.getAllCells().map((cell) => (
                <TableCell key={cell.id} className={cellClassName}>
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
