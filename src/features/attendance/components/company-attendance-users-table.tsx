import { format } from 'date-fns'
import { ka } from 'date-fns/locale'
import { formatGeorgianDateTime } from '#/lib/date-format'
import { useMemo } from 'react'
import { useListLinkState } from '#/hooks/use-list-return'
import { useRowTapGuard } from '#/hooks/use-row-tap-guard'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import {
  IconArrowDown,
  IconArrowsSort,
  IconArrowUp,
  IconChevronRight,
  IconClock,
  IconLock,
  IconLogin2,
  IconLogout2,
  IconLuggage,
  IconMapPin,
  IconMoonStars,
  IconStack2,
} from '@tabler/icons-react'
import { cn } from 'cn'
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
  clockBlockedLabel,
  formatAttendanceDate,
  gpsZonePresenceLabel,
  premiumBandLabels,
  needsCheckSessionLabel,
} from '../attendance.presentation'
import { premiumLabel } from '#/features/payroll/rates/payroll-rates.rules'
import {
  businessTripDayLabel,
  formatTripDates,
} from '#/features/business-trips/business-trips.presentation'
import {
  formatAttendanceLocalInput,
  formatWorkedTime,
} from '../attendance.rules'
import type {
  CompanyAttendanceAccount,
  CompanyAttendanceSearch,
} from '../company-attendance.types'

function directoryPunchParts(
  instant: string,
  selectedDate: string | undefined,
  timezone: string,
) {
  const local = formatAttendanceLocalInput(instant, timezone)
  const localDate = local.slice(0, 10)
  const time = local.slice(11, 16)
  const dateLabel =
    selectedDate && localDate === selectedDate
      ? null
      : formatAttendanceDate(localDate, true)
  return { time, dateLabel }
}

function emptyAttendanceLabel(account: CompanyAttendanceAccount) {
  if (account.attendanceStatus === 'unavailable') return 'წვდომა შეზღუდულია'
  // A trip day has no clock-in by design (business trips, decision 16).
  return account.businessTrip ? businessTripDayLabel : 'არ დაფიქსირებულა'
}

function EmptyCell({ label }: { label: string }) {
  return (
    <span
      className="block leading-none text-muted-foreground/40 select-none"
      aria-label={label}
    >
      -
    </span>
  )
}

function PunchTimeCell({
  instant,
  selectedDate,
  timezone,
  kind,
}: {
  instant: string
  selectedDate?: string
  timezone: string
  kind: 'in' | 'out'
}) {
  const { time, dateLabel } = directoryPunchParts(
    instant,
    selectedDate,
    timezone,
  )
  const Icon = kind === 'in' ? IconLogin2 : IconLogout2
  return (
    <div className="flex flex-col items-start">
      <time
        dateTime={instant}
        title={formatGeorgianDateTime(instant, timezone)}
        className="flex flex-col leading-none tabular-nums"
      >
        <span className="flex items-center gap-2">
          <Icon
            aria-hidden="true"
            className={cn(
              'size-3.5 shrink-0',
              kind === 'in'
                ? 'text-emerald-600/80 dark:text-emerald-400/80'
                : 'text-muted-foreground/75',
            )}
          />
          <span className="font-mono text-[13px] leading-none font-medium text-foreground">
            {time}
          </span>
        </span>
        {dateLabel ? (
          <span className="mt-1 pl-5.5 text-[11px] leading-none text-muted-foreground">
            {dateLabel}
          </span>
        ) : null}
      </time>
    </div>
  )
}

/** Live GPS zone presence: shown beside the clock status because field crews may not clock in. */
function GpsZonePresence({
  zone,
  timezone,
}: {
  zone: NonNullable<CompanyAttendanceAccount['gpsZone']>
  timezone: string
}) {
  const enteredTime = formatAttendanceLocalInput(
    zone.enteredAt,
    timezone,
  ).slice(11, 16)
  return (
    <p className="flex max-w-full min-w-0 items-center gap-1 text-[11px] leading-4 text-muted-foreground">
      <IconMapPin aria-hidden="true" className="size-3 shrink-0" />
      <span className="truncate" title={zone.jobTitle}>
        {zone.jobTitle}
      </span>
      <span aria-hidden="true">·</span>
      <time
        dateTime={zone.enteredAt}
        title={formatGeorgianDateTime(zone.enteredAt, timezone)}
        className="shrink-0 font-mono tabular-nums"
      >
        {enteredTime}-დან
      </time>
    </p>
  )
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
  const tapGuard = useRowTapGuard()
  const listState = useListLinkState()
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
              className="-ml-2.5 h-8 text-xs font-medium text-muted-foreground hover:text-foreground hover:no-underline"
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
                  state={listState}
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
              return (
                <div className="flex items-center">
                  <Badge variant="blue">საათობრივი</Badge>
                </div>
              )
            if (kind === 'monthly')
              return (
                <div className="flex items-center">
                  <Badge variant="outline">ყოველთვიური</Badge>
                </div>
              )
            return <EmptyCell label="არ არის მითითებული" />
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
                className="-ml-2.5 h-8 text-xs font-medium text-muted-foreground hover:text-foreground hover:no-underline"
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
            const gpsZone = row.original.gpsZone
            const trip = row.original.businessTrip
            return (
              <div className="flex min-w-0 flex-col items-start gap-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {trip ? (
                    // A trip day is paid as 8 hours without a clock-in, so it replaces the
                    // "not recorded" badge rather than sitting beside it (decision 16).
                    <Badge
                      variant="blue"
                      title={`${trip.title} · ${formatTripDates(trip.startDate, trip.endDate)}`}
                    >
                      <IconLuggage
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                      {businessTripDayLabel}
                    </Badge>
                  ) : null}
                  {trip && status === 'not-recorded' ? null : (
                    <Badge
                      variant={status === 'working' ? 'green' : 'secondary'}
                    >
                      {status === 'working'
                        ? 'სამუშაოზეა'
                        : status === 'recorded'
                          ? 'სამუშაო დაასრულა'
                          : status === 'unavailable'
                            ? 'წვდომა შეზღუდულია'
                            : status === 'former'
                              ? 'ყოფილი თანამშრომელი'
                              : 'არ დაუწყია მუშაობა'}
                    </Badge>
                  )}
                  {row.original.remoteWorkday ? (
                    <Badge variant="blue">{workLocationLabel(true)}</Badge>
                  ) : null}
                  {gpsZone ? (
                    <Badge variant="sky">
                      <IconMapPin data-icon="inline-start" aria-hidden="true" />
                      {gpsZonePresenceLabel}
                    </Badge>
                  ) : null}
                  {row.original.premium ? (
                    <Badge variant="purple">
                      <IconMoonStars
                        data-icon="inline-start"
                        aria-hidden="true"
                      />
                      {premiumBandLabels[row.original.premium.band]}{' '}
                      {premiumLabel(row.original.premium.percent)}
                    </Badge>
                  ) : null}
                  {autoClosed ? (
                    <Badge
                      variant={autoClosed.variant}
                      className="h-auto max-w-full whitespace-normal py-0.5 text-left leading-snug"
                    >
                      {autoClosed.label}
                    </Badge>
                  ) : null}
                  {row.original.needsCheck ? (
                    <Badge
                      variant="yellow"
                      className="h-auto max-w-full whitespace-normal py-0.5 text-left leading-snug"
                    >
                      {needsCheckSessionLabel}
                    </Badge>
                  ) : null}
                  {row.original.clockBlocked ? (
                    // The badge opens the employee page, where HR checks the hours and unblocks.
                    <Badge
                      variant="red"
                      render={
                        <Link
                          to="/manage/attendance/$userId"
                          params={{ userId: row.original.userId }}
                          state={listState}
                          aria-label={`${clockBlockedLabel}: ${row.original.name}, საათების გადამოწმება და განბლოკვა`}
                        />
                      }
                    >
                      <IconLock aria-hidden="true" />
                      {clockBlockedLabel}
                    </Badge>
                  ) : null}
                </div>
                {gpsZone ? (
                  <GpsZonePresence zone={gpsZone} timezone={timezone} />
                ) : null}
              </div>
            )
          },
        }),
        helper.accessor('dayCheckIn', {
          header: 'შემოსვლა',
          cell: ({ row }) =>
            row.original.dayCheckIn ? (
              <PunchTimeCell
                instant={row.original.dayCheckIn}
                selectedDate={selectedDate}
                timezone={timezone}
                kind="in"
              />
            ) : (
              <EmptyCell label={emptyAttendanceLabel(row.original)} />
            ),
        }),
        helper.accessor('dayCheckOut', {
          header: 'გასვლა',
          cell: ({ row }) =>
            row.original.attendanceStatus === 'working' ? (
              <div className="flex items-center">
                <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 text-xs leading-none font-medium whitespace-nowrap text-emerald-700 ring-1 ring-emerald-500/20 ring-inset dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/25">
                  <span
                    className="size-1.5 rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                  მიმდინარე
                </span>
              </div>
            ) : row.original.dayCheckOut ? (
              <PunchTimeCell
                instant={row.original.dayCheckOut}
                selectedDate={selectedDate}
                timezone={timezone}
                kind="out"
              />
            ) : (
              <EmptyCell label={emptyAttendanceLabel(row.original)} />
            ),
        }),
        helper.accessor('dayWorkedSeconds', {
          header: 'აღრიცხული დრო',
          cell: ({ row }) => {
            if (
              row.original.daySessionCount > 0 &&
              row.original.dayWorkedSeconds !== null
            ) {
              const isWorking = row.original.attendanceStatus === 'working'
              return (
                <div className="flex flex-col items-start gap-1">
                  <span
                    className={cn(
                      'inline-flex h-6 items-center gap-1.5 rounded-md border px-2 font-mono text-[13px] leading-none font-medium whitespace-nowrap tabular-nums',
                      isWorking
                        ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'border-border/70 bg-muted/50 text-foreground dark:bg-muted/40',
                    )}
                  >
                    <IconClock
                      aria-hidden="true"
                      className={cn(
                        'size-3.5 shrink-0',
                        isWorking ? 'opacity-80' : 'text-muted-foreground',
                      )}
                    />
                    {formatWorkedTime(row.original.dayWorkedSeconds)}
                  </span>
                  {row.original.daySessionCount > 1 ? (
                    <span className="inline-flex items-center gap-1 pl-0.5 text-[11px] leading-none text-muted-foreground tabular-nums">
                      <IconStack2
                        aria-hidden="true"
                        className="size-3 shrink-0"
                      />
                      {row.original.daySessionCount} სესია
                    </span>
                  ) : null}
                </div>
              )
            }
            return <EmptyCell label={emptyAttendanceLabel(row.original)} />
          },
        }),
        helper.display({
          id: 'details',
          header: () => <span className="sr-only">დეტალები</span>,
          cell: ({ row }) => (
            <div className="flex items-center justify-end">
              <Button
                variant="ghost"
                size="icon-sm"
                nativeButton={false}
                role="link"
                render={
                  <Link
                    to="/manage/attendance/$userId"
                    params={{ userId: row.original.userId }}
                    state={listState}
                    search={detailSearch}
                    aria-label={`სესიების ნახვა: ${row.original.name}`}
                  />
                }
              >
                <IconChevronRight
                  aria-hidden="true"
                  className="text-muted-foreground/60 transition-all group-hover/row:translate-x-0.5 group-hover/row:text-foreground motion-reduce:transform-none"
                />
              </Button>
            </div>
          ),
        }),
      ]),
    [
      attendanceColumnLabel,
      canSortAttendance,
      detailSearch,
      listState,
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
    // Content-sized columns use fixed rem widths: percentages shrank them below
    // their badge and timer widths in the horizontally scrolling mobile layout,
    // wrapping the timer and letting the salary badge touch the status badge.
    <Table className="min-w-[62rem] table-fixed">
      <colgroup>
        <col className="w-[22%]" />
        <col className="w-36" />
        <col />
        <col className="w-32" />
        <col className="w-36" />
        <col className="w-40" />
        <col className="w-10" />
      </colgroup>
      <TableHeader className="bg-muted/40">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id} className="hover:bg-transparent">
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
                      ? 'h-10 px-2 text-right text-xs font-medium text-muted-foreground md:h-11'
                      : 'h-10 px-3 text-xs font-medium text-muted-foreground md:h-11 md:px-4'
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
            className="group/row cursor-pointer transition-colors hover:bg-muted/40 focus-within:bg-muted/50"
            {...tapGuard.rowPointerProps}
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
                  )) ||
                tapGuard.isScrollGesture()
              )
                return
              void navigate({
                to: '/manage/attendance/$userId',
                params: { userId: row.original.userId },
                ...(detailSearch ? { search: detailSearch } : {}),
                state: listState,
              })
            }}
          >
            {row.getAllCells().map((cell) => (
              <TableCell
                key={cell.id}
                className={
                  cell.column.id === 'details'
                    ? 'px-2 py-2.5 text-right md:py-3.5'
                    : 'px-3 py-2.5 text-xs whitespace-normal md:px-4 md:py-3.5 md:text-sm'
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
