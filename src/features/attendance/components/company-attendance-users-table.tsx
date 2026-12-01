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
import { autoClosedSessionBadge } from '../attendance.presentation'
import type {
  CompanyAttendanceAccount,
  CompanyAttendanceSearch,
} from '../company-attendance.types'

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
  const checkInColumnLabel = isHistoricalDay ? 'დღის შემოსვლა' : 'ბოლო შემოსვლა'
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
                {row.original.username ? (
                  <span className="font-mono text-xs text-muted-foreground">
                    @{row.original.username}
                  </span>
                ) : null}
              </div>
            </div>
          ),
        }),
        helper.accessor('jobTitle', {
          header: 'თანამდებობა',
          cell: ({ row }) => (
            <span className="text-sm text-muted-foreground">
              {row.original.jobTitle || 'არ არის მითითებული'}
            </span>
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
              <span className="text-sm text-muted-foreground">
                არ არის მითითებული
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
                  <Badge variant={autoClosed.variant}>{autoClosed.label}</Badge>
                ) : null}
              </div>
            )
          },
        }),
        helper.accessor('latestCheckIn', {
          header: checkInColumnLabel,
          cell: ({ row }) =>
            row.original.latestCheckIn ? (
              <time dateTime={row.original.latestCheckIn}>
                {formatGeorgianDateTime(row.original.latestCheckIn, timezone)}
              </time>
            ) : (
              <span className="text-muted-foreground">
                {row.original.attendanceStatus === 'unavailable'
                  ? 'წვდომა შეზღუდულია'
                  : 'არ დაფიქსირებულა'}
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
      checkInColumnLabel,
      detailSearch,
      search,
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
    <Table className="min-w-[68rem] table-fixed">
      <colgroup>
        <col className="w-[22%]" />
        <col className="w-[17%]" />
        <col className="w-[14%]" />
        <col />
        <col className="w-[18%]" />
        <col className="w-14" />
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
                      ? 'h-12 px-4 text-right'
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
                    ? 'px-4 py-4 text-right'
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
