import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import { formatGeorgianDateTime } from '#/lib/date-format'
import { useMemo } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import {
  IconArrowsSort,
  IconChevronRight,
  IconArrowUp,
  IconArrowDown,
} from '@tabler/icons-react'
import { Avatar, AvatarBadge, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { workLocationLabel } from '#/features/scheduling/scheduling.content'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import {
  autoClosedSessionBadge,
  formatAttendanceDate,
} from '../attendance.presentation'
import {
  formatAttendanceLocalInput,
  formatWorkedTime,
} from '../attendance.rules'
import type {
  CompanyAttendanceAccount,
  CompanyAttendanceSearch,
} from '../company-attendance.types'

function formatDirectoryPunchTime(
  instant: string,
  selectedDate: string | undefined,
  timezone: string,
) {
  const local = formatAttendanceLocalInput(instant, timezone)
  const localDate = local.slice(0, 10)
  const localTime = local.slice(11, 16)
  if (selectedDate && localDate === selectedDate) return localTime
  return `${formatAttendanceDate(localDate, true)}, ${localTime}`
}

function emptyAttendanceLabel(
  status: CompanyAttendanceAccount['attendanceStatus'],
) {
  return status === 'unavailable' ? 'წვდომა შეზღუდულია' : 'არ დაფიქსირებულა'
}

const features = tableFeatures({})
const helper = createColumnHelper<typeof features, CompanyAttendanceAccount>()
export function CompanyAttendanceUsersTable({
  items,
  search,
  timezone,
  selectedDate,
  today,
  canSortAttendance = search.employment !== 'former',
}: {
  items: Array<CompanyAttendanceAccount>
  timezone: string
  search: CompanyAttendanceSearch
  selectedDate?: string
  today?: string
  canSortAttendance?: boolean
}) {
  const navigate = useNavigate()
  const sort = (search.sort ?? 'name-asc').replace('code-', 'username-')
  const isHistoricalDay = Boolean(
    selectedDate && today && selectedDate !== today,
  )
  const attendanceColumnLabel =
    isHistoricalDay && selectedDate
      ? `დასწრება (${format(new Date(`${selectedDate}T12:00:00`), 'd MMM', { locale: ka })})`
      : 'დღევანდელი დასწრება'
  const detailSearch =
    isHistoricalDay && selectedDate ? { date: selectedDate } : undefined
  const columns = useMemo(
    () =>
      helper.columns([
        helper.accessor('name', {
          header: () => (
            <Button
              variant="link"
              size="sm"
              nativeButton={false}
              role="link"
              render={
                <Link
                  to="/manage/attendance"
                  search={{
                    ...search,
                    page: 1,
                    sort: sort === 'name-asc' ? 'name-desc' : 'name-asc',
                  }}
                />
              }
            >
              თანამშრომელი
              {sort.startsWith('name') ? (
                sort.endsWith('desc') ? (
                  <IconArrowDown data-icon="inline-end" aria-hidden="true" />
                ) : (
                  <IconArrowUp data-icon="inline-end" aria-hidden="true" />
                )
              ) : (
                <IconArrowsSort data-icon="inline-end" aria-hidden="true" />
              )}
            </Button>
          ),
          cell: ({ row }) => (
            <div className="flex min-w-0 items-center gap-3">
              <Avatar aria-hidden="true">
                <AvatarFallback>
                  {row.original.name
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join('')
                    .toLocaleUpperCase('ka-GE')}
                </AvatarFallback>
                {row.original.attendanceStatus !== 'unavailable' ? (
                  <AvatarBadge
                    data-attendance-dot={
                      row.original.attendanceStatus === 'working'
                        ? 'active'
                        : 'inactive'
                    }
                    className={
                      row.original.attendanceStatus === 'working'
                        ? 'top-0 right-0 bottom-auto bg-emerald-500 bg-blend-normal ring-card'
                        : 'top-0 right-0 bottom-auto bg-muted-foreground/50 bg-blend-normal ring-card'
                    }
                  />
                ) : null}
              </Avatar>
              <div className="flex min-w-0 flex-col">
                <Link
                  className="group w-fit rounded-md font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  to="/manage/attendance/$userId"
                  params={{ userId: row.original.userId }}
                  search={detailSearch}
                >
                  <span className="group-hover:underline group-hover:underline-offset-4">
                    {row.original.name}
                  </span>
                </Link>
                {row.original.username || row.original.jobTitle ? (
                  <p className="min-w-0 text-xs leading-5 text-muted-foreground">
                    {row.original.username ? (
                      <span className="font-mono">
                        @{row.original.username}
                      </span>
                    ) : null}
                    {row.original.username && row.original.jobTitle ? (
                      <span aria-hidden="true"> · </span>
                    ) : null}
                    {row.original.jobTitle ? (
                      <span>{row.original.jobTitle}</span>
                    ) : null}
                  </p>
                ) : null}
              </div>
            </div>
          ),
        }),
        helper.accessor('salaryKind', {
          header: 'ხელფასის ტიპი',
          cell: ({ row }) => {
            const kind = row.original.salaryKind
            if (kind === 'hourly')
              return <Badge variant="blue">საათობრივი</Badge>
            if (kind === 'monthly')
              return <Badge variant="outline">ყოველთვიური</Badge>
            return (
              <span
                className="text-muted-foreground"
                aria-label="არ არის მითითებული"
              >
                -
              </span>
            )
          },
        }),
        helper.accessor('attendanceStatus', {
          header: () =>
            canSortAttendance ? (
              <Button
                variant="link"
                size="sm"
                nativeButton={false}
                role="link"
                render={
                  <Link
                    to="/manage/attendance"
                    search={{
                      ...search,
                      page: 1,
                      sort:
                        sort === 'attendance-desc'
                          ? 'attendance-asc'
                          : 'attendance-desc',
                    }}
                  />
                }
              >
                {attendanceColumnLabel}
                {sort.startsWith('attendance') ? (
                  sort.endsWith('desc') ? (
                    <IconArrowDown data-icon="inline-end" aria-hidden="true" />
                  ) : (
                    <IconArrowUp data-icon="inline-end" aria-hidden="true" />
                  )
                ) : (
                  <IconArrowsSort data-icon="inline-end" aria-hidden="true" />
                )}
              </Button>
            ) : (
              attendanceColumnLabel
            ),
          cell: ({ row }) => {
            const status = row.original.attendanceStatus
            const autoClosed = row.original.autoClosed
              ? autoClosedSessionBadge(
                  row.original.autoClosedPending ? 'pending' : 'resolved',
                )
              : null
            return (
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={status === 'working' ? 'green' : 'secondary'}>
                  {status === 'working'
                    ? 'სამუშაოზეა'
                    : status === 'recorded'
                      ? 'დაფიქსირებულია'
                      : status === 'unavailable'
                        ? 'წვდომა შეზღუდულია'
                        : status === 'former'
                          ? 'ყოფილი თანამშრომელი'
                          : 'არ დაფიქსირებულა'}
                </Badge>
                {row.original.remoteWorkday ? (
                  <Badge variant="blue">{workLocationLabel(true)}</Badge>
                ) : null}
                {autoClosed ? (
                  <Badge
                    variant={autoClosed.variant}
                    className="h-auto max-w-full whitespace-normal py-0.5 text-left leading-snug"
                  >
                    {autoClosed.label}
                  </Badge>
                ) : null}
              </div>
            )
          },
        }),
        helper.accessor('dayCheckIn', {
          header: 'შემოსვლა',
          cell: ({ row }) =>
            row.original.dayCheckIn ? (
              <time
                dateTime={row.original.dayCheckIn}
                title={formatGeorgianDateTime(
                  row.original.dayCheckIn,
                  timezone,
                )}
                className="whitespace-nowrap tabular-nums"
              >
                {formatDirectoryPunchTime(
                  row.original.dayCheckIn,
                  selectedDate,
                  timezone,
                )}
              </time>
            ) : (
              <span
                className="text-muted-foreground"
                aria-label={emptyAttendanceLabel(row.original.attendanceStatus)}
              >
                -
              </span>
            ),
        }),
        helper.accessor('dayCheckOut', {
          header: 'გასვლა',
          cell: ({ row }) =>
            row.original.attendanceStatus === 'working' ? (
              <span className="whitespace-nowrap text-muted-foreground">
                მიმდინარე
              </span>
            ) : row.original.dayCheckOut ? (
              <time
                dateTime={row.original.dayCheckOut}
                title={formatGeorgianDateTime(
                  row.original.dayCheckOut,
                  timezone,
                )}
                className="whitespace-nowrap tabular-nums"
              >
                {formatDirectoryPunchTime(
                  row.original.dayCheckOut,
                  selectedDate,
                  timezone,
                )}
              </time>
            ) : (
              <span
                className="text-muted-foreground"
                aria-label={emptyAttendanceLabel(row.original.attendanceStatus)}
              >
                -
              </span>
            ),
        }),
        helper.accessor('dayWorkedSeconds', {
          header: 'აღრიცხული დრო',
          cell: ({ row }) =>
            row.original.daySessionCount > 0 &&
            row.original.dayWorkedSeconds !== null ? (
              <div className="flex flex-col gap-0.5 tabular-nums">
                <span className="font-medium">
                  {formatWorkedTime(row.original.dayWorkedSeconds)}
                </span>
                {row.original.daySessionCount > 1 ? (
                  <span className="text-xs text-muted-foreground">
                    {row.original.daySessionCount} სესია
                  </span>
                ) : null}
              </div>
            ) : (
              <span
                className="text-muted-foreground"
                aria-label={emptyAttendanceLabel(row.original.attendanceStatus)}
              >
                -
              </span>
            ),
        }),
        helper.display({
          id: 'details',
          header: () => <span className="sr-only">დეტალები</span>,
          cell: ({ row }) => (
            <Button
              variant="ghost"
              size="icon-sm"
              nativeButton={false}
              role="link"
              render={
                <Link
                  to="/manage/attendance/$userId"
                  params={{ userId: row.original.userId }}
                  search={detailSearch}
                  aria-label={`სესიების ნახვა: ${row.original.name}`}
                />
              }
            >
              <IconChevronRight aria-hidden="true" />
            </Button>
          ),
        }),
      ]),
    [
      attendanceColumnLabel,
      canSortAttendance,
      detailSearch,
      search,
      selectedDate,
      sort,
      timezone,
    ],
  )
  const table = useTable({
    features,
    columns,
    data: items,
    getRowId: (row) => row.userId,
  })
  return (
    <Table className="min-w-[60rem] table-fixed">
      <colgroup>
        <col className="w-[21.5%]" />
        <col className="w-[11.5%]" />
        <col />
        <col className="w-[11%]" />
        <col className="w-[11.5%]" />
        <col className="w-[12%]" />
        <col className="w-12" />
      </colgroup>
      <TableHeader className="bg-muted/40">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id}>
            {group.headers.map((header) => {
              const isSortedColumn =
                (header.column.id === 'name' && sort.startsWith('name')) ||
                (header.column.id === 'attendanceStatus' &&
                  canSortAttendance &&
                  sort.startsWith('attendance'))
              return (
                <TableHead
                  key={header.id}
                  className={
                    header.column.id === 'details'
                      ? 'h-12 px-2 text-right'
                      : 'h-12 px-4'
                  }
                  aria-sort={
                    isSortedColumn
                      ? sort.endsWith('desc')
                        ? 'descending'
                        : 'ascending'
                      : undefined
                  }
                >
                  <table.FlexRender header={header} />
                </TableHead>
              )
            })}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map((row) => (
          <TableRow
            key={row.id}
            className="cursor-pointer focus-within:bg-muted/50"
            onClick={(event) => {
              if (
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                window.getSelection()?.toString() ||
                (event.target instanceof Element &&
                  event.target.closest(
                    'a, button, input, textarea, select, [role="button"], [role="link"], [contenteditable="true"]',
                  ))
              )
                return
              void navigate({
                to: '/manage/attendance/$userId',
                params: { userId: row.original.userId },
                ...(detailSearch ? { search: detailSearch } : {}),
              })
            }}
          >
            {row.getAllCells().map((cell) => (
              <TableCell
                key={cell.id}
                className={
                  cell.column.id === 'details'
                    ? 'px-2 py-4 text-right'
                    : 'px-4 py-4 whitespace-normal'
                }
              >
                <table.FlexRender cell={cell} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
