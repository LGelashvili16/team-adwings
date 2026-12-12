import { format, parseISO } from 'date-fns'
import { ka } from 'date-fns/locale'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import { isCountedGpsItem } from './attendance-payroll/gps-counted.rules'
import type {
  AttendancePayrollBreakdown,
  AttendancePayrollDailySummary,
  AttendancePayrollItem,
  AttendancePayrollPeriod,
  FixedMonthBase,
} from './attendance-payroll.types'

/** Items waiting for review that hold up the salary. Waiting GPS items never do. */
function blocksSalaryReview(item: AttendancePayrollItem) {
  return (
    item.reviewStatus === 'needs_review' && item.itemKind !== 'gps_job_earning'
  )
}

export const GEORGIAN_WEEKDAYS_SHORT = [
  'ორშ',
  'სამ',
  'ოთხ',
  'ხუთ',
  'პარ',
  'შაბ',
  'კვი',
] as const

export const GEORGIAN_WEEKDAYS_FULL = [
  'ორშაბათი',
  'სამშაბათი',
  'ოთხშაბათი',
  'ხუთშაბათი',
  'პარასკევი',
  'შაბათი',
  'კვირა',
] as const

export type CalendarWeekDay = {
  /** YYYY-MM-DD when inside the selected month, null for padding slots before day 1 or after the last day. */
  date: string | null
  /** 0 = Monday .. 6 = Sunday. */
  weekdayIndex: number
  dayOfMonth: number | null
}

export type CalendarWeek = {
  /** 1-based calendar week index within the month (1..6). */
  weekNumber: number
  startDate: string
  endDate: string
  /** Always 7 slots ordered Monday through Sunday. */
  days: CalendarWeekDay[]
}

export function getMonthLastDay(month: string): number {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
}

export function getMonthEndDate(month: string): string {
  const lastDay = getMonthLastDay(month)
  return `${month}-${String(lastDay).padStart(2, '0')}`
}

/** Splits a YYYY-MM calendar month into Monday-Sunday calendar weeks clipped to the month's boundaries. */
export function getMonthCalendarWeeks(month: string): CalendarWeek[] {
  const [year, monthNumber] = month.split('-').map(Number)
  const lastDay = getMonthLastDay(month)
  const weeks: CalendarWeek[] = []

  let currentDays: CalendarWeekDay[] | null = null
  let startDate = ''
  let endDate = ''

  const flush = () => {
    if (!currentDays || !startDate) return
    weeks.push({
      weekNumber: weeks.length + 1,
      startDate,
      endDate,
      days: currentDays,
    })
    currentDays = null
    startDate = ''
    endDate = ''
  }

  for (let day = 1; day <= lastDay; day++) {
    const jsDay = new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay()
    const weekdayIndex = (jsDay + 6) % 7 // 0 = Mon .. 6 = Sun
    const dateStr = `${month}-${String(day).padStart(2, '0')}`

    if (!currentDays || weekdayIndex === 0) {
      flush()
      currentDays = Array.from({ length: 7 }, (_, index) => ({
        date: null,
        weekdayIndex: index,
        dayOfMonth: null,
      }))
      startDate = dateStr
    }
    currentDays[weekdayIndex] = {
      date: dateStr,
      weekdayIndex,
      dayOfMonth: day,
    }
    endDate = dateStr
  }
  flush()
  return weeks
}

export function resolveReviewDateRange(
  month: string,
  period: AttendancePayrollPeriod,
  week?: number | null,
): {
  startDate: string
  endDate: string
  activePeriod: AttendancePayrollPeriod
  activeWeek: CalendarWeek | null
} {
  if (week != null) {
    const weeks = getMonthCalendarWeeks(month)
    const matched = weeks.find((entry) => entry.weekNumber === week) ?? null
    if (matched) {
      return {
        startDate: matched.startDate,
        endDate: matched.endDate,
        activePeriod: 'all',
        activeWeek: matched,
      }
    }
  }
  const endOfMonth = getMonthEndDate(month)
  if (period === 'first') {
    return {
      startDate: `${month}-01`,
      endDate: `${month}-15`,
      activePeriod: 'first',
      activeWeek: null,
    }
  }
  if (period === 'second') {
    return {
      startDate: `${month}-16`,
      endDate: endOfMonth,
      activePeriod: 'second',
      activeWeek: null,
    }
  }
  return {
    startDate: `${month}-01`,
    endDate: endOfMonth,
    activePeriod: 'all',
    activeWeek: null,
  }
}

export function getWeekForDate(
  weeks: readonly CalendarWeek[],
  date: string,
): CalendarWeek | null {
  return (
    weeks.find((week) => date >= week.startDate && date <= week.endDate) ?? null
  )
}

export function formatGeorgianWeekdayDate(date: string): string {
  const parsed = parseISO(date)
  const weekdayIndex = (parsed.getDay() + 6) % 7
  const dayMonth = format(parsed, 'd MMMM', { locale: ka })
  return `${GEORGIAN_WEEKDAYS_FULL[weekdayIndex]}, ${dayMonth}`
}

export function formatCalendarWeekRange(week: CalendarWeek): string {
  const startDay = Number(week.startDate.slice(-2))
  const endDay = Number(week.endDate.slice(-2))
  const monthShort = format(parseISO(week.startDate), 'MMM', { locale: ka })
  return startDay === endDay
    ? `${startDay} ${monthShort}`
    : `${startDay}-${endDay} ${monthShort}`
}

export function formatCalendarWeekOption(week: CalendarWeek): string {
  return `კვირა ${week.weekNumber} (${formatCalendarWeekRange(week)})`
}

export function formatCalendarWeekHeading(week: CalendarWeek): string {
  const startDay = Number(week.startDate.slice(-2))
  const endDay = Number(week.endDate.slice(-2))
  const monthFull = format(parseISO(week.startDate), 'MMMM', { locale: ka })
  const range =
    startDay === endDay
      ? `${startDay} ${monthFull}`
      : `${startDay}-${endDay} ${monthFull}`
  return `კვირა ${week.weekNumber} · ${range}`
}

export type SliceBreakdownSource = {
  month: string
  salaryKind: 'monthly' | 'hourly' | null
  hasMixedSalaryKinds: boolean
  fixedProrationComplete: boolean
  proratedFixedMinor: number
  firstHalfProratedFixedMinor: number
  /** Fixed base and its 1-15 share; absent or null falls back to an even split of the month's base. */
  fixedBase?: FixedMonthBase | null
  breakdown: AttendancePayrollBreakdown
  dailySummaries: readonly AttendancePayrollDailySummary[]
  gpsVisits?: readonly EmployeeGpsZoneVisit[]
  items: readonly AttendancePayrollItem[]
}

function resolveSliceSalaryKinds(
  days: readonly AttendancePayrollDailySummary[],
  fallbackKind: 'monthly' | 'hourly' | null,
  fallbackMixed: boolean,
): {
  salaryKind: 'monthly' | 'hourly' | null
  hasMixedSalaryKinds: boolean
} {
  const daysWithKind = days.filter((day) => day.salaryKind !== undefined)
  if (daysWithKind.length === 0) {
    return {
      salaryKind: fallbackKind,
      hasMixedSalaryKinds: fallbackMixed,
    }
  }
  const employedDays = daysWithKind.filter((day) => day.employed)
  const relevantDays = employedDays.length > 0 ? employedDays : daysWithKind
  const hasFixed = relevantDays.some((day) => day.salaryKind === 'monthly')
  const hasHourly = relevantDays.some((day) => day.salaryKind === 'hourly')
  if (hasFixed && hasHourly) {
    const latest = [...relevantDays]
      .reverse()
      .find((day) => day.salaryKind != null)?.salaryKind
    return {
      salaryKind: latest ?? fallbackKind,
      hasMixedSalaryKinds: true,
    }
  }
  if (hasFixed) {
    return { salaryKind: 'monthly', hasMixedSalaryKinds: false }
  }
  if (hasHourly) {
    return { salaryKind: 'hourly', hasMixedSalaryKinds: false }
  }
  return { salaryKind: null, hasMixedSalaryKinds: false }
}

/** Computes a period- or week-scoped breakdown, daily slice, and review counts deterministically on both server and client. */
export function sliceAttendancePayrollSummary(
  source: SliceBreakdownSource,
  period: AttendancePayrollPeriod,
  week?: number | null,
): {
  salaryKind: 'monthly' | 'hourly' | null
  hasMixedSalaryKinds: boolean
  breakdown: AttendancePayrollBreakdown
  days: AttendancePayrollDailySummary[]
  gpsVisits: EmployeeGpsZoneVisit[]
  items: AttendancePayrollItem[]
  needsReviewCount: number
  totalItems: number
  autoBonusMinor: number
  hourlyCalculatedMinor: number
  hourlyPayableSeconds: number
} {
  const range = resolveReviewDateRange(source.month, period, week)

  if (range.activeWeek === null && range.activePeriod === 'all') {
    const needsReviewCount = source.items.filter((item) =>
      blocksSalaryReview(item),
    ).length
    const autoBonusMinor = source.items
      .filter(
        (item) =>
          item.reviewStatus !== 'voided' &&
          (item.itemKind === 'fixed_rest_day_bonus' ||
            item.itemKind === 'fixed_overtime'),
      )
      .reduce((sum, item) => sum + (item.effectiveAmountMinor ?? 0), 0)
    // Approved GPS items are paid like hourly work; waiting or voided ones are not.
    const hourlyItems = source.items.filter(
      (item) =>
        (item.reviewStatus !== 'voided' &&
          item.itemKind === 'hourly_earning') ||
        isCountedGpsItem(item),
    )
    return {
      salaryKind: source.salaryKind,
      hasMixedSalaryKinds: source.hasMixedSalaryKinds,
      breakdown: source.breakdown,
      days: [...source.dailySummaries],
      gpsVisits: [...(source.gpsVisits ?? [])],
      items: [...source.items],
      needsReviewCount,
      totalItems: source.items.length,
      autoBonusMinor,
      hourlyCalculatedMinor: hourlyItems.reduce(
        (sum, item) => sum + (item.effectiveAmountMinor ?? 0),
        0,
      ),
      hourlyPayableSeconds: hourlyItems.reduce(
        (sum, item) => sum + (item.effectiveSeconds ?? 0),
        0,
      ),
    }
  }

  const days = source.dailySummaries.filter(
    (day) => day.date >= range.startDate && day.date <= range.endDate,
  )
  const sliceSalary = resolveSliceSalaryKinds(
    days,
    source.salaryKind,
    source.hasMixedSalaryKinds,
  )
  const gpsVisits = (source.gpsVisits ?? []).filter(
    (visit) =>
      visit.workDate >= range.startDate && visit.workDate <= range.endDate,
  )
  const items = source.items.filter(
    (item) => item.date >= range.startDate && item.date <= range.endDate,
  )

  let standardSeconds = 0
  let hourlyStandardMinor = 0
  let eveningSeconds = 0
  let eveningAmountMinor = 0
  let nightSeconds = 0
  let nightAmountMinor = 0
  let restDaySeconds = 0
  let restDayAmountMinor = 0
  let gpsSeconds = 0
  let gpsAmountMinor = 0
  let pendingGpsSeconds = 0
  let pendingGpsAmountMinor = 0
  let gpsWaitingCount = 0
  let totalWorkedSeconds = 0
  let fulfilledShiftDays = 0
  let scheduledShiftDays = 0
  let scheduledShiftSeconds = 0
  let autoBonusMinor = 0
  let hourlyCalculatedMinor = 0

  for (const day of days) {
    standardSeconds += day.standardSeconds
    hourlyStandardMinor += day.standardAmountMinor
    eveningSeconds += day.eveningSeconds
    eveningAmountMinor += day.eveningAmountMinor
    nightSeconds += day.nightSeconds
    nightAmountMinor += day.nightAmountMinor
    restDaySeconds += day.restDaySeconds
    restDayAmountMinor += day.restDayAmountMinor
    gpsSeconds += day.gpsSeconds
    gpsAmountMinor += day.gpsAmountMinor
    pendingGpsSeconds += day.pendingGpsSeconds
    pendingGpsAmountMinor += day.pendingGpsAmountMinor
    gpsWaitingCount += day.gpsWaitingCount
    totalWorkedSeconds += day.totalWorkedSeconds
    if (
      day.employed &&
      day.scheduleKind === 'scheduled' &&
      day.scheduledSeconds > 0
    ) {
      scheduledShiftDays += 1
      scheduledShiftSeconds += day.scheduledSeconds
      if (day.fulfilledShift) fulfilledShiftDays += 1
    }
    autoBonusMinor += day.autoBonusMinor
    hourlyCalculatedMinor += day.hourlyEarnedMinor
  }

  // Approved GPS items pay their time like hourly work; the overlapped clock-in time was removed.
  const hourlyPayableSeconds = items
    .filter(
      (item) =>
        (item.reviewStatus !== 'voided' &&
          item.itemKind === 'hourly_earning') ||
        isCountedGpsItem(item),
    )
    .reduce((sum, item) => sum + (item.effectiveSeconds ?? 0), 0)

  const needsReviewCount = items.filter((item) =>
    blocksSalaryReview(item),
  ).length

  let standardAmountMinor: number | null = null
  let totalEarnedMinor: number | null = null
  let fixedBaseNeedsConfirmation = false

  if (range.activeWeek !== null) {
    // Weekly view reports attendance-driven earnings directly without fabricating an artificial weekly fixed divisor.
    if (
      sliceSalary.salaryKind === 'hourly' ||
      sliceSalary.hasMixedSalaryKinds
    ) {
      standardAmountMinor = hourlyStandardMinor
      totalEarnedMinor = hourlyCalculatedMinor + autoBonusMinor
    } else if (sliceSalary.salaryKind === 'monthly') {
      standardAmountMinor = null
      totalEarnedMinor = autoBonusMinor > 0 ? autoBonusMinor : null
    }
  } else {
    // Half-month view (1/2 = days 1..15, 2/2 = days 16..end).
    const isFirst = range.activePeriod === 'first'
    let halfFixedBase: number | null = null

    if (source.hasMixedSalaryKinds) {
      if (
        sliceSalary.hasMixedSalaryKinds ||
        sliceSalary.salaryKind === 'monthly'
      ) {
        if (source.fixedProrationComplete) {
          halfFixedBase = isFirst
            ? source.firstHalfProratedFixedMinor
            : source.proratedFixedMinor - source.firstHalfProratedFixedMinor
        } else {
          fixedBaseNeedsConfirmation = true
        }
      }
      standardAmountMinor = sliceSalary.hasMixedSalaryKinds
        ? halfFixedBase !== null
          ? halfFixedBase + hourlyStandardMinor
          : null
        : sliceSalary.salaryKind === 'monthly'
          ? halfFixedBase
          : sliceSalary.salaryKind === 'hourly'
            ? hourlyStandardMinor
            : null
      totalEarnedMinor = sliceSalary.hasMixedSalaryKinds
        ? halfFixedBase !== null
          ? halfFixedBase + hourlyCalculatedMinor + autoBonusMinor
          : hourlyCalculatedMinor + autoBonusMinor
        : sliceSalary.salaryKind === 'monthly'
          ? halfFixedBase !== null
            ? halfFixedBase + autoBonusMinor
            : autoBonusMinor > 0
              ? autoBonusMinor
              : null
          : sliceSalary.salaryKind === 'hourly'
            ? hourlyCalculatedMinor
            : null
    } else if (sliceSalary.salaryKind === 'monthly') {
      const fullFixed = source.breakdown.standardAmountMinor
      if (fullFixed !== null) {
        // A prorated month splits by the working days covered in each half.
        const firstHalf =
          source.fixedBase?.firstHalfMinor ?? Math.floor(fullFixed / 2)
        halfFixedBase = isFirst ? firstHalf : fullFixed - firstHalf
      } else {
        fixedBaseNeedsConfirmation = source.breakdown.fixedBaseNeedsConfirmation
      }
      standardAmountMinor = halfFixedBase
      totalEarnedMinor =
        halfFixedBase !== null
          ? halfFixedBase + autoBonusMinor
          : autoBonusMinor > 0
            ? autoBonusMinor
            : null
    } else if (sliceSalary.salaryKind === 'hourly') {
      standardAmountMinor = hourlyStandardMinor
      totalEarnedMinor = hourlyCalculatedMinor
    }
  }

  return {
    salaryKind: sliceSalary.salaryKind,
    hasMixedSalaryKinds: sliceSalary.hasMixedSalaryKinds,
    breakdown: {
      standardSeconds,
      standardAmountMinor,
      fulfilledShiftDays,
      scheduledShiftDays,
      scheduledShiftSeconds,
      eveningSeconds,
      eveningAmountMinor,
      nightSeconds,
      nightAmountMinor,
      restDaySeconds,
      restDayAmountMinor,
      gpsSeconds,
      gpsAmountMinor,
      pendingGpsSeconds,
      pendingGpsAmountMinor,
      gpsWaitingCount,
      totalWorkedSeconds,
      totalEarnedMinor,
      fixedBaseNeedsConfirmation,
    },
    days,
    gpsVisits,
    items,
    needsReviewCount,
    totalItems: items.length,
    autoBonusMinor,
    hourlyCalculatedMinor,
    hourlyPayableSeconds,
  }
}
