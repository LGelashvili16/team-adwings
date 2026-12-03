import { useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { useForm } from '@tanstack/react-form'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCalendarMonth,
  IconCalendarWeek,
  IconCheck,
  IconChevronDown,
  IconCircleHalf2,
  IconClock,
  IconDeviceFloppy,
  IconFilter,
  IconHistory,
  IconRotate,
  IconX,
} from '@tabler/icons-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyTitle,
} from '#/components/ui/empty'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import {
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet'
import { Skeleton } from '#/components/ui/skeleton'
import { Spinner } from '#/components/ui/spinner'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { Textarea } from '#/components/ui/textarea'
import { DraftSheet } from '#/components/common/draft-sheet'
import { accountInitials } from '#/features/access/access.presentation'
import {
  formatAttendanceTime,
  formatWorkedTime,
} from '#/features/attendance/attendance.rules'
import { GpsZoneVisitsPopover } from '#/features/gps/components/gps-zone-visits-popover'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import { formatGeorgianDateTime, formatGeorgianMonth } from '#/lib/date-format'
import { formatSalary, salaryKindLabels } from '../salary.presentation'
import { salaryAmountInput, salaryToMinor } from '../salary.schemas'
import {
  attendancePayrollDecisionFormSchema,
  attendancePayrollPeriodSchema,
} from '../attendance-payroll.schemas'
import {
  GEORGIAN_WEEKDAYS_SHORT,
  formatCalendarWeekHeading,
  formatCalendarWeekOption,
  formatCalendarWeekRange,
  formatGeorgianWeekdayDate,
  getMonthCalendarWeeks,
  getWeekForDate,
  sliceAttendancePayrollSummary,
} from '../attendance-payroll.calendar'
import {
  attendancePayrollActionLabels,
  attendancePayrollFlagLabels,
  attendancePayrollKindLabels,
  attendancePayrollPeriodCompactLabels,
  attendancePayrollPeriodLabels,
  attendancePayrollStatusPresentation,
  gpsConflictActionDescriptions,
  gpsConflictActionLabels,
  hourlyBandDetails,
} from '../attendance-payroll.presentation'
import {
  DayBreakdownRows,
  buildDailyBreakdownRows,
} from './attendance-payroll-day-breakdown'
import type { BreakdownRowData } from './attendance-payroll-day-breakdown'
import { decideAttendancePayrollItem } from '../attendance-payroll.functions'
import {
  attendancePayrollKey,
  employeeAttendancePayrollQuery,
} from '../attendance-payroll.queries'
import { monthlyKey } from '../monthly.queries'
import type {
  AttendancePayrollDailySummary,
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
  AttendancePayrollPeriod,
  AttendancePayrollReviewStatus,
} from '../attendance-payroll.types'
import type { CalendarWeek } from '../attendance-payroll.calendar'
import type { PayrollAttendanceDecisionAction } from '#/db/schema/payroll/payroll-attendance.schema'

type SheetStatusFilter = 'all' | 'needs_review' | 'ready' | 'decided'
type SheetCategoryFilter =
  'all' | 'evening_night' | 'rest_day' | 'gps' | 'missing'

const categoryLabels: Record<SheetCategoryFilter, string> = {
  all: 'ყველა ტიპი',
  evening_night: 'საღამო / ღამე',
  rest_day: 'დასვენების დღე',
  gps: 'GPS ვიზიტები',
  missing: 'გამოუცხადებელი / ხარვეზი',
}

function isDecidedStatus(status: AttendancePayrollItem['reviewStatus']) {
  return (
    status === 'approved' ||
    status === 'overridden' ||
    status === 'resolved' ||
    status === 'voided'
  )
}

function matchesCategory(
  item: AttendancePayrollItem,
  category: SheetCategoryFilter,
): boolean {
  if (category === 'all') return true
  if (category === 'evening_night') {
    return Boolean(
      item.formula.segments?.some(
        (seg) => seg.band === 'evening' || seg.band === 'night',
      ),
    )
  }
  if (category === 'rest_day') {
    return (
      item.itemKind === 'fixed_rest_day_bonus' ||
      Boolean(item.formula.segments?.some((seg) => seg.band === 'rest_day'))
    )
  }
  if (category === 'gps') {
    return (
      item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_conflict'
    )
  }
  return (
    item.itemKind === 'missing_scheduled_day' ||
    item.flags.includes('missing_scheduled_attendance') ||
    item.flags.includes('incomplete_attendance')
  )
}

function matchesDailyCategory(
  day: AttendancePayrollDailySummary,
  category: SheetCategoryFilter,
): boolean {
  if (category === 'all') return true
  if (category === 'evening_night') {
    return day.eveningSeconds > 0 || day.nightSeconds > 0
  }
  if (category === 'rest_day') {
    return day.scheduleKind === 'day_off' || day.restDaySeconds > 0
  }
  if (category === 'gps') {
    return day.hasGps || day.gpsSeconds > 0 || (day.pendingGpsSeconds ?? 0) > 0
  }
  return day.hasMissingAttendance
}

function formatCompactHoursMinutes(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const hours = String(Math.floor(safe / 3600)).padStart(2, '0')
  const minutes = String(Math.floor((safe % 3600) / 60)).padStart(2, '0')
  return `${hours}:${minutes}`
}

function reviewCardBorderClass(status: AttendancePayrollReviewStatus): string {
  switch (status) {
    case 'needs_review':
      return 'border-badge-yellow-foreground/55 dark:border-badge-yellow-foreground/45'
    case 'overridden':
      return 'border-badge-orange-foreground/55 dark:border-badge-orange-foreground/45'
    case 'ready':
    case 'approved':
    case 'resolved':
      return 'border-badge-green-foreground/35 dark:border-badge-green-foreground/35'
    case 'voided':
      return 'border-border bg-muted/20 opacity-80'
  }
}

type WeekGroupEntry =
  | { kind: 'item'; date: string; item: AttendancePayrollItem }
  | { kind: 'worked_day'; date: string; day: AttendancePayrollDailySummary }

function meaningfulItemSubtitle(item: AttendancePayrollItem): string | null {
  if (item.decision?.note) return item.decision.note
  if (
    (item.itemKind === 'gps_job_earning' || item.itemKind === 'gps_conflict') &&
    item.formula.jobTitle
  ) {
    return item.itemKind === 'gps_conflict'
      ? `ობიექტი: ${item.formula.jobTitle} · კონფლიქტი ხელით დასწრებასთან`
      : `ობიექტი: ${item.formula.jobTitle}`
  }
  if (item.itemKind === 'missing_scheduled_day') {
    return item.flags.includes('incomplete_attendance')
      ? 'სამუშაო დღის დასწრება ღიაა ან ავტომატურად დაიხურა'
      : 'დაგეგმილ სამუშაო დღეს დასწრება არ დაფიქსირდა'
  }
  return null
}

export function AttendancePayrollReviewSheet({
  actorId,
  month,
  userId,
  employeeName,
  initialPeriod = 'all',
  initialWeek,
  initialDate,
  open,
  onClose,
  finalFocus,
}: {
  actorId: string
  month: string
  userId: string
  employeeName: string
  initialPeriod?: AttendancePayrollPeriod
  initialWeek?: number
  initialDate?: string
  open: boolean
  onClose: () => void
  finalFocus?: RefObject<HTMLButtonElement | null>
}) {
  const popupRef = useRef<HTMLDivElement>(null)
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [sheetPeriod, setSheetPeriod] = useState<AttendancePayrollPeriod>(
    initialWeek ? 'all' : initialPeriod,
  )
  const [sheetWeek, setSheetWeek] = useState<number | null>(initialWeek ?? null)
  const [selectedDate, setSelectedDate] = useState<string | null>(
    initialDate ?? null,
  )
  const [statusFilter, setStatusFilter] = useState<SheetStatusFilter>('all')
  const [categoryFilter, setCategoryFilter] =
    useState<SheetCategoryFilter>('all')

  const query = useQuery({
    ...employeeAttendancePayrollQuery(actorId, month, userId),
    enabled: open,
  })
  const view = query.data?.ok ? query.data.value : null

  const monthWeeks = useMemo(() => getMonthCalendarWeeks(month), [month])
  const activeWeek = useMemo(
    () =>
      sheetWeek !== null
        ? (monthWeeks.find((w) => w.weekNumber === sheetWeek) ?? null)
        : null,
    [monthWeeks, sheetWeek],
  )

  const sliced = useMemo(() => {
    if (!view) return null
    return sliceAttendancePayrollSummary(
      {
        month: view.month,
        salaryKind: view.salary?.kind ?? null,
        hasMixedSalaryKinds: view.hasMixedSalaryKinds,
        fixedProrationComplete: view.fixedProrationComplete,
        proratedFixedMinor: view.proratedFixedMinor,
        firstHalfProratedFixedMinor: view.firstHalfProratedFixedMinor,
        breakdown: view.breakdown,
        dailySummaries: view.dailySummaries,
        gpsVisits: view.gpsVisits,
        items: view.items,
      },
      sheetPeriod,
      activeWeek?.weekNumber ?? null,
    )
  }, [view, sheetPeriod, activeWeek])

  const dailyByDate = useMemo(() => {
    const map = new Map<string, AttendancePayrollDailySummary>()
    for (const day of view?.dailySummaries ?? []) {
      map.set(day.date, day)
    }
    return map
  }, [view])

  const selectedDaySummary = useMemo(
    () =>
      selectedDate
        ? (sliced?.days.find((day) => day.date === selectedDate) ?? null)
        : null,
    [sliced, selectedDate],
  )

  const workedOnlyDaysInSlice = useMemo(() => {
    if (!sliced) return []
    const itemDates = new Set(sliced.items.map((item) => item.date))
    return sliced.days.filter(
      (day) => day.totalWorkedSeconds > 0 && !itemDates.has(day.date),
    )
  }, [sliced])

  const hasAnyWorkedDay = useMemo(
    () =>
      (view?.dailySummaries ?? []).some((day) => day.totalWorkedSeconds > 0),
    [view],
  )

  const statusCounts = useMemo(() => {
    const periodItems = (sliced?.items ?? []).filter(
      (item) => !selectedDate || item.date === selectedDate,
    )
    const periodWorkedOnly = workedOnlyDaysInSlice.filter(
      (day) => !selectedDate || day.date === selectedDate,
    )
    let needsReview = 0
    let ready = 0
    let decided = 0
    for (const item of periodItems) {
      if (item.reviewStatus === 'needs_review') needsReview += 1
      else if (item.reviewStatus === 'ready') ready += 1
      else if (isDecidedStatus(item.reviewStatus)) decided += 1
    }
    return {
      all: periodItems.length + periodWorkedOnly.length,
      needs_review: needsReview,
      ready,
      decided,
    }
  }, [sliced, workedOnlyDaysInSlice, selectedDate])

  const filteredItems = useMemo(() => {
    const periodItems = sliced?.items ?? []
    return periodItems.filter((item) => {
      if (selectedDate && item.date !== selectedDate) return false
      if (
        statusFilter === 'needs_review' &&
        item.reviewStatus !== 'needs_review'
      )
        return false
      if (statusFilter === 'ready' && item.reviewStatus !== 'ready')
        return false
      if (statusFilter === 'decided' && !isDecidedStatus(item.reviewStatus))
        return false
      if (!matchesCategory(item, categoryFilter)) return false
      return true
    })
  }, [sliced, selectedDate, statusFilter, categoryFilter])

  const filteredWorkedOnlyDays = useMemo(() => {
    if (statusFilter !== 'all') return []
    return workedOnlyDaysInSlice.filter((day) => {
      if (selectedDate && day.date !== selectedDate) return false
      return matchesDailyCategory(day, categoryFilter)
    })
  }, [workedOnlyDaysInSlice, statusFilter, selectedDate, categoryFilter])

  const groupedByWeek = useMemo(() => {
    const buckets = new Map<
      number,
      {
        week: CalendarWeek
        entries: WeekGroupEntry[]
        totalSeconds: number
        totalAmountMinor: number
        needsReviewCount: number
      }
    >()

    const ensureGroup = (date: string) => {
      const week = getWeekForDate(monthWeeks, date)
      if (!week) return null
      let group = buckets.get(week.weekNumber)
      if (!group) {
        group = {
          week,
          entries: [],
          totalSeconds: 0,
          totalAmountMinor: 0,
          needsReviewCount: 0,
        }
        buckets.set(week.weekNumber, group)
      }
      return group
    }

    for (const item of filteredItems) {
      const group = ensureGroup(item.date)
      if (!group) continue
      group.entries.push({ kind: 'item', date: item.date, item })
      if (item.reviewStatus === 'needs_review') group.needsReviewCount += 1
      if (item.reviewStatus !== 'voided') {
        group.totalSeconds += item.effectiveSeconds ?? 0
        group.totalAmountMinor += item.effectiveAmountMinor ?? 0
      }
    }

    for (const day of filteredWorkedOnlyDays) {
      const group = ensureGroup(day.date)
      if (!group) continue
      group.entries.push({ kind: 'worked_day', date: day.date, day })
      group.totalSeconds += day.totalWorkedSeconds
      group.totalAmountMinor += day.earnedMinor
    }

    return [...buckets.values()]
      .sort((a, b) => a.week.weekNumber - b.week.weekNumber)
      .map((group) => ({
        ...group,
        entries: [...group.entries].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      }))
  }, [filteredItems, filteredWorkedOnlyDays, monthWeeks])

  const hasSheetFilters =
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    sheetPeriod !== 'all' ||
    activeWeek !== null ||
    selectedDate !== null

  const scopeLabel = selectedDaySummary
    ? formatGeorgianWeekdayDate(selectedDaySummary.date)
    : activeWeek
      ? `კვირა ${activeWeek.weekNumber} · ${formatCalendarWeekRange(activeWeek)}`
      : attendancePayrollPeriodLabels[sheetPeriod]

  const activeSalaryKind =
    selectedDaySummary?.salaryKind !== undefined
      ? selectedDaySummary.salaryKind
      : (sliced?.salaryKind ?? view?.salary?.kind ?? null)
  const activeHasMixedSalaryKinds = selectedDaySummary
    ? false
    : (sliced?.hasMixedSalaryKinds ?? view?.hasMixedSalaryKinds ?? false)

  const displayedBreakdown = useMemo(() => {
    if (!sliced) return null
    if (!selectedDaySummary) return sliced.breakdown
    const daySalaryKind =
      selectedDaySummary.salaryKind !== undefined
        ? selectedDaySummary.salaryKind
        : (view?.salary?.kind ?? null)
    const isHourly = daySalaryKind === 'hourly'
    return {
      standardSeconds: selectedDaySummary.standardSeconds,
      standardAmountMinor:
        daySalaryKind !== null
          ? isHourly || selectedDaySummary.standardAmountMinor > 0
            ? selectedDaySummary.standardAmountMinor
            : null
          : null,
      fulfilledShiftDays: selectedDaySummary.fulfilledShift ? 1 : 0,
      scheduledShiftDays:
        selectedDaySummary.employed &&
        selectedDaySummary.scheduleKind === 'scheduled' &&
        selectedDaySummary.scheduledSeconds > 0
          ? 1
          : 0,
      scheduledShiftSeconds: selectedDaySummary.scheduledSeconds,
      eveningSeconds: selectedDaySummary.eveningSeconds,
      eveningAmountMinor: selectedDaySummary.eveningAmountMinor,
      nightSeconds: selectedDaySummary.nightSeconds,
      nightAmountMinor: selectedDaySummary.nightAmountMinor,
      restDaySeconds: selectedDaySummary.restDaySeconds,
      restDayAmountMinor: selectedDaySummary.restDayAmountMinor,
      gpsSeconds: selectedDaySummary.gpsSeconds,
      gpsAmountMinor: selectedDaySummary.gpsAmountMinor,
      pendingGpsSeconds: selectedDaySummary.pendingGpsSeconds ?? 0,
      totalWorkedSeconds: selectedDaySummary.totalWorkedSeconds,
      totalEarnedMinor:
        selectedDaySummary.earnedMinor > 0
          ? selectedDaySummary.earnedMinor
          : isHourly
            ? 0
            : null,
      fixedBaseNeedsConfirmation: false,
    }
  }, [sliced, selectedDaySummary, view])

  const displayedGpsVisits = useMemo(() => {
    if (!sliced) return []
    return selectedDaySummary
      ? sliced.gpsVisits.filter(
          (visit) => visit.workDate === selectedDaySummary.date,
        )
      : sliced.gpsVisits
  }, [sliced, selectedDaySummary])

  const hasGpsBreakdown =
    (displayedBreakdown?.gpsSeconds ?? 0) > 0 ||
    (displayedBreakdown?.gpsAmountMinor ?? 0) > 0 ||
    (displayedBreakdown?.pendingGpsSeconds ?? 0) > 0 ||
    displayedGpsVisits.length > 0

  return (
    <DraftSheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose()
      }}
    >
      <SheetContent
        ref={popupRef}
        initialFocus={popupRef}
        finalFocus={finalFocus}
        showCloseButton={false}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl"
      >
        <SheetHeader className="shrink-0 border-b border-border/60 p-4 pr-14 sm:px-6 sm:py-4 sm:pr-14">
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar
                aria-hidden="true"
                className="size-9 shrink-0 ring-1 ring-border md:size-10"
              >
                <AvatarFallback className="bg-primary/10 font-semibold text-primary">
                  {accountInitials(employeeName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <SheetTitle className="text-section-title wrap-anywhere">
                  {employeeName}
                </SheetTitle>
                <SheetDescription className="text-caption flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>{formatGeorgianMonth(month)}</span>
                  {view ? (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {activeHasMixedSalaryKinds
                          ? 'შერეული (ფიქს. + საათ.)'
                          : activeSalaryKind
                            ? view.salary &&
                              view.salary.kind === activeSalaryKind &&
                              !view.hasMixedSalaryKinds
                              ? `${activeSalaryKind === 'monthly' ? 'ყოველთვიური' : salaryKindLabels[activeSalaryKind]} · ${formatSalary(view.salary)}`
                              : activeSalaryKind === 'monthly'
                                ? 'ყოველთვიური'
                                : salaryKindLabels[activeSalaryKind]
                            : 'ტარიფი განსაზღვრული არ არის'}
                      </span>
                    </>
                  ) : null}
                </SheetDescription>
              </div>
            </div>
            {sliced ? (
              <div className="hidden shrink-0 sm:block">
                {sliced.needsReviewCount > 0 ? (
                  <Badge variant="yellow">
                    გადასამოწმებელია ({sliced.needsReviewCount})
                  </Badge>
                ) : sliced.totalItems > 0 ? (
                  <Badge variant="green">მზადაა ({sliced.totalItems})</Badge>
                ) : null}
              </div>
            ) : null}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            className="absolute top-3.5 right-3.5 md:top-4 md:right-4"
            aria-label="დახურვა"
            disabled={pending}
            onClick={onClose}
          >
            <IconX aria-hidden="true" />
          </Button>
        </SheetHeader>

        <div className="app-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {query.isPending ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="დასწრებით გამოთვლები იტვირთება"
              className="flex flex-col gap-4 p-4 sm:p-6"
            >
              <Skeleton className="h-32 rounded-xl" aria-hidden="true" />
              <Skeleton className="h-20 rounded-xl" aria-hidden="true" />
              <Skeleton className="h-64 rounded-xl" aria-hidden="true" />
            </div>
          ) : !view || !sliced || !displayedBreakdown ? (
            <div className="p-4 sm:p-6">
              <Alert variant="destructive">
                <IconAlertCircle aria-hidden="true" />
                <AlertDescription>
                  {query.data && !query.data.ok
                    ? query.data.message
                    : 'გამოთვლები ვერ ჩაიტვირთა. სცადეთ ხელახლა.'}
                </AlertDescription>
              </Alert>
            </div>
          ) : (
            <div className="flex flex-col">
              {/* Summary & Band Breakdown Strip */}
              <section
                aria-label="დარიცხვის შეჯამება"
                className="flex flex-col gap-3 border-b bg-muted/20 p-4 sm:px-6 sm:py-4"
              >
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        ჯამი · {scopeLabel}
                      </span>
                      {selectedDaySummary ? (
                        <button
                          type="button"
                          onClick={() => setSelectedDate(null)}
                          className="inline-flex items-center gap-1 rounded-full border border-input bg-card px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          <IconX className="size-3" aria-hidden="true" />
                          მთელი კვირა
                        </button>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2.5 tabular-nums">
                      <span className="text-metric">
                        {displayedBreakdown.totalEarnedMinor !== null
                          ? formatSalary({
                              amountMinor: displayedBreakdown.totalEarnedMinor,
                            })
                          : displayedBreakdown.fixedBaseNeedsConfirmation
                            ? 'დასადასტურებელია'
                            : (activeWeek || selectedDaySummary) &&
                                activeSalaryKind === 'monthly'
                              ? 'ფიქს. ტარიფი'
                              : '-'}
                      </span>
                      {displayedBreakdown.totalWorkedSeconds > 0 ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                          <IconClock className="size-3.5" aria-hidden="true" />
                          {formatWorkedTime(
                            displayedBreakdown.totalWorkedSeconds,
                          )}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {view.salary !== null &&
                    displayedBreakdown.scheduledShiftDays > 0 ? (
                      <Badge variant="outline" className="tabular-nums">
                        სრული ცვლა: {displayedBreakdown.fulfilledShiftDays}/
                        {displayedBreakdown.scheduledShiftDays}
                      </Badge>
                    ) : null}
                    {sliced.needsReviewCount > 0 ? (
                      <Badge variant="yellow" className="sm:hidden">
                        გადასამოწმებელია ({sliced.needsReviewCount})
                      </Badge>
                    ) : null}
                  </div>
                </div>

                <div
                  className={cn(
                    'grid grid-cols-2 gap-2',
                    hasGpsBreakdown ? 'sm:grid-cols-5' : 'sm:grid-cols-4',
                  )}
                >
                  <BandMetricTile
                    label="სტანდარტული"
                    sublabel="1.0x"
                    amountMinor={displayedBreakdown.standardAmountMinor}
                    seconds={displayedBreakdown.standardSeconds}
                    needsConfirmation={
                      displayedBreakdown.fixedBaseNeedsConfirmation
                    }
                    hasSalary={view.salary !== null}
                  />
                  <BandMetricTile
                    label="საღამო"
                    sublabel="+10%"
                    amountMinor={
                      view.salary !== null
                        ? displayedBreakdown.eveningAmountMinor
                        : null
                    }
                    seconds={displayedBreakdown.eveningSeconds}
                    hasSalary={view.salary !== null}
                  />
                  <BandMetricTile
                    label="ღამე"
                    sublabel="+30%"
                    amountMinor={
                      view.salary !== null
                        ? displayedBreakdown.nightAmountMinor
                        : null
                    }
                    seconds={displayedBreakdown.nightSeconds}
                    hasSalary={view.salary !== null}
                  />
                  <BandMetricTile
                    label="დასვენების დღე"
                    sublabel="+30%"
                    amountMinor={
                      view.salary !== null
                        ? displayedBreakdown.restDayAmountMinor
                        : null
                    }
                    seconds={displayedBreakdown.restDaySeconds}
                    hasSalary={view.salary !== null}
                  />
                  {hasGpsBreakdown ? (
                    <BandMetricTile
                      label="GPS"
                      sublabel="+30%"
                      amountMinor={
                        view.salary !== null
                          ? displayedBreakdown.gpsAmountMinor
                          : null
                      }
                      seconds={displayedBreakdown.gpsSeconds}
                      hasSalary={view.salary !== null}
                      footer={
                        displayedGpsVisits.length > 0 ? (
                          <GpsZoneVisitsPopover
                            visits={displayedGpsVisits}
                            compact
                            align="end"
                            label={
                              (displayedBreakdown.pendingGpsSeconds ?? 0) > 0
                                ? `გადასამოწმ. ${formatWorkedTime(displayedBreakdown.pendingGpsSeconds!)}`
                                : `ვიზიტები (${displayedGpsVisits.length})`
                            }
                            className="mt-1"
                          />
                        ) : null
                      }
                    />
                  ) : null}
                </div>

                {activeWeek ? (
                  <div
                    role="group"
                    aria-label="კვირის დღეების არჩევა"
                    className="grid grid-cols-7 gap-1 pt-0.5"
                  >
                    {activeWeek.days.map((slot) => {
                      const weekday = GEORGIAN_WEEKDAYS_SHORT[slot.weekdayIndex]
                      if (!slot.date) {
                        return (
                          <div
                            key={slot.weekdayIndex}
                            className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/50 px-1 py-1.5 text-center opacity-45"
                            aria-hidden="true"
                          >
                            <span className="text-[10px] text-muted-foreground">
                              {weekday}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              ·
                            </span>
                          </div>
                        )
                      }
                      const day = dailyByDate.get(slot.date)
                      const isSelected = selectedDate === slot.date
                      const hasWork = (day?.totalWorkedSeconds ?? 0) > 0
                      const hasReview = (day?.needsReviewCount ?? 0) > 0
                      const isRest = day?.scheduleKind === 'day_off'
                      return (
                        <button
                          key={slot.date}
                          type="button"
                          aria-pressed={isSelected}
                          aria-label={formatGeorgianWeekdayDate(slot.date)}
                          onClick={() =>
                            setSelectedDate((prev) =>
                              prev === slot.date ? null : slot.date,
                            )
                          }
                          className={cn(
                            'flex cursor-pointer flex-col items-center gap-0.5 rounded-lg border px-1 py-1.5 text-center tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                            isSelected
                              ? 'border-primary bg-primary/15 ring-1 ring-primary/35 dark:bg-primary/20'
                              : hasReview
                                ? 'border-badge-yellow-foreground/45 bg-card hover:border-primary/45 hover:bg-primary/10 dark:hover:bg-primary/15'
                                : hasWork
                                  ? 'border-border bg-card hover:border-primary/45 hover:bg-primary/10 dark:hover:bg-primary/15'
                                  : 'border-border/50 bg-muted/20 text-muted-foreground hover:border-primary/35 hover:bg-primary/8 dark:hover:bg-primary/12',
                          )}
                        >
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] font-medium text-muted-foreground">
                              {weekday}
                            </span>
                            <span className="text-[11px] font-semibold text-foreground">
                              {slot.dayOfMonth}
                            </span>
                            {hasReview ? (
                              <span
                                className="size-1.5 rounded-full bg-badge-yellow-foreground"
                                aria-hidden="true"
                              />
                            ) : day?.fulfilledShift ? (
                              <span
                                className="size-1.5 rounded-full bg-badge-green-foreground"
                                aria-hidden="true"
                              />
                            ) : isRest && hasWork ? (
                              <span
                                className="size-1.5 rounded-full bg-badge-blue-foreground"
                                aria-hidden="true"
                              />
                            ) : null}
                          </div>
                          <span
                            className={cn(
                              'text-[11px] leading-tight',
                              hasWork
                                ? 'font-medium text-foreground'
                                : 'text-muted-foreground',
                            )}
                          >
                            {hasWork
                              ? formatCompactHoursMinutes(
                                  day!.totalWorkedSeconds,
                                )
                              : isRest
                                ? 'დასვ.'
                                : '-'}
                          </span>
                          {day && day.earnedMinor > 0 ? (
                            <span className="max-w-full truncate text-[10px] text-muted-foreground">
                              {formatSalary({ amountMinor: day.earnedMinor })}
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                ) : null}
              </section>

              {/* Sticky In-Sheet Filter Bar */}
              <div
                aria-label="ჩანაწერების ფილტრები"
                className="sticky top-0 z-10 flex flex-col gap-2.5 border-b bg-background/95 px-4 py-3 backdrop-blur-xs sm:px-6"
              >
                {/* Row 1: Status pills */}
                <div
                  role="group"
                  aria-label="სტატუსის ფილტრი"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {(
                    [
                      ['all', 'ყველა', statusCounts.all],
                      [
                        'needs_review',
                        'გადასამოწმებელია',
                        statusCounts.needs_review,
                      ],
                      ['ready', 'მზადაა', statusCounts.ready],
                      ['decided', 'გადაწყვეტილი', statusCounts.decided],
                    ] as const
                  ).map(([key, label, count]) => {
                    const active = statusFilter === key
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setStatusFilter(key)}
                        className={cn(
                          'inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                          active
                            ? 'border-primary bg-primary text-primary-foreground shadow-control-raised'
                            : 'border-input bg-card text-foreground hover:bg-muted/70',
                        )}
                      >
                        {key === 'needs_review' && count > 0 && !active ? (
                          <span
                            className="size-1.5 rounded-full bg-badge-yellow-foreground"
                            aria-hidden="true"
                          />
                        ) : null}
                        <span>{label}</span>{' '}
                        <span
                          className={cn(
                            'tabular-nums',
                            active
                              ? 'text-primary-foreground/80'
                              : 'text-muted-foreground',
                          )}
                        >
                          ({count})
                        </span>
                      </button>
                    )
                  })}
                </div>

                {/* Row 2: Period, Week, Category */}
                <div className="flex flex-wrap items-center gap-2">
                  <Tabs
                    className="shrink-0"
                    value={activeWeek ? null : sheetPeriod}
                    onValueChange={(value) => {
                      const parsed =
                        attendancePayrollPeriodSchema.safeParse(value)
                      if (!parsed.success) return
                      setSheetWeek(null)
                      setSelectedDate(null)
                      setSheetPeriod(parsed.data)
                    }}
                  >
                    <TabsList
                      aria-label="ჩანაწერების პერიოდი"
                      activateOnFocus={false}
                      className="gap-0.5 group-data-horizontal/tabs:h-8"
                    >
                      {attendancePayrollPeriodSchema.options.map((value) => (
                        <TabsTrigger
                          key={value}
                          value={value}
                          type="button"
                          aria-label={attendancePayrollPeriodLabels[value]}
                          onClick={
                            activeWeek
                              ? () => {
                                  setSheetWeek(null)
                                  setSelectedDate(null)
                                  setSheetPeriod(value)
                                }
                              : undefined
                          }
                          className="px-2 text-xs tabular-nums"
                        >
                          {value === 'all' ? (
                            <IconCalendarMonth
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <IconCircleHalf2
                              className={
                                value === 'first'
                                  ? 'size-3.5 -scale-x-100'
                                  : 'size-3.5'
                              }
                              aria-hidden="true"
                            />
                          )}
                          {attendancePayrollPeriodCompactLabels[value]}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>

                  <Select
                    value={activeWeek ? String(activeWeek.weekNumber) : 'all'}
                    onValueChange={(value) => {
                      setSelectedDate(null)
                      if (!value || value === 'all') {
                        setSheetWeek(null)
                        return
                      }
                      const num = Number(value)
                      if (Number.isInteger(num)) {
                        setSheetPeriod('all')
                        setSheetWeek(num)
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label="ჩანაწერების კვირა"
                      className="h-8 w-auto rounded-full px-2.5 text-xs data-[size=default]:h-8"
                    >
                      <IconCalendarWeek
                        className="size-3.5 shrink-0 text-muted-foreground"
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

                  <Select
                    value={categoryFilter}
                    onValueChange={(value) => {
                      if (
                        value === 'all' ||
                        value === 'evening_night' ||
                        value === 'rest_day' ||
                        value === 'gps' ||
                        value === 'missing'
                      ) {
                        setCategoryFilter(value)
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label="ჩანაწერების ტიპი"
                      className="h-8 w-auto rounded-full px-2.5 text-xs data-[size=default]:h-8"
                    >
                      <IconFilter
                        className="size-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <SelectValue>
                        {categoryLabels[categoryFilter]}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {(
                          Object.entries(categoryLabels) as [
                            SheetCategoryFilter,
                            string,
                          ][]
                        ).map(([key, label]) => (
                          <SelectItem key={key} value={key}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>

                  {hasSheetFilters ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 rounded-full px-2.5 text-xs text-muted-foreground"
                      onClick={() => {
                        setStatusFilter('all')
                        setCategoryFilter('all')
                        setSheetPeriod('all')
                        setSheetWeek(null)
                        setSelectedDate(null)
                      }}
                    >
                      <IconRotate data-icon="inline-start" aria-hidden="true" />
                      გასუფთავება
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Main scrollable body */}
              <div className="flex flex-col gap-5 p-4 sm:p-6">
                {view.hasMixedSalaryKinds ? (
                  <section className="flex flex-col gap-2.5 rounded-xl border bg-card p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-medium">
                        თვეში ტარიფის ცვლილება (ფიქსირებული + საათობრივი)
                      </h3>
                      {view.fixedProrationComplete ? (
                        <Badge variant="green">ავტომატურად გამოთვლილი</Badge>
                      ) : (
                        <Badge variant="yellow">საჭიროებს დადასტურებას</Badge>
                      )}
                    </div>
                    {view.fixedProrationComplete ? (
                      <div className="flex flex-col gap-2">
                        {view.fixedProrationSegments.map((segment) => (
                          <div
                            key={`${segment.version}-${segment.startDate}`}
                            className="flex flex-col gap-1 rounded-lg bg-muted/40 px-3 py-2 text-xs tabular-nums"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 font-medium text-foreground">
                              <span>
                                ფიქსირებული პერიოდი: {segment.startDate} -{' '}
                                {segment.endDate}
                              </span>
                              <span>
                                {formatSalary({
                                  amountMinor: segment.amountMinor,
                                })}
                              </span>
                            </div>
                            <span className="text-muted-foreground">
                              ფორმულა: (
                              {formatSalary({
                                amountMinor: segment.monthlySalaryMinor,
                              })}{' '}
                              ÷ {segment.totalWorkingDays} სამუშაო დღე) ×{' '}
                              {segment.coveredWorkingDays} დღე ={' '}
                              {formatSalary({
                                amountMinor: segment.amountMinor,
                              })}
                            </span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-2 border-t pt-2 text-sm font-semibold tabular-nums">
                          <span>ჯამური საბაზო ხელფასი</span>
                          <span>
                            {formatSalary({
                              amountMinor:
                                view.proratedFixedMinor +
                                view.hourlyCalculatedMinor,
                            })}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <Alert variant="warning" role="status">
                        <AlertDescription>
                          სამუშაო განრიგში არსებული ხარვეზის გამო პროპორციული
                          ფიქსირებული ნაწილი ავტომატურად ვერ გამოითვალა.
                        </AlertDescription>
                      </Alert>
                    )}
                  </section>
                ) : null}

                {view.canEditSelf ? (
                  <Alert variant="info" role="status">
                    <AlertDescription>
                      საკუთარი გამოთვლების გადამოწმება ან შეცვლა დაუშვებელია.
                    </AlertDescription>
                  </Alert>
                ) : null}

                {view.items.length === 0 && !hasAnyWorkedDay ? (
                  <Empty className="rounded-xl border border-dashed py-10">
                    <EmptyHeader>
                      <EmptyTitle>
                        ამ თვეში დასწრებით გამოთვლილი ან გადასამოწმებელი
                        ჩანაწერები არ არის
                      </EmptyTitle>
                    </EmptyHeader>
                  </Empty>
                ) : groupedByWeek.length === 0 ? (
                  <Empty className="rounded-xl border border-dashed py-10">
                    <EmptyHeader>
                      <EmptyTitle>
                        არჩეული ფილტრებით ჩანაწერები არ მოიძებნა
                      </EmptyTitle>
                      <EmptyContent>
                        <Button
                          type="button"
                          variant="outline"
                          depth="raised"
                          size="sm"
                          onClick={() => {
                            setStatusFilter('all')
                            setCategoryFilter('all')
                            setSheetPeriod('all')
                            setSheetWeek(null)
                            setSelectedDate(null)
                          }}
                        >
                          <IconRotate
                            data-icon="inline-start"
                            aria-hidden="true"
                          />
                          ფილტრების გასუფთავება
                        </Button>
                      </EmptyContent>
                    </EmptyHeader>
                  </Empty>
                ) : (
                  <div className="flex flex-col gap-5">
                    {groupedByWeek.map((group) => (
                      <section
                        key={group.week.weekNumber}
                        aria-label={formatCalendarWeekHeading(group.week)}
                        className="flex flex-col gap-2.5"
                      >
                        <header className="flex flex-wrap items-center justify-between gap-2 px-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-xs font-semibold text-foreground">
                              {formatCalendarWeekHeading(group.week)}
                            </h3>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {group.entries.length} ჩანაწერი
                            </span>
                            {group.needsReviewCount > 0 ? (
                              <Badge variant="yellow">
                                {group.needsReviewCount} გადასამოწმებელი
                              </Badge>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2 text-xs tabular-nums">
                            {group.totalSeconds > 0 ? (
                              <span className="text-muted-foreground">
                                {formatWorkedTime(group.totalSeconds)}
                              </span>
                            ) : null}
                            {group.totalAmountMinor > 0 ? (
                              <span className="font-semibold text-foreground">
                                {formatSalary({
                                  amountMinor: group.totalAmountMinor,
                                })}
                              </span>
                            ) : null}
                          </div>
                        </header>
                        <div className="flex flex-col gap-2.5">
                          {group.entries.map((entry) =>
                            entry.kind === 'item' ? (
                              <ReviewItemCard
                                key={entry.item.itemKey}
                                actorId={actorId}
                                month={month}
                                userId={userId}
                                timezone={view.timezone}
                                item={entry.item}
                                daySummary={
                                  dailyByDate.get(entry.item.date) ?? null
                                }
                                dayGpsVisits={sliced.gpsVisits.filter(
                                  (visit) => visit.workDate === entry.item.date,
                                )}
                                history={view.history[entry.item.itemKey] ?? []}
                                canReview={view.canReview}
                                editing={editingKey === entry.item.itemKey}
                                onToggleEdit={() =>
                                  setEditingKey((prev) =>
                                    prev === entry.item.itemKey
                                      ? null
                                      : entry.item.itemKey,
                                  )
                                }
                                onSaved={() => setEditingKey(null)}
                                onPending={setPending}
                              />
                            ) : (
                              <WorkedDayCard
                                key={`worked:${entry.day.date}`}
                                day={entry.day}
                                salaryKind={
                                  entry.day.salaryKind !== undefined
                                    ? entry.day.salaryKind
                                    : (view.salary?.kind ?? null)
                                }
                                autoRestDayBonusEnabled={
                                  view.autoRestDayBonusEnabled
                                }
                              />
                            ),
                          )}
                        </div>
                      </section>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </DraftSheet>
  )
}

function BandMetricTile({
  label,
  sublabel,
  amountMinor,
  seconds,
  needsConfirmation = false,
  hasSalary,
  footer,
}: {
  label: string
  sublabel: string
  amountMinor: number | null
  seconds: number
  needsConfirmation?: boolean
  hasSalary: boolean
  footer?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border bg-card px-2.5 py-2 tabular-nums">
      <div className="flex items-baseline justify-between gap-1">
        <span className="truncate text-[11px] font-medium text-muted-foreground">
          {label}
        </span>
        <span className="shrink-0 text-[10px] text-muted-foreground/80">
          {sublabel}
        </span>
      </div>
      {amountMinor !== null ? (
        <span
          className={cn(
            'text-sm font-semibold',
            amountMinor === 0 && 'font-medium text-muted-foreground',
          )}
        >
          {formatSalary({ amountMinor })}
        </span>
      ) : needsConfirmation ? (
        <span className="text-xs font-medium text-muted-foreground">
          დასადასტ.
        </span>
      ) : (
        <span className="text-sm text-muted-foreground">
          {hasSalary ? '-' : '-'}
        </span>
      )}
      <span className="text-[11px] text-muted-foreground">
        {seconds > 0 ? formatWorkedTime(seconds) : '00:00:00'}
      </span>
      {footer}
    </div>
  )
}

function WorkedDayCard({
  day,
  salaryKind,
  autoRestDayBonusEnabled,
}: {
  day: AttendancePayrollDailySummary
  salaryKind: 'monthly' | 'hourly' | null
  autoRestDayBonusEnabled: boolean
}) {
  const isRestDay = day.scheduleKind === 'day_off'
  const rows = buildDailyBreakdownRows(day, salaryKind, false)
  const borderClass = day.fulfilledShift
    ? 'border-badge-green-foreground/35 dark:border-badge-green-foreground/35'
    : isRestDay
      ? 'border-badge-blue-foreground/40 dark:border-badge-blue-foreground/35'
      : 'border-border'

  return (
    <article
      className={cn(
        'flex flex-col gap-2.5 rounded-2xl border bg-card p-3.5 shadow-card transition-colors',
        borderClass,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-foreground">
              {formatGeorgianWeekdayDate(day.date)}
            </h4>
            {day.fulfilledShift ? (
              <Badge variant="green">სრული ცვლა</Badge>
            ) : isRestDay ? (
              <Badge variant="blue">დასვენების დღე</Badge>
            ) : (
              <Badge variant="secondary">დაფიქსირებული დრო</Badge>
            )}
            {day.scheduledSeconds > 0 ? (
              <span className="text-[11px] text-muted-foreground tabular-nums">
                განრიგი: {formatWorkedTime(day.scheduledSeconds)}
              </span>
            ) : null}
          </div>
          {salaryKind === 'monthly' && isRestDay && !autoRestDayBonusEnabled ? (
            <p className="text-xs text-muted-foreground">
              დასვენების დღის ავტომატური ბონუსი ამ თანამშრომლისთვის გამორთულია
            </p>
          ) : null}
        </div>
        <div className="shrink-0 text-right tabular-nums">
          <p className="text-sm font-medium text-muted-foreground">
            {day.earnedMinor > 0
              ? formatSalary({ amountMinor: day.earnedMinor })
              : salaryKind === 'monthly'
                ? 'ფიქს. ტარიფი'
                : '-'}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatWorkedTime(day.totalWorkedSeconds)}
          </p>
        </div>
      </div>

      <DayBreakdownRows
        rows={rows}
        totalSeconds={day.totalWorkedSeconds}
        totalAmountMinor={day.earnedMinor > 0 ? day.earnedMinor : null}
        totalNote={salaryKind === 'monthly' ? 'ფიქს. ტარიფი' : '-'}
        showTotal={rows.length > 1}
        compact
      />
    </article>
  )
}

function ReviewItemCard({
  actorId,
  month,
  userId,
  timezone,
  item,
  daySummary,
  dayGpsVisits,
  history,
  canReview,
  editing,
  onToggleEdit,
  onSaved,
  onPending,
}: {
  actorId: string
  month: string
  userId: string
  timezone: string
  item: AttendancePayrollItem
  daySummary: AttendancePayrollDailySummary | null
  dayGpsVisits: readonly EmployeeGpsZoneVisit[]
  history: AttendancePayrollDecisionRecord[]
  canReview: boolean
  editing: boolean
  onToggleEdit: () => void
  onSaved: () => void
  onPending: (pending: boolean) => void
}) {
  const status = attendancePayrollStatusPresentation[item.reviewStatus]
  const [historyOpen, setHistoryOpen] = useState(false)
  const subtitle = meaningfulItemSubtitle(item)
  const isFlagged = item.reviewStatus === 'needs_review'
  const isVoided = item.reviewStatus === 'voided'
  const isPendingGpsConflict =
    item.itemKind === 'gps_conflict' && item.reviewStatus === 'needs_review'
  const isOverridden =
    item.reviewStatus === 'overridden' &&
    item.calculatedAmountMinor !== null &&
    item.calculatedAmountMinor !== item.effectiveAmountMinor
  const matchedVisits = item.formula.visitId
    ? dayGpsVisits.filter((visit) => visit.visitId === item.formula.visitId)
    : dayGpsVisits
  const actionLabels =
    item.itemKind === 'gps_conflict'
      ? gpsConflictActionLabels
      : attendancePayrollActionLabels
  const displayAmountMinor = isPendingGpsConflict
    ? item.calculatedAmountMinor
    : item.effectiveAmountMinor
  const displaySeconds = isPendingGpsConflict
    ? item.calculatedSeconds
    : item.effectiveSeconds

  const breakdownRows: BreakdownRowData[] = useMemo(() => {
    if (item.formula.segments?.length) {
      return item.formula.segments.map((seg, idx) => {
        const meta = hourlyBandDetails[seg.band]
        return {
          key: `${seg.band}-${idx}`,
          title: meta.title,
          window: meta.window,
          rateLabel: meta.rateLabel,
          badgeVariant: meta.badgeVariant,
          seconds: seg.seconds,
          amountMinor: seg.amountMinor,
        }
      })
    }
    if (item.itemKind === 'fixed_rest_day_bonus') {
      return [
        {
          key: 'fixed_rest_day_bonus',
          title: 'დასვენების დღის ბონუსი',
          window: 'არასამუშაო დღე',
          rateLabel: '+30%',
          badgeVariant: 'blue',
          seconds: displaySeconds ?? 0,
          amountMinor: displayAmountMinor,
        },
      ]
    }
    if (
      item.itemKind === 'gps_job_earning' ||
      item.itemKind === 'gps_conflict'
    ) {
      const allowanceMin = item.formula.allowanceMinutes ?? 0
      return [
        {
          key: item.itemKind,
          title: 'GPS ობიექტი',
          window:
            allowanceMin > 0
              ? `+${allowanceMin} წთ დანამატი`
              : isPendingGpsConflict
                ? 'კონფლიქტის გადამოწმება'
                : 'ობიექტზე დრო',
          rateLabel: '+30%',
          badgeVariant: 'purple',
          seconds: displaySeconds ?? 0,
          amountMinor: displayAmountMinor,
          muted: isPendingGpsConflict,
        },
      ]
    }
    return []
  }, [item, displaySeconds, displayAmountMinor, isPendingGpsConflict])

  return (
    <article
      className={cn(
        'flex flex-col gap-2.5 rounded-2xl border bg-card p-3.5 shadow-card transition-colors',
        reviewCardBorderClass(item.reviewStatus),
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-foreground">
              {formatGeorgianWeekdayDate(item.date)}
            </h4>
            <Badge variant={status.variant}>{status.label}</Badge>
            <Badge variant="outline">
              {attendancePayrollKindLabels[item.itemKind]}
            </Badge>
            {daySummary?.fulfilledShift &&
            item.itemKind === 'hourly_earning' ? (
              <Badge variant="green">სრული ცვლა</Badge>
            ) : null}
          </div>
          {subtitle ? (
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        <div className="shrink-0 text-right tabular-nums">
          {displayAmountMinor !== null ? (
            <p
              className={cn(
                'text-base font-semibold',
                isVoided && 'text-muted-foreground line-through',
                isPendingGpsConflict && 'text-muted-foreground',
              )}
            >
              {formatSalary({ amountMinor: displayAmountMinor })}
            </p>
          ) : null}
          {isOverridden && item.calculatedAmountMinor !== null ? (
            <p className="text-[11px] text-muted-foreground line-through">
              {formatSalary({ amountMinor: item.calculatedAmountMinor })}
            </p>
          ) : null}
          {displaySeconds !== null && displaySeconds > 0 ? (
            <p className="text-xs text-muted-foreground">
              {formatWorkedTime(displaySeconds)}
            </p>
          ) : null}
          {isPendingGpsConflict ? (
            <p className="text-[11px] text-muted-foreground">ჯამში არ შედის</p>
          ) : null}
        </div>
      </div>

      {item.flags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {item.flags.map((flag) => (
            <Badge key={flag} variant="orange">
              <IconAlertTriangle data-icon="inline-start" aria-hidden="true" />
              {attendancePayrollFlagLabels[flag]}
            </Badge>
          ))}
        </div>
      ) : null}

      {item.itemKind === 'gps_conflict' ||
      item.itemKind === 'gps_job_earning' ? (
        <div className="flex flex-col gap-2 rounded-lg border bg-muted/25 p-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
              <span className="text-muted-foreground">GPS ზონა:</span>
              {item.formula.confirmedEntryAt ? (
                <span className="font-medium text-foreground">
                  {formatAttendanceTime(
                    item.formula.confirmedEntryAt,
                    timezone,
                  )}{' '}
                  -{' '}
                  {item.formula.confirmedExitAt
                    ? formatAttendanceTime(
                        item.formula.confirmedExitAt,
                        timezone,
                      )
                    : 'მიმდინარე'}
                </span>
              ) : null}
              {item.formula.onSiteSeconds !== undefined ? (
                <span className="text-muted-foreground">
                  ({formatWorkedTime(item.formula.onSiteSeconds)})
                </span>
              ) : null}
            </div>
            {matchedVisits.length > 0 ? (
              <GpsZoneVisitsPopover
                visits={matchedVisits}
                manualSession={
                  item.formula.overlappingSessions?.[0]
                    ? {
                        startedAt:
                          item.formula.overlappingSessions[0].startedAt,
                        endedAt: item.formula.overlappingSessions[0].endedAt,
                        timezone,
                      }
                    : null
                }
                compact
                align="end"
                label="დეტალების ნახვა"
              />
            ) : null}
          </div>
          {item.itemKind === 'gps_conflict' &&
          item.formula.overlappingSessions &&
          item.formula.overlappingSessions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
              <span>
                ხელით დასწრება:{' '}
                <strong className="font-medium text-foreground">
                  {item.formula.overlappingSessions
                    .map(
                      (s) =>
                        `${formatAttendanceTime(s.startedAt, timezone)} - ${
                          s.endedAt
                            ? formatAttendanceTime(s.endedAt, timezone)
                            : 'მიმდინარე'
                        }`,
                    )
                    .join(', ')}
                </strong>
              </span>
              {(item.formula.overlapSeconds ?? 0) > 0 ? (
                <span>
                  გადაკვეთა:{' '}
                  <strong className="font-medium text-foreground">
                    {formatWorkedTime(item.formula.overlapSeconds!)}
                  </strong>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {item.itemKind === 'hourly_earning' &&
      ((item.formula.carvedGpsSeconds ?? 0) > 0 || dayGpsVisits.length > 0) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-2.5 py-2 text-xs">
          <span className="text-muted-foreground tabular-nums">
            {(item.formula.carvedGpsSeconds ?? 0) > 0
              ? `GPS ზონაზე გადატანილია: ${formatWorkedTime(item.formula.carvedGpsSeconds!)} (ორმაგი დათვლის გარეშე)`
              : 'ამ დღეს ფიქსირდება GPS ზონაში ვიზიტი'}
          </span>
          {dayGpsVisits.length > 0 ? (
            <GpsZoneVisitsPopover visits={dayGpsVisits} compact align="end" />
          ) : null}
        </div>
      ) : null}

      {breakdownRows.length > 0 ? (
        <DayBreakdownRows
          rows={breakdownRows}
          totalSeconds={displaySeconds ?? undefined}
          totalAmountMinor={displayAmountMinor}
          showTotal={breakdownRows.length > 1 || isOverridden}
          compact
        />
      ) : null}

      {item.itemKind === 'hourly_earning' &&
      item.formula.hourlyRateMinor !== undefined ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
          <span>
            საათობრივი ტარიფი:{' '}
            {formatSalary({ amountMinor: item.formula.hourlyRateMinor })} / სთ
          </span>
          {daySummary && daySummary.scheduledSeconds > 0 ? (
            <>
              <span aria-hidden="true">·</span>
              <span>
                განრიგი: {formatWorkedTime(daySummary.scheduledSeconds)}
              </span>
            </>
          ) : null}
        </p>
      ) : null}

      {item.formula.monthlySalaryMinor !== undefined &&
      item.formula.workingDays !== undefined ? (
        <p className="rounded-lg bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground tabular-nums">
          ფორმულა: (
          {formatSalary({ amountMinor: item.formula.monthlySalaryMinor })} ÷{' '}
          {item.formula.workingDays} სამუშაო დღე) × 1.30
          {item.calculatedAmountMinor !== null
            ? ` = ${formatSalary({ amountMinor: item.calculatedAmountMinor })}`
            : ''}
        </p>
      ) : null}

      {item.formula.allowanceMinutes !== undefined &&
      item.formula.hourlyRateMinor !== undefined ? (
        <p className="rounded-lg bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground tabular-nums">
          ტარიფი: {formatSalary({ amountMinor: item.formula.hourlyRateMinor })}{' '}
          / სთ · კოეფიციენტი 1.30 · დანამატი +{item.formula.allowanceMinutes} წთ
        </p>
      ) : null}

      {item.decision && !isFlagged ? (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">
            {actionLabels[item.decision.action]}
          </span>{' '}
          · {item.decision.actorName} · {item.decision.reason}
        </p>
      ) : null}

      {canReview || history.length > 0 ? (
        <Collapsible open={historyOpen} onOpenChange={setHistoryOpen}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
            {canReview ? (
              <Button
                type="button"
                variant={editing ? 'secondary' : 'outline'}
                depth="raised"
                size="sm"
                onClick={onToggleEdit}
              >
                <IconCheck data-icon="inline-start" aria-hidden="true" />
                {editing ? 'დახურვა' : 'გადამოწმება / კორექტირება'}
              </Button>
            ) : (
              <span />
            )}
            {history.length > 0 ? (
              <CollapsibleTrigger
                render={<Button type="button" variant="ghost" size="sm" />}
              >
                <IconHistory data-icon="inline-start" aria-hidden="true" />
                ისტორია ({history.length})
                <IconChevronDown
                  className={cn(
                    'size-3.5 transition-transform',
                    historyOpen && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
              </CollapsibleTrigger>
            ) : null}
          </div>
          {history.length > 0 ? (
            <CollapsibleContent className="mt-2">
              <ul className="divide-y rounded-lg border bg-muted/20 text-xs">
                {history.map((entry) => (
                  <li key={entry.version} className="flex flex-col gap-1 p-2.5">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-medium">
                        {actionLabels[entry.action]}
                      </span>
                      <span className="text-muted-foreground">
                        {entry.actorName} ·{' '}
                        {formatGeorgianDateTime(entry.recordedAt, timezone)}
                      </span>
                    </div>
                    {entry.overrideAmountMinor !== null ? (
                      <span className="tabular-nums">
                        შესწორებული თანხა:{' '}
                        {formatSalary({
                          amountMinor: entry.overrideAmountMinor,
                        })}
                      </span>
                    ) : null}
                    <span className="text-muted-foreground">
                      {entry.reason}
                    </span>
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          ) : null}
        </Collapsible>
      ) : null}

      {canReview && editing ? (
        <ReviewDecisionForm
          actorId={actorId}
          month={month}
          userId={userId}
          item={item}
          onSaved={onSaved}
          onPending={onPending}
        />
      ) : null}
    </article>
  )
}

function ReviewDecisionForm({
  actorId,
  month,
  userId,
  item,
  onSaved,
  onPending,
}: {
  actorId: string
  month: string
  userId: string
  item: AttendancePayrollItem
  onSaved: () => void
  onPending: (pending: boolean) => void
}) {
  const client = useQueryClient()
  const [requestId] = useState(() => crypto.randomUUID())
  const [error, setError] = useState('')
  const isMonetary = item.itemKind !== 'missing_scheduled_day'
  const isGpsConflict = item.itemKind === 'gps_conflict'
  const actionLabels = isGpsConflict
    ? gpsConflictActionLabels
    : attendancePayrollActionLabels
  const allowedActions: PayrollAttendanceDecisionAction[] = isMonetary
    ? ['approved', 'overridden', 'voided']
    : ['resolved']
  const defaultAmountSource =
    isGpsConflict && item.reviewStatus === 'needs_review'
      ? item.calculatedAmountMinor
      : item.effectiveAmountMinor
  const defaultSecondsSource =
    isGpsConflict && item.reviewStatus === 'needs_review'
      ? item.calculatedSeconds
      : item.effectiveSeconds

  const mutation = useMutation({
    mutationFn: (values: {
      action: PayrollAttendanceDecisionAction
      overrideAmount: string
      overrideHours: string
      note: string
      reason: string
    }) =>
      decideAttendancePayrollItem({
        data: {
          month,
          userId,
          itemKey: item.itemKey,
          itemKind: item.itemKind,
          expectedVersion: item.decision?.version ?? 0,
          sourceHash: item.sourceHash,
          action: values.action,
          overrideAmountMinor:
            values.action === 'overridden' && values.overrideAmount
              ? salaryToMinor(values.overrideAmount)
              : null,
          overrideSeconds:
            values.action === 'overridden' && values.overrideHours
              ? salaryToMinor(values.overrideHours) * 36
              : null,
          note: values.note,
          reason: values.reason,
          requestId,
        },
      }),
    retry: false,
  })

  const form = useForm({
    defaultValues: {
      action: allowedActions[0],
      overrideAmount:
        defaultAmountSource !== null
          ? salaryAmountInput(defaultAmountSource)
          : '',
      overrideHours:
        defaultSecondsSource !== null
          ? String(Math.round((defaultSecondsSource / 3600) * 100) / 100)
          : '',
      note: item.note,
      reason: '',
    },
    validators: { onSubmit: attendancePayrollDecisionFormSchema },
    onSubmit: async ({ value }) => {
      setError('')
      onPending(true)
      try {
        const parsed = attendancePayrollDecisionFormSchema.parse(value)
        const result = await mutation.mutateAsync(parsed)
        if (!result.ok) {
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success('გადაწყვეტილება შენახულია.')
        await Promise.all([
          client.invalidateQueries({ queryKey: attendancePayrollKey(actorId) }),
          client.invalidateQueries({ queryKey: monthlyKey(actorId) }),
        ])
        onSaved()
      } catch {
        const msg = 'გადაწყვეტილების შენახვა ვერ მოხერხდა.'
        setError(msg)
        toast.error(msg)
      } finally {
        onPending(false)
      }
    },
  })

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
      className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-3.5"
    >
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <fieldset disabled={mutation.isPending} className="flex flex-col gap-3">
        <FieldGroup className="gap-3">
          <form.Field name="action">
            {(field) => (
              <Field>
                <FieldLabel htmlFor={`decision-action-${item.itemKey}`}>
                  ქმედება <span aria-hidden="true">*</span>
                </FieldLabel>
                <Select
                  value={field.state.value}
                  onValueChange={(val) => {
                    if (
                      val === 'approved' ||
                      val === 'overridden' ||
                      val === 'voided' ||
                      val === 'resolved'
                    )
                      field.handleChange(val)
                  }}
                >
                  <SelectTrigger
                    id={`decision-action-${item.itemKey}`}
                    className="w-full"
                  >
                    <SelectValue>{actionLabels[field.state.value]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {allowedActions.map((act) => (
                        <SelectItem key={act} value={act}>
                          {actionLabels[act]}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {isGpsConflict ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {gpsConflictActionDescriptions[field.state.value]}
                  </p>
                ) : null}
              </Field>
            )}
          </form.Field>
          <form.Subscribe selector={(s) => s.values.action}>
            {(action) =>
              action === 'overridden' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <form.Field name="overrideAmount">
                    {(field) => (
                      <Field data-invalid={!field.state.meta.isValid}>
                        <FieldLabel htmlFor={`decision-amount-${item.itemKey}`}>
                          ახალი თანხა ლარში <span aria-hidden="true">*</span>
                        </FieldLabel>
                        <Input
                          id={`decision-amount-${item.itemKey}`}
                          inputMode="decimal"
                          className="tabular-nums"
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                          aria-invalid={!field.state.meta.isValid}
                        />
                        <FieldError errors={field.state.meta.errors} />
                      </Field>
                    )}
                  </form.Field>
                  <form.Field name="overrideHours">
                    {(field) => (
                      <Field data-invalid={!field.state.meta.isValid}>
                        <FieldLabel htmlFor={`decision-hours-${item.itemKey}`}>
                          შესწორებული საათები
                        </FieldLabel>
                        <Input
                          id={`decision-hours-${item.itemKey}`}
                          inputMode="decimal"
                          className="tabular-nums"
                          value={field.state.value}
                          onBlur={field.handleBlur}
                          onChange={(e) => field.handleChange(e.target.value)}
                          aria-invalid={!field.state.meta.isValid}
                        />
                        <FieldError errors={field.state.meta.errors} />
                      </Field>
                    )}
                  </form.Field>
                </div>
              ) : null
            }
          </form.Subscribe>
          <form.Field name="reason">
            {(field) => (
              <Field data-invalid={!field.state.meta.isValid}>
                <FieldLabel htmlFor={`decision-reason-${item.itemKey}`}>
                  მიზეზი <span aria-hidden="true">*</span>
                </FieldLabel>
                <Textarea
                  id={`decision-reason-${item.itemKey}`}
                  required
                  className="min-h-14"
                  maxLength={500}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={!field.state.meta.isValid}
                />
                <FieldError errors={field.state.meta.errors} />
              </Field>
            )}
          </form.Field>
        </FieldGroup>
        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            depth="raised"
            disabled={mutation.isPending}
            aria-busy={mutation.isPending}
          >
            {mutation.isPending ? (
              <Spinner />
            ) : (
              <IconDeviceFloppy data-icon="inline-start" aria-hidden="true" />
            )}
            გადაწყვეტილების შენახვა
          </Button>
        </div>
      </fieldset>
    </form>
  )
}
