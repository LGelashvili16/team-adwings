import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, getRouteApi } from '@tanstack/react-router'
import {
  createColumnHelper,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import {
  IconAdjustmentsHorizontal,
  IconAlertCircle,
  IconCalendarMonth,
  IconCalendarWeek,
  IconCircleHalf2,
  IconRotate,
  IconSearch,
} from '@tabler/icons-react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '#/components/ui/accordion'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '#/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group'
import { Label } from '#/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { Switch } from '#/components/ui/switch'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { DataPagination } from '#/components/common/data-pagination'
import { PILL_FILTER_SELECT_CLASS } from '#/components/common/filter-reset-button'
import { useIsMobile } from '#/hooks/use-mobile'
import { formatGeorgianMonth } from '#/lib/date-format'
import { accountInitials } from '#/features/access/access.presentation'
import { formatWorkedTime } from '#/features/attendance/attendance.rules'
import { PayrollPageHeader } from '../components/payroll-page-header'
import { PayrollMonthControl } from '../components/payroll-month-control'
import { AttendancePayrollReviewSheet } from '../components/attendance-payroll-review-sheet'
import { AttendancePayrollRulesPopover } from '../components/attendance-payroll-rules-popover'
import { WeeklyDayBreakdownPopover } from '../components/attendance-payroll-day-breakdown'
import { attendancePayrollReviewQuery } from '../attendance-payroll.queries'
import { attendancePayrollPeriodSchema } from '../attendance-payroll.schemas'
import {
  GEORGIAN_WEEKDAYS_SHORT,
  formatCalendarWeekOption,
  formatCalendarWeekRange,
  formatGeorgianDayMonthShort,
  getMonthCalendarWeeks,
} from '../attendance-payroll.calendar'
import {
  attendancePayrollPeriodCompactLabels,
  attendancePayrollPeriodLabels,
} from '../attendance-payroll.presentation'
import { formatSalary, salaryKindLabels } from '../salary.presentation'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollPeriod,
  AttendancePayrollReviewRow,
} from '../attendance-payroll.types'

const route = getRouteApi('/_authenticated/manage/payroll/review')
const features = tableFeatures({})
const helper = createColumnHelper<typeof features, AttendancePayrollReviewRow>()

export function AttendancePayrollReviewPage() {
  const { actor } = route.useRouteContext()
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const isMobile = useIsMobile()
  const resultsId = useId()
  const [searchDraft, setSearchDraft] = useState(search.q)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [selected, setSelected] = useState<{
    key: number
    month: string
    userId: string
    employeeName: string
    initialPeriod: AttendancePayrollPeriod
    initialWeek?: number
    initialDate?: string
  } | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  useEffect(() => {
    // Sync URL back/forward query state into the local debounced search input.
    setSearchDraft(search.q)
  }, [search.q])

  useEffect(() => {
    // Debounce search text into validated URL search parameters without flooding history.
    if (searchDraft === search.q) return
    const timer = window.setTimeout(() => {
      void navigate({
        search: { ...search, q: searchDraft, page: 1 },
        replace: true,
        resetScroll: false,
      })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchDraft, search, navigate])

  const normalizedSearch = search

  const query = useQuery(
    attendancePayrollReviewQuery(actor.id, normalizedSearch),
  )
  const view = query.data?.ok ? query.data.value : null
  const displayedMonth = view?.month ?? search.month
  const displayedPeriod: AttendancePayrollPeriod =
    view?.period ?? normalizedSearch.period
  const displayedWeekNumber = view?.week ?? search.week ?? null
  const isSliceLoading = query.isFetching && query.isPlaceholderData

  const monthWeeks = useMemo(
    () => (displayedMonth ? getMonthCalendarWeeks(displayedMonth) : []),
    [displayedMonth],
  )
  const activeWeek = useMemo(
    () =>
      displayedWeekNumber !== null
        ? (monthWeeks.find((w) => w.weekNumber === displayedWeekNumber) ?? null)
        : null,
    [monthWeeks, displayedWeekNumber],
  )

  const openEmployee = useCallback(
    (
      row: AttendancePayrollReviewRow,
      trigger?: HTMLButtonElement,
      initialDate?: string,
    ) => {
      if (!view) return
      triggerRef.current = trigger ?? null
      setSelected((prev) => ({
        key: (prev?.key ?? 0) + 1,
        month: view.month,
        userId: row.userId,
        employeeName: row.employeeName,
        initialPeriod: view.period,
        initialWeek: view.week ?? search.week,
        initialDate,
      }))
      setSheetOpen(true)
    },
    [view, search.week],
  )

  const data: AttendancePayrollReviewRow[] = view?.records ?? []
  const hasGpsColumn = useMemo(
    () =>
      data.some(
        (row) =>
          row.breakdown.gpsSeconds > 0 ||
          row.breakdown.gpsAmountMinor > 0 ||
          (row.breakdown.pendingGpsSeconds ?? 0) > 0 ||
          (row.gpsVisits?.length ?? 0) > 0,
      ),
    [data],
  )

  const totalSubtitle =
    displayedPeriod === 'first'
      ? '1/2 · 1-15 რიცხვი'
      : displayedPeriod === 'second'
        ? '2/2 · 16-დან ბოლომდე'
        : 'ხელფასი + ბონუსი'

  const columns = useMemo(() => {
    const sharedLeadingColumns = [
      helper.display({
        id: 'employee',
        header: 'თანამშრომელი',
        cell: ({ row: { original: r } }) => (
          <div
            className={
              activeWeek
                ? 'flex min-w-32 items-center gap-2.5'
                : 'flex min-w-36 items-center gap-3'
            }
          >
            <Avatar
              aria-hidden="true"
              className={activeWeek ? 'size-7' : undefined}
            >
              <AvatarFallback>{accountInitials(r.employeeName)}</AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col items-start gap-1">
              <Button
                variant="link"
                className="h-auto justify-start p-0 whitespace-normal text-left"
                aria-haspopup="dialog"
                onClick={(event) => openEmployee(r, event.currentTarget)}
              >
                {r.employeeName}
              </Button>
              {r.hasMixedSalaryKinds ? (
                <Badge variant="outline">შერეული (ფიქს. + საათ.)</Badge>
              ) : r.salaryKind ? (
                <Badge variant="outline">
                  {r.salaryKind === 'monthly'
                    ? 'ყოველთვიური'
                    : salaryKindLabels[r.salaryKind]}
                </Badge>
              ) : null}
            </div>
          </div>
        ),
      }),
      helper.display({
        id: 'status',
        header: 'სტატუსი',
        cell: ({ row: { original: r } }) =>
          r.needsReviewCount > 0 ? (
            <Badge variant="yellow">
              გადასამოწმებელია ({r.needsReviewCount})
            </Badge>
          ) : r.totalItems > 0 ? (
            <Badge variant="green">მზადაა ({r.totalItems})</Badge>
          ) : (
            <Badge variant="secondary">ჩანაწერები არ არის</Badge>
          ),
      }),
    ]

    if (activeWeek) {
      const dayColumns = activeWeek.days.map((slot) => {
        const weekdayLabel = GEORGIAN_WEEKDAYS_SHORT[slot.weekdayIndex]
        const isWeekend = slot.weekdayIndex >= 5
        return helper.display({
          id: `day-${slot.weekdayIndex}`,
          header: () => (
            <div className="flex flex-col leading-tight">
              <span className={isWeekend ? 'text-muted-foreground' : undefined}>
                {weekdayLabel}
              </span>
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {slot.date ? formatGeorgianDayMonthShort(slot.date) : '-'}
              </span>
            </div>
          ),
          cell: ({ row: { original: r } }) => {
            if (!slot.date) {
              return (
                <span
                  className="text-xs text-muted-foreground/50"
                  aria-label="თვის მიღმა"
                >
                  ·
                </span>
              )
            }
            const day: AttendancePayrollDailySummary | undefined = r.days?.find(
              (entry) => entry.date === slot.date,
            )
            if (!day) {
              return <span className="text-xs text-muted-foreground">-</span>
            }
            const hasWork = day.totalWorkedSeconds > 0
            return (
              <div className="flex min-w-16 flex-col gap-0.5 tabular-nums">
                {hasWork ? (
                  <WeeklyDayBreakdownPopover
                    employeeName={r.employeeName}
                    salaryKind={
                      day.salaryKind !== undefined
                        ? day.salaryKind
                        : r.salaryKind
                    }
                    day={day}
                    onOpenSheetForDate={(date) =>
                      openEmployee(r, undefined, date)
                    }
                  />
                ) : day.hasMissingAttendance ? (
                  <Badge variant="yellow" className="w-fit">
                    გამოუცხ.
                  </Badge>
                ) : day.scheduleKind === 'day_off' ? (
                  <span className="text-xs text-muted-foreground">დასვ.</span>
                ) : (
                  <span className="text-xs text-muted-foreground">-</span>
                )}
                {day.hasGps ? (
                  <div className="flex flex-wrap items-center gap-1">
                    {day.gpsVisits && day.gpsVisits.length > 0 ? (
                      <GpsZoneVisitsPopover
                        visits={day.gpsVisits}
                        compact
                        align="end"
                        className="h-5 px-1.5 text-[11px]"
                      />
                    ) : (
                      <span className="text-[11px] font-medium text-badge-purple-foreground">
                        GPS
                      </span>
                    )}
                  </div>
                ) : null}
              </div>
            )
          },
        })
      })

      return helper.columns([
        ...sharedLeadingColumns,
        ...dayColumns,
        helper.display({
          id: 'weekTotal',
          header: () => (
            <div className="flex flex-col leading-tight">
              <span>კვირის ჯამი</span>
              <span className="text-xs font-normal text-muted-foreground">
                {formatCalendarWeekRange(activeWeek)}
              </span>
            </div>
          ),
          cell: ({ row: { original: r } }) => {
            const b = r.breakdown
            return (
              <div className="flex min-w-24 flex-col gap-0.5 tabular-nums">
                {b.totalEarnedMinor !== null ? (
                  <span
                    className={
                      b.totalEarnedMinor > 0
                        ? 'font-semibold'
                        : 'text-muted-foreground'
                    }
                  >
                    {formatSalary({ amountMinor: b.totalEarnedMinor })}
                  </span>
                ) : r.salaryKind === 'monthly' ? (
                  <span className="text-xs text-muted-foreground">
                    ფიქს. ტარიფი
                  </span>
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
                {b.totalWorkedSeconds > 0 ? (
                  <span className="text-xs font-medium text-muted-foreground">
                    {formatWorkedTime(b.totalWorkedSeconds)}
                  </span>
                ) : null}
                {r.salaryKind !== null && b.scheduledShiftDays > 0 ? (
                  <span className="text-xs text-muted-foreground">
                    სრული ცვლა: {b.fulfilledShiftDays}/{b.scheduledShiftDays}
                  </span>
                ) : null}
              </div>
            )
          },
        }),
      ])
    }

    return helper.columns([
      ...sharedLeadingColumns,
      helper.display({
        id: 'standard',
        header: () => (
          <div className="flex flex-col leading-tight">
            <span>სტანდარტული</span>
            <span className="text-xs font-normal text-muted-foreground">
              10:00-21:00 · 1.0x
            </span>
          </div>
        ),
        cell: ({ row: { original: r } }) => {
          const b = r.breakdown
          return (
            <div className="flex flex-col gap-0.5 tabular-nums">
              {b.standardAmountMinor !== null ? (
                <span
                  className={
                    b.standardAmountMinor > 0
                      ? 'font-medium'
                      : 'text-muted-foreground'
                  }
                >
                  {formatSalary({ amountMinor: b.standardAmountMinor })}
                </span>
              ) : b.fixedBaseNeedsConfirmation ? (
                <span className="text-xs text-muted-foreground">
                  დასადასტურებელია
                </span>
              ) : (
                <span className="text-muted-foreground">-</span>
              )}
              {b.standardSeconds > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {formatWorkedTime(b.standardSeconds)}
                </span>
              ) : null}
              {r.salaryKind !== null && b.scheduledShiftDays > 0 ? (
                <span className="text-xs text-muted-foreground">
                  სრული ცვლა: {b.fulfilledShiftDays}/{b.scheduledShiftDays}
                </span>
              ) : null}
            </div>
          )
        },
      }),
      helper.display({
        id: 'evening',
        header: () => (
          <div className="flex flex-col leading-tight">
            <span>საღამო (+10%)</span>
            <span className="text-xs font-normal text-muted-foreground">
              21:00-00:00
            </span>
          </div>
        ),
        cell: ({ row: { original: r } }) => {
          const b = r.breakdown
          return (
            <div className="flex flex-col gap-0.5 tabular-nums">
              {r.salaryKind !== null ? (
                <span
                  className={
                    b.eveningAmountMinor > 0
                      ? 'font-medium'
                      : 'text-muted-foreground'
                  }
                >
                  {formatSalary({ amountMinor: b.eveningAmountMinor })}
                </span>
              ) : (
                <span className="text-muted-foreground">-</span>
              )}
              {b.eveningSeconds > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {formatWorkedTime(b.eveningSeconds)}
                </span>
              ) : null}
            </div>
          )
        },
      }),
      helper.display({
        id: 'night',
        header: () => (
          <div className="flex flex-col leading-tight">
            <span>ღამე (+30%)</span>
            <span className="text-xs font-normal text-muted-foreground">
              00:00-10:00
            </span>
          </div>
        ),
        cell: ({ row: { original: r } }) => {
          const b = r.breakdown
          return (
            <div className="flex flex-col gap-0.5 tabular-nums">
              {r.salaryKind !== null ? (
                <span
                  className={
                    b.nightAmountMinor > 0
                      ? 'font-medium'
                      : 'text-muted-foreground'
                  }
                >
                  {formatSalary({ amountMinor: b.nightAmountMinor })}
                </span>
              ) : (
                <span className="text-muted-foreground">-</span>
              )}
              {b.nightSeconds > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {formatWorkedTime(b.nightSeconds)}
                </span>
              ) : null}
            </div>
          )
        },
      }),
      helper.display({
        id: 'restDay',
        header: () => (
          <div className="flex flex-col leading-tight">
            <span>დასვენების დღე</span>
            <span className="text-xs font-normal text-muted-foreground">
              +30%
            </span>
          </div>
        ),
        cell: ({ row: { original: r } }) => {
          const b = r.breakdown
          return (
            <div className="flex flex-col gap-0.5 tabular-nums">
              {r.salaryKind !== null ? (
                <span
                  className={
                    b.restDayAmountMinor > 0
                      ? 'font-medium'
                      : 'text-muted-foreground'
                  }
                >
                  {formatSalary({ amountMinor: b.restDayAmountMinor })}
                </span>
              ) : (
                <span className="text-muted-foreground">-</span>
              )}
              {b.restDaySeconds > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {formatWorkedTime(b.restDaySeconds)}
                </span>
              ) : null}
              {r.salaryKind === 'monthly' && !r.autoRestDayBonusEnabled ? (
                <span className="text-xs text-muted-foreground">
                  ბონუსი გამორთ.
                </span>
              ) : null}
              {!r.restDayClockInAllowed ? (
                <span className="text-xs text-muted-foreground">
                  შესვლა გამორთ.
                </span>
              ) : null}
            </div>
          )
        },
      }),
      ...(hasGpsColumn
        ? [
            helper.display({
              id: 'gps',
              header: () => (
                <div className="flex flex-col leading-tight">
                  <span>GPS (+30%)</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    +20 წთ
                  </span>
                </div>
              ),
              cell: ({ row: { original: r } }) => {
                const b = r.breakdown
                const pendingGps = b.pendingGpsSeconds ?? 0
                const rowGpsVisits = r.gpsVisits ?? []
                return (
                  <div className="flex flex-col gap-1 tabular-nums">
                    {r.salaryKind !== null ? (
                      <span
                        className={
                          b.gpsAmountMinor > 0
                            ? 'font-medium'
                            : 'text-muted-foreground'
                        }
                      >
                        {formatSalary({ amountMinor: b.gpsAmountMinor })}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                    {b.gpsSeconds > 0 ? (
                      <span className="text-xs text-muted-foreground">
                        {formatWorkedTime(b.gpsSeconds)}
                      </span>
                    ) : null}
                    {rowGpsVisits.length > 0 ? (
                      <GpsZoneVisitsPopover
                        visits={rowGpsVisits}
                        compact
                        align="end"
                        label={
                          pendingGps > 0
                            ? `გადასამოწმ. ${formatWorkedTime(pendingGps)}`
                            : undefined
                        }
                      />
                    ) : null}
                  </div>
                )
              },
            }),
          ]
        : []),
      helper.display({
        id: 'total',
        header: () => (
          <div className="flex flex-col leading-tight">
            <span>ჯამი</span>
            <span className="text-xs font-normal text-muted-foreground">
              {totalSubtitle}
            </span>
          </div>
        ),
        cell: ({ row: { original: r } }) => {
          const b = r.breakdown
          return (
            <div className="flex flex-col gap-0.5 tabular-nums">
              {b.totalEarnedMinor !== null ? (
                <span
                  className={
                    b.totalEarnedMinor > 0
                      ? 'font-semibold'
                      : 'text-muted-foreground'
                  }
                >
                  {formatSalary({ amountMinor: b.totalEarnedMinor })}
                </span>
              ) : (
                <span className="text-muted-foreground">-</span>
              )}
              {b.totalWorkedSeconds > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {formatWorkedTime(b.totalWorkedSeconds)}
                </span>
              ) : null}
              {b.fixedBaseNeedsConfirmation ? (
                <span className="text-xs text-muted-foreground">
                  საბაზო დასადასტურებელია
                </span>
              ) : null}
            </div>
          )
        },
      }),
    ])
  }, [openEmployee, hasGpsColumn, activeWeek, totalSubtitle])

  const table = useTable({
    features,
    data,
    columns,
    getRowId: (record) => record.userId,
  })

  const hasActiveFilters =
    Boolean(search.q) ||
    search.onlyFlagged ||
    normalizedSearch.period !== 'all' ||
    search.week !== undefined

  const selectPeriod = (value: unknown) => {
    const parsed = attendancePayrollPeriodSchema.safeParse(value)
    if (!parsed.success) return
    void navigate({
      search: {
        ...normalizedSearch,
        period: parsed.data,
        week: undefined,
        page: 1,
      },
      resetScroll: false,
    })
  }

  const selectWeek = (value: string | null) => {
    if (!value || value === 'all') {
      void navigate({
        search: {
          ...normalizedSearch,
          week: undefined,
          page: 1,
        },
        resetScroll: false,
      })
      return
    }
    const parsedWeek = Number(value)
    if (!Number.isInteger(parsedWeek)) return
    void navigate({
      search: {
        ...normalizedSearch,
        period: 'all',
        week: parsedWeek,
        page: 1,
      },
      resetScroll: false,
    })
  }

  const resetFilters = () => {
    setSearchDraft('')
    void navigate({
      search: {
        month: search.month,
        period: 'all',
        week: undefined,
        q: '',
        onlyFlagged: false,
        page: 1,
      },
      resetScroll: false,
    })
  }

  const activeFilterCount =
    (search.q.trim() ? 1 : 0) +
    (search.onlyFlagged ? 1 : 0) +
    (normalizedSearch.period !== 'all' ? 1 : 0) +
    (search.week !== undefined ? 1 : 0)

  const filterControls = (
    <>
      <Field className="min-w-0 md:w-56 md:min-w-44">
        <FieldLabel htmlFor="review-search" className="sr-only">
          თანამშრომლის ძიება
        </FieldLabel>
        <InputGroup className="h-control-md rounded-full px-1">
          <InputGroupAddon>
            <IconSearch
              className="size-icon-sm md:size-icon-md"
              aria-hidden="true"
            />
          </InputGroupAddon>
          <InputGroupInput
            id="review-search"
            type="search"
            className="h-full"
            placeholder="თანამშრომლის ძიება"
            maxLength={100}
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
        </InputGroup>
      </Field>
      {displayedMonth ? (
        <PayrollMonthControl
          month={displayedMonth}
          onChange={(month) =>
            void navigate({
              search: {
                ...normalizedSearch,
                month,
                week: undefined,
                page: 1,
              },
              resetScroll: false,
            })
          }
        />
      ) : (
        <Skeleton
          className="h-control-md w-full rounded-full md:w-36"
          aria-hidden="true"
        />
      )}
      <Tabs
        className="w-full shrink-0 md:w-auto"
        value={activeWeek ? null : displayedPeriod}
        onValueChange={selectPeriod}
      >
        <TabsList
          aria-label="სახელფასო პერიოდი"
          activateOnFocus={false}
          className="w-full gap-0.5 group-data-horizontal/tabs:h-control-md md:w-max"
        >
          {attendancePayrollPeriodSchema.options.map((value) => (
            <TabsTrigger
              key={value}
              id={`${resultsId}-${value}`}
              value={value}
              type="button"
              aria-label={attendancePayrollPeriodLabels[value]}
              aria-controls={resultsId}
              onClick={
                activeWeek || (isSliceLoading && value === displayedPeriod)
                  ? () => selectPeriod(value)
                  : undefined
              }
              className="px-2.5 text-xs tabular-nums"
            >
              {isSliceLoading &&
              !search.week &&
              value === normalizedSearch.period ? (
                <Spinner className="size-3.5" aria-hidden="true" />
              ) : value === 'all' ? (
                <IconCalendarMonth className="size-3.5" aria-hidden="true" />
              ) : (
                <IconCircleHalf2
                  className={
                    value === 'first' ? 'size-3.5 -scale-x-100' : 'size-3.5'
                  }
                  aria-hidden="true"
                />
              )}
              {attendancePayrollPeriodCompactLabels[value]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {displayedMonth ? (
        <Field className="md:w-max md:shrink-0">
          <FieldLabel htmlFor="review-week-filter" className="sr-only">
            კვირის ფილტრი
          </FieldLabel>
          <Select
            value={activeWeek ? String(activeWeek.weekNumber) : 'all'}
            onValueChange={selectWeek}
          >
            <SelectTrigger
              id="review-week-filter"
              aria-label="კვირის ფილტრი"
              className={PILL_FILTER_SELECT_CLASS}
            >
              <IconCalendarWeek
                className="size-icon-sm shrink-0 text-muted-foreground md:size-icon-md"
                aria-hidden="true"
              />
              <SelectValue>
                {activeWeek
                  ? formatCalendarWeekOption(activeWeek)
                  : 'ყველა კვირა'}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">ყველა კვირა</SelectItem>
                {monthWeeks.map((week) => (
                  <SelectItem
                    key={week.weekNumber}
                    value={String(week.weekNumber)}
                  >
                    {formatCalendarWeekOption(week)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      ) : (
        <Skeleton
          className="h-control-md w-full rounded-full md:w-36"
          aria-hidden="true"
        />
      )}
      <div className="inline-flex h-control-md w-full items-center gap-2.5 rounded-full border border-input bg-white px-3.5 transition-colors hover:bg-muted/50 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 dark:bg-input/30 dark:shadow-control-raised dark:hover:bg-input/50 md:w-auto">
        <Switch
          id="only-flagged-filter"
          size="sm"
          checked={search.onlyFlagged}
          onCheckedChange={(checked) =>
            void navigate({
              search: {
                ...normalizedSearch,
                onlyFlagged: checked,
                page: 1,
              },
              resetScroll: false,
            })
          }
        />
        <Label
          htmlFor="only-flagged-filter"
          className="cursor-pointer text-xs font-normal whitespace-nowrap md:text-sm"
        >
          მხოლოდ გადასამოწმებელი
        </Label>
      </div>
      {hasActiveFilters ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-control-md rounded-full px-3 text-muted-foreground"
          onClick={resetFilters}
        >
          <IconRotate data-icon="inline-start" aria-hidden="true" />
          გასუფთავება
        </Button>
      ) : null}
    </>
  )

  return (
    <div className="flex min-w-0 flex-col gap-section-gap">
      <PayrollPageHeader
        actor={actor}
        active="review"
        month={displayedMonth}
        title="დასწრებით გამოთვლები"
      />
      <div className="flex min-w-0 flex-col gap-group-gap">
        <form
          aria-label="დასწრებით გამოთვლების ფილტრები"
          className="flex min-w-0 flex-col gap-control-gap md:-m-1 md:flex-row md:flex-wrap md:items-center md:p-1"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            if (searchDraft === search.q) return
            void navigate({
              search: { ...normalizedSearch, q: searchDraft, page: 1 },
              replace: true,
              resetScroll: false,
            })
          }}
        >
          {isMobile ? (
            <div className="w-full rounded-xl border bg-card px-3 shadow-card">
              <Accordion>
                <AccordionItem value="filters">
                  <AccordionTrigger className="items-center gap-3 py-2.5 text-sm hover:no-underline">
                    <span className="flex shrink-0 items-center gap-control-gap font-medium">
                      <IconAdjustmentsHorizontal
                        className="size-icon-md text-muted-foreground"
                        aria-hidden="true"
                      />
                      ფილტრები
                      {activeFilterCount > 0 ? (
                        <Badge variant="secondary" className="tabular-nums">
                          {activeFilterCount}
                        </Badge>
                      ) : null}
                    </span>
                    {displayedMonth ? (
                      <span className="ml-auto text-right text-xs text-muted-foreground">
                        {formatGeorgianMonth(displayedMonth)}
                      </span>
                    ) : null}
                  </AccordionTrigger>
                  <AccordionContent className="pt-1 pb-3">
                    <FieldGroup className="gap-control-gap">
                      {filterControls}
                    </FieldGroup>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          ) : (
            filterControls
          )}
          <AttendancePayrollRulesPopover />
        </form>
        {query.isPending ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="დასწრებით გამოთვლები იტვირთება"
          >
            <Skeleton className="h-80 rounded-2xl" aria-hidden="true" />
          </div>
        ) : !view ? (
          <Alert variant="destructive">
            <IconAlertCircle aria-hidden="true" />
            <AlertDescription>
              {query.data && !query.data.ok
                ? query.data.message
                : 'გამოთვლები ვერ ჩაიტვირთა. განაახლეთ გვერდი.'}
            </AlertDescription>
          </Alert>
        ) : (
          <div
            id={resultsId}
            aria-busy={isSliceLoading}
            className="flex flex-col gap-group-gap"
          >
            <div
              className={`min-w-0 overflow-hidden rounded-2xl border bg-card shadow-card transition-opacity ${isSliceLoading ? 'opacity-70' : ''}`}
            >
              {view.records.length > 0 ? (
                <Table>
                  <TableHeader className="bg-muted/40">
                    {table.getHeaderGroups().map((headerGroup) => (
                      <TableRow key={headerGroup.id}>
                        {headerGroup.headers.map((header) => (
                          <TableHead
                            scope="col"
                            key={header.id}
                            className={
                              activeWeek
                                ? 'h-auto px-2 py-2.5 text-xs md:text-sm'
                                : 'h-auto px-2 py-2.5 text-xs first:pl-3.5 last:pr-3.5 2xl:px-3.5 md:text-sm'
                            }
                          >
                            <table.FlexRender header={header} />
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {table.getRowModel().rows.map((row) => (
                      <TableRow
                        key={row.id}
                        className="cursor-pointer transition-colors focus-within:bg-muted/50"
                        onClick={(event) => {
                          if (
                            (event.target as HTMLElement).closest(
                              'button,a,input',
                            )
                          )
                            return
                          openEmployee(row.original)
                        }}
                      >
                        {row.getAllCells().map((cell) => (
                          <TableCell
                            key={cell.id}
                            className={
                              activeWeek
                                ? 'px-2 py-2.5 text-xs md:text-sm'
                                : 'px-2 py-2.5 text-xs first:pl-3.5 last:pr-3.5 2xl:px-3.5 md:py-3.5 md:text-sm'
                            }
                          >
                            <table.FlexRender cell={cell} />
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="p-3.5 md:p-5">
                  <Empty className="rounded-xl border border-dashed bg-muted/20 py-10">
                    <EmptyHeader>
                      <EmptyTitle>
                        {search.onlyFlagged
                          ? activeWeek
                            ? 'არჩეულ კვირაში გადასამოწმებელი ჩანაწერები არ არის'
                            : displayedPeriod !== 'all'
                              ? 'არჩეულ პერიოდში გადასამოწმებელი ჩანაწერები არ არის'
                              : 'გადასამოწმებელი ჩანაწერები არ არის'
                          : search.q
                            ? 'შესაბამისი თანამშრომელი არ მოიძებნა'
                            : 'ამ თვეში გამოთვლები ჯერ არ არის'}
                      </EmptyTitle>
                      {hasActiveFilters ? (
                        <EmptyContent>შეცვალეთ ფილტრის პირობები.</EmptyContent>
                      ) : null}
                    </EmptyHeader>
                  </Empty>
                </div>
              )}
              <div className="border-t px-3.5 py-3 md:px-5">
                <DataPagination
                  page={search.page}
                  total={view.total}
                  pageSize={view.pageSize}
                  renderLink={(page) => (
                    <Link
                      to="/manage/payroll/review"
                      search={{ ...normalizedSearch, page }}
                      resetScroll={false}
                    />
                  )}
                />
              </div>
            </div>
          </div>
        )}
      </div>
      {selected ? (
        <AttendancePayrollReviewSheet
          key={selected.key}
          actorId={actor.id}
          month={selected.month}
          userId={selected.userId}
          employeeName={selected.employeeName}
          initialPeriod={selected.initialPeriod}
          initialWeek={selected.initialWeek}
          initialDate={selected.initialDate}
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          finalFocus={triggerRef}
        />
      ) : null}
    </div>
  )
}
