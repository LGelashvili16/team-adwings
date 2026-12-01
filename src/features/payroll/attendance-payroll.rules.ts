import { createHash } from 'node:crypto'
import { monthlyBounds } from './monthly.rules'
import type {
  GpsVisitCrewOutcome,
  GpsVisitMode,
  GpsVisitStatus,
} from '#/db/schema/gps/gps-geofence.schema'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { SalaryTerm } from './salary.types'
import type {
  AttendancePayrollBreakdown,
  AttendancePayrollDailySummary,
  AttendancePayrollDecisionRecord,
  AttendancePayrollFlag,
  AttendancePayrollItem,
  AttendancePayrollReviewStatus,
  FixedProrationSegment,
  HourlyBandKind,
  HourlyBandSegment,
  OverlappingManualSessionSummary,
} from './attendance-payroll.types'

/** Sessions shorter than 4 hours on a rest day still calculate full 130% (Option 1A) but flag for HR review. */
export const SHORT_REST_DAY_SECONDS = 4 * 3600
/** Two extra daytime hours (in seconds) allowed at normal 1.00x rate between 10:00 and 21:00. */
export const HOURLY_DAYTIME_ALLOWANCE_SECONDS = 2 * 3600
/** Fixed 20-minute GPS job paid allowance in seconds (once per job per day). */
export const GPS_JOB_ALLOWANCE_SECONDS = 20 * 60

export type PolicyPoint = {
  version: number
  effectiveFrom: string
  restDayClockInAllowed: boolean
  autoRestDayBonusEnabled: boolean
}

export type AttendanceSessionInput = {
  id: string
  workDate: string
  timezone: string
  startedAt: Date
  endedAt: Date | null
  autoClosedAt: Date | null
  reviewState: string
  gpsVisitId?: string | null
}

export type ApprovedLeaveRange = {
  kind: 'vacation' | 'sick_leave' | 'day_off'
  startDate: string
  endDate: string | null
}

export type EmploymentPeriodInput = {
  startDate: string
  endDate: string | null
}

export type GpsJobVisitPayrollInput = {
  visitId: string
  jobId: string
  jobTitle: string
  workDate: string
  timezone?: string
  confirmedEntryAt: Date
  confirmedExitAt: Date | null
  onSiteSeconds: number
  status: 'open' | 'completed' | 'uncertain' | 'conflict'
  mode?: GpsVisitMode
  visitStatus?: GpsVisitStatus
  crewOutcome?: GpsVisitCrewOutcome
  conflictReason?: string | null
  attendanceSessionId?: string | null
}

export type UtcInterval = {
  startMs: number
  endMs: number
}

/** Subtracts a set of UTC exclusion intervals from [startMs, endMs], returning non-overlapping remaining intervals and exact subtracted seconds. */
export function subtractIntervals(
  startMs: number,
  endMs: number,
  exclusions: readonly UtcInterval[],
): { remaining: UtcInterval[]; subtractedSeconds: number } {
  if (endMs <= startMs) return { remaining: [], subtractedSeconds: 0 }
  const relevant = exclusions
    .map((ex) => ({
      startMs: Math.max(startMs, ex.startMs),
      endMs: Math.min(endMs, ex.endMs),
    }))
    .filter((ex) => ex.endMs > ex.startMs)
    .sort((a, b) => a.startMs - b.startMs)
  if (relevant.length === 0) {
    return { remaining: [{ startMs, endMs }], subtractedSeconds: 0 }
  }
  const merged: UtcInterval[] = [{ ...relevant[0] }]
  for (let i = 1; i < relevant.length; i++) {
    const prev = merged[merged.length - 1]
    const curr = relevant[i]
    if (curr.startMs <= prev.endMs) {
      prev.endMs = Math.max(prev.endMs, curr.endMs)
    } else {
      merged.push({ ...curr })
    }
  }
  const remaining: UtcInterval[] = []
  let cursor = startMs
  let subtractedMs = 0
  for (const ex of merged) {
    if (ex.startMs > cursor) {
      remaining.push({ startMs: cursor, endMs: ex.startMs })
    }
    subtractedMs += ex.endMs - ex.startMs
    cursor = Math.max(cursor, ex.endMs)
  }
  if (cursor < endMs) {
    remaining.push({ startMs: cursor, endMs })
  }
  return {
    remaining,
    subtractedSeconds: Math.round(subtractedMs / 1000),
  }
}

/** Exact half-up integer tetri formula: (monthlySalaryMinor / scheduledWorkingDays) * 1.30. */
export function calculateFixedRestDayBonusMinor(
  monthlySalaryMinor: number,
  scheduledWorkingDays: number,
): number {
  if (monthlySalaryMinor <= 0 || scheduledWorkingDays <= 0) return 0
  const numerator = BigInt(monthlySalaryMinor) * 130n
  const denominator = BigInt(scheduledWorkingDays) * 100n
  return Number((numerator + denominator / 2n) / denominator)
}

/** Exact half-up integer tetri formula for prorated fixed salary: (monthlySalaryMinor * coveredWorkingDays) / scheduledWorkingDays. */
export function calculateProratedFixedMinor(
  monthlySalaryMinor: number,
  coveredWorkingDays: number,
  scheduledWorkingDays: number,
): number {
  if (
    monthlySalaryMinor <= 0 ||
    coveredWorkingDays <= 0 ||
    scheduledWorkingDays <= 0
  ) {
    return 0
  }
  if (coveredWorkingDays >= scheduledWorkingDays) return monthlySalaryMinor
  const numerator = BigInt(monthlySalaryMinor) * BigInt(coveredWorkingDays)
  const denominator = BigInt(scheduledWorkingDays)
  return Number((numerator + denominator / 2n) / denominator)
}

/** Exact half-up integer tetri formula for hourly earnings: (hourlyRateMinor * seconds * multiplierPercent) / 360000. */
export function calculateHourlySegmentMinor(
  hourlyRateMinor: number,
  seconds: number,
  multiplierPercent: number,
): number {
  if (hourlyRateMinor <= 0 || seconds <= 0 || multiplierPercent <= 0) return 0
  const numerator =
    BigInt(hourlyRateMinor) * BigInt(seconds) * BigInt(multiplierPercent)
  const denominator = 360000n
  return Number((numerator + denominator / 2n) / denominator)
}

/** Resolves effective employee rest-day switches on a company-local date from descending-ordered timeline. */
export function resolveRestDayPolicy(
  timeline: readonly PolicyPoint[],
  date: string,
) {
  for (const point of timeline) {
    if (point.effectiveFrom <= date) {
      return {
        restDayClockInAllowed: point.restDayClockInAllowed,
        autoRestDayBonusEnabled: point.autoRestDayBonusEnabled,
      }
    }
  }
  return {
    restDayClockInAllowed: true,
    autoRestDayBonusEnabled: false,
  }
}

export function resolveSalaryTermOnDate(
  terms: readonly SalaryTerm[],
  date: string,
): SalaryTerm | null {
  let winner: SalaryTerm | null = null
  for (const term of terms) {
    if (term.effectiveFrom > date) continue
    if (
      !winner ||
      term.effectiveFrom > winner.effectiveFrom ||
      (term.effectiveFrom === winner.effectiveFrom &&
        term.version > winner.version)
    ) {
      winner = term
    }
  }
  return winner
}

function isDateWithinEmployment(
  periods: readonly EmploymentPeriodInput[],
  date: string,
) {
  return periods.some(
    (period) =>
      period.startDate <= date &&
      (period.endDate === null || period.endDate >= date),
  )
}

function isDateCoveredByApprovedLeave(
  leaves: readonly ApprovedLeaveRange[],
  date: string,
) {
  return leaves.some(
    (leave) =>
      leave.startDate <= date &&
      (leave.endDate === null || leave.endDate >= date),
  )
}

function parseClockMinutes(clock: string) {
  const [hours, minutes] = clock.split(':').map(Number)
  return hours * 60 + minutes
}

function scheduledDurationSeconds(day: EmployeeScheduleDay): number {
  if (day.kind !== 'scheduled' || !day.hours) return 0
  const startMin = parseClockMinutes(day.hours.start)
  const endMin = parseClockMinutes(day.hours.end)
  return endMin > startMin ? (endMin - startMin) * 60 : 0
}

const partFormatters = new Map<string, Intl.DateTimeFormat>()
function getLocalFormatter(timezone: string) {
  let formatter = partFormatters.get(timezone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    partFormatters.set(timezone, formatter)
  }
  return formatter
}

export function getLocalParts(utcMs: number, timezone: string) {
  const parts = getLocalFormatter(timezone).formatToParts(new Date(utcMs))
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? '0')
  const year = get('year')
  const month = get('month')
  const day = get('day')
  const hour = get('hour') % 24
  const minute = get('minute')
  const second = get('second')
  const date = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return { year, month, day, hour, minute, second, date }
}

/** Converts a wall-clock local date + HH:MM:SS in the given IANA timezone to UTC epoch milliseconds. */
export function localDateTimeToUtcMs(
  date: string,
  hour: number,
  minute: number,
  second: number,
  timezone: string,
): number {
  const [year, month, day] = date.split('-').map(Number)
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second)
  let guess = targetAsUtc
  // Two-pass offset convergence handles both fixed-offset zones (Asia/Tbilisi) and DST transitions cleanly.
  for (let i = 0; i < 2; i++) {
    const actual = getLocalParts(guess, timezone)
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
    )
    const diff = targetAsUtc - actualAsUtc
    if (diff === 0) break
    guess += diff
  }
  return guess
}

function addDays(date: string, delta: number) {
  const dt = new Date(`${date}T12:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + delta)
  return dt.toISOString().slice(0, 10)
}

function hashSource(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function applyDecision(
  item: Omit<
    AttendancePayrollItem,
    'effectiveSeconds' | 'effectiveAmountMinor' | 'reviewStatus' | 'decision'
  >,
  decision: AttendancePayrollDecisionRecord | null,
): AttendancePayrollItem {
  const flags = [...item.flags]
  if (!decision) {
    const reviewStatus: AttendancePayrollReviewStatus =
      flags.length === 0 ? 'ready' : 'needs_review'
    return {
      ...item,
      flags,
      effectiveSeconds: item.calculatedSeconds,
      effectiveAmountMinor: item.calculatedAmountMinor,
      reviewStatus,
      decision: null,
    }
  }
  if (decision.sourceHash !== item.sourceHash) {
    if (!flags.includes('stale_override')) flags.push('stale_override')
    return {
      ...item,
      flags,
      effectiveSeconds: item.calculatedSeconds,
      effectiveAmountMinor: item.calculatedAmountMinor,
      reviewStatus: 'needs_review',
      decision,
    }
  }
  if (decision.action === 'voided') {
    return {
      ...item,
      flags,
      effectiveSeconds: 0,
      effectiveAmountMinor: 0,
      reviewStatus: 'voided',
      decision,
    }
  }
  if (decision.action === 'overridden') {
    return {
      ...item,
      flags,
      note: decision.note || item.note,
      effectiveSeconds: decision.overrideSeconds ?? item.calculatedSeconds,
      effectiveAmountMinor:
        decision.overrideAmountMinor ?? item.calculatedAmountMinor,
      reviewStatus: 'overridden',
      decision,
    }
  }
  return {
    ...item,
    flags,
    note: decision.note || item.note,
    effectiveSeconds: item.calculatedSeconds,
    effectiveAmountMinor: item.calculatedAmountMinor,
    reviewStatus: decision.action,
    decision,
  }
}

export type EvaluateMonthInput = {
  month: string
  today: string
  timezone: string
  employmentPeriods: readonly EmploymentPeriodInput[]
  employmentConfirmed: boolean
  salaryTerms: readonly SalaryTerm[]
  scheduleDays: readonly EmployeeScheduleDay[]
  approvedLeaves: readonly ApprovedLeaveRange[]
  restDayPolicyTimeline: readonly PolicyPoint[]
  sessions: readonly AttendanceSessionInput[]
  gpsVisits?: readonly GpsJobVisitPayrollInput[]
  decisionsByKey: ReadonlyMap<string, AttendancePayrollDecisionRecord>
}

export type EvaluateMonthResult = {
  scheduledWorkingDays: number
  hasMixedSalaryKinds: boolean
  fixedProrationComplete: boolean
  proratedFixedMinor: number
  firstHalfProratedFixedMinor: number
  fixedProrationSegments: FixedProrationSegment[]
  autoBonusMinor: number
  hourlyCalculatedMinor: number
  hourlyPayableSeconds: number
  firstHalfHourlyMinor: number
  firstHalfHourlySeconds: number
  breakdown: AttendancePayrollBreakdown
  dailySummaries: AttendancePayrollDailySummary[]
  gpsVisits: EmployeeGpsZoneVisit[]
  salaryNeedsReviewCount: number
  adjustmentsNeedsReviewCount: number
  items: AttendancePayrollItem[]
}

/** Splits one closed UTC interval at local 00:00, 10:00, and 21:00 boundaries within the earning month. */
export function splitIntervalByLocalBands(
  startMs: number,
  endMs: number,
  monthStartMs: number,
  nextMonthStartMs: number,
  timezone: string,
): { date: string; band: 'night' | 'daytime' | 'evening'; seconds: number }[] {
  const clampedStart = Math.max(startMs, monthStartMs)
  const clampedEnd = Math.min(endMs, nextMonthStartMs)
  if (clampedEnd <= clampedStart) return []

  const firstDate = getLocalParts(clampedStart, timezone).date
  const lastDate = getLocalParts(clampedEnd - 1, timezone).date
  const boundaries = new Set<number>([clampedStart, clampedEnd])

  let cursor = firstDate
  while (cursor <= lastDate) {
    for (const hour of [0, 10, 21]) {
      const boundary = localDateTimeToUtcMs(cursor, hour, 0, 0, timezone)
      if (boundary > clampedStart && boundary < clampedEnd)
        boundaries.add(boundary)
    }
    cursor = addDays(cursor, 1)
  }

  const sorted = [...boundaries].sort((a, b) => a - b)
  const slices: {
    date: string
    band: 'night' | 'daytime' | 'evening'
    seconds: number
  }[] = []
  for (let i = 0; i < sorted.length - 1; i++) {
    const sliceStart = sorted[i]
    const sliceEnd = sorted[i + 1]
    const seconds = Math.round((sliceEnd - sliceStart) / 1000)
    if (seconds <= 0) continue
    const local = getLocalParts(sliceStart, timezone)
    const band =
      local.hour < 10 ? 'night' : local.hour < 21 ? 'daytime' : 'evening'
    slices.push({ date: local.date, band, seconds })
  }
  return slices
}

/** Pure, deterministic monthly attendance-based payroll evaluator covering fixed rest-day bonuses, scheduled-day checks, hourly pay bands, and GPS job visits. */
export function evaluateAttendancePayrollMonth(
  input: EvaluateMonthInput,
): EvaluateMonthResult {
  const { start, end } = monthlyBounds(input.month)
  const nextMonthStartDate = addDays(end, 1)
  const monthStartMs = localDateTimeToUtcMs(start, 0, 0, 0, input.timezone)
  const nextMonthStartMs = localDateTimeToUtcMs(
    nextMonthStartDate,
    0,
    0,
    0,
    input.timezone,
  )

  const scheduleByDate = new Map(
    input.scheduleDays.map((day) => [day.date, day]),
  )
  const scheduledWorkingDays = input.scheduleDays.filter(
    (day) => day.kind === 'scheduled',
  ).length
  const scheduleHasGaps = input.scheduleDays.some(
    (day) => day.kind === 'unknown_history' || day.kind === 'unconfigured',
  )

  const fullMonthEmployed =
    input.employmentConfirmed &&
    input.employmentPeriods.length === 1 &&
    input.employmentPeriods[0].startDate <= start &&
    (input.employmentPeriods[0].endDate === null ||
      input.employmentPeriods[0].endDate >= end)

  const items: AttendancePayrollItem[] = []
  const validSessions = input.sessions.filter(
    (session) => session.reviewState !== 'rejected',
  )

  // Resolve the active salary term on each employed day so same-day superseded terms do not create false transitions.
  const employedDays = input.scheduleDays.filter((day) =>
    isDateWithinEmployment(input.employmentPeriods, day.date),
  )
  const resolvedDailyTerms = employedDays
    .map((day) => ({
      day,
      term: resolveSalaryTermOnDate(input.salaryTerms, day.date),
    }))
    .filter(
      (entry): entry is { day: EmployeeScheduleDay; term: SalaryTerm } =>
        entry.term !== null,
    )
  const hasFixed = resolvedDailyTerms.some(
    ({ term }) => term.kind === 'monthly',
  )
  const hasHourly = resolvedDailyTerms.some(
    ({ term }) => term.kind === 'hourly',
  )
  const hasMixedSalaryKinds = input.employmentConfirmed && hasFixed && hasHourly

  const fixedProrationSegments: FixedProrationSegment[] = []
  let proratedFixedMinor = 0
  let firstHalfProratedFixedMinor = 0
  let fixedProrationComplete = false

  if (hasMixedSalaryKinds) {
    const firstHalfCutoff = `${input.month}-15`
    const allTermsNet = resolvedDailyTerms.every(
      ({ term }) => term.amountBasis === 'net',
    )
    fixedProrationComplete =
      allTermsNet && scheduledWorkingDays > 0 && !scheduleHasGaps

    let current: {
      version: number
      startDate: string
      endDate: string
      monthlySalaryMinor: number
      coveredWorkingDays: number
      firstHalfCoveredWorkingDays: number
    } | null = null

    const flushSegment = () => {
      if (!current) return
      const amountMinor = fixedProrationComplete
        ? calculateProratedFixedMinor(
            current.monthlySalaryMinor,
            current.coveredWorkingDays,
            scheduledWorkingDays,
          )
        : 0
      const firstHalfAmountMinor = fixedProrationComplete
        ? Math.min(
            amountMinor,
            calculateProratedFixedMinor(
              current.monthlySalaryMinor,
              current.firstHalfCoveredWorkingDays,
              scheduledWorkingDays,
            ),
          )
        : 0
      fixedProrationSegments.push({
        ...current,
        totalWorkingDays: scheduledWorkingDays,
        amountMinor,
        firstHalfAmountMinor,
      })
      proratedFixedMinor += amountMinor
      firstHalfProratedFixedMinor += firstHalfAmountMinor
      current = null
    }

    for (const { day, term } of resolvedDailyTerms) {
      if (term.kind !== 'monthly') {
        flushSegment()
        continue
      }
      if (!current || current.version !== term.version) {
        flushSegment()
        current = {
          version: term.version,
          startDate: day.date,
          endDate: day.date,
          monthlySalaryMinor: term.amountMinor,
          coveredWorkingDays: 0,
          firstHalfCoveredWorkingDays: 0,
        }
      } else {
        current.endDate = day.date
      }
      if (day.kind === 'scheduled') {
        current.coveredWorkingDays += 1
        if (day.date <= firstHalfCutoff) {
          current.firstHalfCoveredWorkingDays += 1
        }
      }
    }
    flushSegment()
  }

  // 1. Fixed monthly salary evaluation: missing scheduled days + rest-day bonuses.
  if (hasFixed && input.employmentConfirmed) {
    const fixedTermsInMonth = input.scheduleDays
      .filter((day) =>
        isDateWithinEmployment(input.employmentPeriods, day.date),
      )
      .map((day) => resolveSalaryTermOnDate(input.salaryTerms, day.date))
      .filter((term): term is SalaryTerm => term?.kind === 'monthly')
    const singleFixedRate =
      fixedTermsInMonth.length > 0 &&
      fixedTermsInMonth.every(
        (term) => term.amountMinor === fixedTermsInMonth[0].amountMinor,
      )

    for (const day of input.scheduleDays) {
      if (!isDateWithinEmployment(input.employmentPeriods, day.date)) continue
      const termOnDay = resolveSalaryTermOnDate(input.salaryTerms, day.date)
      if (!termOnDay || termOnDay.kind !== 'monthly') continue

      const daySessions = validSessions.filter(
        (session) => session.workDate === day.date,
      )

      if (day.kind === 'scheduled') {
        // Flag missing attendance on past scheduled days without approved leave (no auto deduction).
        if (
          day.date < input.today &&
          !isDateCoveredByApprovedLeave(input.approvedLeaves, day.date) &&
          daySessions.length === 0
        ) {
          const itemKey = `missing_scheduled_day:${day.date}`
          const sourceHash = hashSource({
            kind: 'missing_scheduled_day',
            date: day.date,
            schedule: day.hours,
          })
          items.push(
            applyDecision(
              {
                itemKey,
                itemKind: 'missing_scheduled_day',
                date: day.date,
                title: `გამოუცხადებელი სამუშაო დღე (${day.date})`,
                note: `დაგეგმილ სამუშაო დღეს (${day.date}) დასწრება არ დაფიქსირდა`,
                sourceHash,
                calculatedSeconds: 0,
                calculatedAmountMinor: 0,
                flags: ['missing_scheduled_attendance'],
                stage: 'salary',
                formula: {},
              },
              input.decisionsByKey.get(itemKey) ?? null,
            ),
          )
        } else if (
          daySessions.some(
            (session) =>
              session.endedAt === null || session.autoClosedAt !== null,
          )
        ) {
          const itemKey = `missing_scheduled_day:${day.date}`
          const sourceHash = hashSource({
            kind: 'incomplete_scheduled_day',
            date: day.date,
            sessions: daySessions.map((s) => ({
              id: s.id,
              startedAt: s.startedAt.toISOString(),
              endedAt: s.endedAt?.toISOString() ?? null,
              autoClosedAt: s.autoClosedAt?.toISOString() ?? null,
            })),
          })
          items.push(
            applyDecision(
              {
                itemKey,
                itemKind: 'missing_scheduled_day',
                date: day.date,
                title: `დაუსრულებელი დასწრება (${day.date})`,
                note: `სამუშაო დღის (${day.date}) დასწრება ღიაა ან ავტომატურად დაიხურა`,
                sourceHash,
                calculatedSeconds: daySessions.reduce(
                  (sum, s) =>
                    s.endedAt
                      ? sum +
                        Math.max(
                          0,
                          Math.round(
                            (s.endedAt.getTime() - s.startedAt.getTime()) /
                              1000,
                          ),
                        )
                      : sum,
                  0,
                ),
                calculatedAmountMinor: 0,
                flags: ['incomplete_attendance'],
                stage: 'salary',
                formula: { sessionIds: daySessions.map((s) => s.id) },
              },
              input.decisionsByKey.get(itemKey) ?? null,
            ),
          )
        }
      } else if (day.kind === 'day_off') {
        const policy = resolveRestDayPolicy(
          input.restDayPolicyTimeline,
          day.date,
        )
        if (!policy.autoRestDayBonusEnabled || daySessions.length === 0)
          continue

        const flags: AttendancePayrollFlag[] = []
        const hasIncomplete = daySessions.some(
          (session) =>
            session.endedAt === null || session.autoClosedAt !== null,
        )
        if (hasIncomplete) flags.push('incomplete_attendance')

        const closedSeconds = daySessions.reduce((sum, session) => {
          if (!session.endedAt) return sum
          return (
            sum +
            Math.max(
              0,
              Math.round(
                (session.endedAt.getTime() - session.startedAt.getTime()) /
                  1000,
              ),
            )
          )
        }, 0)

        if (closedSeconds === 0 && !hasIncomplete) continue

        if (closedSeconds > 0 && closedSeconds < SHORT_REST_DAY_SECONDS) {
          flags.push('short_rest_day_session')
        }

        const divisorIssue =
          scheduleHasGaps ||
          scheduledWorkingDays <= 0 ||
          !fullMonthEmployed ||
          !singleFixedRate
        if (divisorIssue) flags.push('divisor_needs_review')

        const calculatedAmountMinor =
          scheduledWorkingDays > 0
            ? calculateFixedRestDayBonusMinor(
                termOnDay.amountMinor,
                scheduledWorkingDays,
              )
            : 0

        const itemKey = `fixed_rest_day_bonus:${day.date}`
        const sourceHash = hashSource({
          kind: 'fixed_rest_day_bonus',
          date: day.date,
          monthlySalaryMinor: termOnDay.amountMinor,
          scheduledWorkingDays,
          autoRestDayBonusEnabled: true,
          sessions: daySessions.map((s) => ({
            id: s.id,
            startedAt: s.startedAt.toISOString(),
            endedAt: s.endedAt?.toISOString() ?? null,
            autoClosedAt: s.autoClosedAt?.toISOString() ?? null,
          })),
        })

        items.push(
          applyDecision(
            {
              itemKey,
              itemKind: 'fixed_rest_day_bonus',
              date: day.date,
              title: `დასვენების დღის ბონუსი (${day.date})`,
              note: `დასვენების დღეს მუშაობის ბონუსი (${day.date})`,
              sourceHash,
              calculatedSeconds: closedSeconds,
              calculatedAmountMinor,
              flags,
              stage: 'adjustments',
              formula: {
                monthlySalaryMinor: termOnDay.amountMinor,
                workingDays: scheduledWorkingDays,
                multiplierPercent: 130,
                sessionIds: daySessions.map((s) => s.id),
              },
            },
            input.decisionsByKey.get(itemKey) ?? null,
          ),
        )
      }
    }
  }

  // 2. Hourly salary evaluation: GPS job visits (highest priority) + ordinary hourly time bands & rest days.
  let firstHalfHourlyMinor = 0
  let firstHalfHourlySeconds = 0
  const sortedGpsVisits = [...(input.gpsVisits ?? [])].sort(
    (a, b) =>
      a.confirmedEntryAt.getTime() - b.confirmedEntryAt.getTime() ||
      a.visitId.localeCompare(b.visitId),
  )
  const itemByVisitId = new Map<string, AttendancePayrollItem>()
  const hourlyProcessedDates = new Set<string>()

  if (hasHourly && input.employmentConfirmed) {
    const gpsSessionIds = new Set<string>()
    for (const visit of sortedGpsVisits) {
      if (visit.attendanceSessionId)
        gpsSessionIds.add(visit.attendanceSessionId)
    }
    const ordinarySessions = validSessions.filter(
      (session) =>
        !gpsSessionIds.has(session.id) && !(session.gpsVisitId ?? null),
    )
    const gpsAllowanceGranted = new Set<string>() // key: `${jobId}:${workDate}`
    const countedConflictExclusions: UtcInterval[] = []

    // 2a. GPS job visits (precedence #1: 1.30x + 20 minutes once per job per day).
    for (const visit of sortedGpsVisits) {
      const termOnDay = resolveSalaryTermOnDate(
        input.salaryTerms,
        visit.workDate,
      )
      if (!termOnDay || termOnDay.kind !== 'hourly') continue
      if (visit.workDate < start || visit.workDate > end) continue

      const allowanceKey = `${visit.jobId}:${visit.workDate}`
      const grantAllowance =
        visit.status === 'completed' && !gpsAllowanceGranted.has(allowanceKey)
      if (grantAllowance) gpsAllowanceGranted.add(allowanceKey)
      const allowanceSeconds = grantAllowance ? GPS_JOB_ALLOWANCE_SECONDS : 0
      const payableSeconds =
        visit.status === 'completed'
          ? visit.onSiteSeconds + allowanceSeconds
          : visit.onSiteSeconds
      const calculatedAmountMinor = calculateHourlySegmentMinor(
        termOnDay.amountMinor,
        payableSeconds,
        130,
      )

      const flags: AttendancePayrollFlag[] = []
      if (visit.status === 'conflict') flags.push('gps_conflict_manual_punch')
      else if (visit.status === 'uncertain' || visit.status === 'open')
        flags.push('gps_uncertain_visit')

      const itemKind =
        visit.status === 'conflict' ? 'gps_conflict' : 'gps_job_earning'
      const itemKey = `${itemKind}:${visit.visitId}`

      const overlappingSessions: OverlappingManualSessionSummary[] = []
      let overlapSeconds = 0
      if (visit.status === 'conflict') {
        const visitStartMs = visit.confirmedEntryAt.getTime()
        const visitEndMs = visit.confirmedExitAt?.getTime() ?? null
        const closedManualIntervals: UtcInterval[] = []
        for (const s of ordinarySessions) {
          const sStart = s.startedAt.getTime()
          const sEnd = s.endedAt?.getTime() ?? null
          if (sEnd !== null && visitEndMs !== null) {
            const ovMs =
              Math.min(sEnd, visitEndMs) - Math.max(sStart, visitStartMs)
            if (ovMs > 0) {
              closedManualIntervals.push({ startMs: sStart, endMs: sEnd })
              overlappingSessions.push({
                id: s.id,
                workDate: s.workDate,
                startedAt: s.startedAt.toISOString(),
                endedAt: s.endedAt!.toISOString(),
                overlapSeconds: Math.round(ovMs / 1000),
              })
            }
          } else if (sEnd === null) {
            const compareMs = visitEndMs ?? visitStartMs
            if (sStart <= compareMs && compareMs - sStart <= 48 * 3600 * 1000) {
              const ovSeconds =
                visitEndMs !== null
                  ? Math.max(
                      0,
                      Math.round(
                        (visitEndMs - Math.max(sStart, visitStartMs)) / 1000,
                      ),
                    )
                  : 0
              overlappingSessions.push({
                id: s.id,
                workDate: s.workDate,
                startedAt: s.startedAt.toISOString(),
                endedAt: null,
                overlapSeconds: ovSeconds,
              })
            }
          } else if (
            visitEndMs === null &&
            sStart <= visitStartMs &&
            sEnd >= visitStartMs
          ) {
            overlappingSessions.push({
              id: s.id,
              workDate: s.workDate,
              startedAt: s.startedAt.toISOString(),
              endedAt: s.endedAt!.toISOString(),
              overlapSeconds: 0,
            })
          }
        }
        if (
          visitEndMs !== null &&
          visitEndMs > visitStartMs &&
          closedManualIntervals.length > 0
        ) {
          overlapSeconds = subtractIntervals(
            visitStartMs,
            visitEndMs,
            closedManualIntervals,
          ).subtractedSeconds
        }
      }

      const sourceHash = hashSource({
        kind: itemKind,
        visitId: visit.visitId,
        jobId: visit.jobId,
        workDate: visit.workDate,
        onSiteSeconds: visit.onSiteSeconds,
        ...(itemKind === 'gps_conflict'
          ? {
              confirmedEntryAt: visit.confirmedEntryAt.toISOString(),
              confirmedExitAt: visit.confirmedExitAt?.toISOString() ?? null,
            }
          : {}),
        allowanceSeconds,
        status: visit.status,
        rateMinor: termOnDay.amountMinor,
      })

      const decided = applyDecision(
        {
          itemKey,
          itemKind,
          date: visit.workDate,
          title:
            visit.status === 'conflict'
              ? `GPS დასწრების კონფლიქტი · ${visit.jobTitle} (${visit.workDate})`
              : `GPS სამუშაო · ${visit.jobTitle} (${visit.workDate})`,
          note:
            visit.status === 'conflict'
              ? visit.conflictReason ||
                `GPS ვიზიტი დაემთხვა ხელით დასწრებას (${visit.jobTitle})`
              : `GPS ობიექტზე მუშაობა (${visit.jobTitle}, ${visit.workDate})`,
          sourceHash,
          calculatedSeconds: payableSeconds,
          calculatedAmountMinor,
          flags,
          stage: 'salary',
          formula: {
            hourlyRateMinor: termOnDay.amountMinor,
            multiplierPercent: 130,
            allowanceMinutes: allowanceSeconds / 60,
            jobId: visit.jobId,
            jobTitle: visit.jobTitle,
            visitId: visit.visitId,
            confirmedEntryAt: visit.confirmedEntryAt.toISOString(),
            confirmedExitAt: visit.confirmedExitAt?.toISOString() ?? null,
            onSiteSeconds: visit.onSiteSeconds,
            ...(visit.status === 'conflict'
              ? {
                  overlapSeconds,
                  overlappingSessions,
                }
              : {}),
            sessionIds: visit.attendanceSessionId
              ? [visit.attendanceSessionId]
              : [],
          },
        },
        input.decisionsByKey.get(itemKey) ?? null,
      )

      // Unreviewed GPS conflicts stay out of worked/earned totals until HR decides, preventing double counting against the overlapping manual session.
      if (
        itemKind === 'gps_conflict' &&
        decided.reviewStatus === 'needs_review'
      ) {
        decided.effectiveSeconds = 0
        decided.effectiveAmountMinor = 0
      }

      // When HR counts a GPS conflict visit, carve its confirmed UTC interval out of overlapping manual sessions so overlapping hours are priced once at GPS rate.
      if (
        itemKind === 'gps_conflict' &&
        (decided.reviewStatus === 'approved' ||
          (decided.reviewStatus === 'overridden' &&
            ((decided.effectiveSeconds ?? 0) > 0 ||
              (decided.effectiveAmountMinor ?? 0) > 0))) &&
        visit.confirmedExitAt !== null &&
        visit.confirmedExitAt.getTime() > visit.confirmedEntryAt.getTime()
      ) {
        countedConflictExclusions.push({
          startMs: visit.confirmedEntryAt.getTime(),
          endMs: visit.confirmedExitAt.getTime(),
        })
      }

      itemByVisitId.set(visit.visitId, decided)
      items.push(decided)

      if (
        decided.reviewStatus !== 'voided' &&
        !(
          itemKind === 'gps_conflict' && decided.reviewStatus === 'needs_review'
        ) &&
        visit.workDate <= `${input.month}-15`
      ) {
        firstHalfHourlyMinor += decided.effectiveAmountMinor ?? 0
        firstHalfHourlySeconds += decided.effectiveSeconds ?? 0
      }
    }

    // 2b. Ordinary hourly sessions (excluding sessions owned by GPS visits and subtracting HR-approved GPS conflict overlaps so seconds are counted once).
    type DayBucket = {
      slices: {
        band: 'night' | 'daytime' | 'evening'
        seconds: number
        sessionId: string
      }[]
      incompleteSessionIds: string[]
      allSessionIds: Set<string>
      carvedGpsSeconds: number
    }
    const buckets = new Map<string, DayBucket>()
    const ensureBucket = (date: string) => {
      let bucket = buckets.get(date)
      if (!bucket) {
        bucket = {
          slices: [],
          incompleteSessionIds: [],
          allSessionIds: new Set(),
          carvedGpsSeconds: 0,
        }
        buckets.set(date, bucket)
      }
      return bucket
    }

    for (const session of ordinarySessions) {
      const isIncomplete =
        session.endedAt === null || session.autoClosedAt !== null
      if (
        isIncomplete &&
        session.workDate >= start &&
        session.workDate <= end
      ) {
        const bucket = ensureBucket(session.workDate)
        if (!bucket.incompleteSessionIds.includes(session.id)) {
          bucket.incompleteSessionIds.push(session.id)
        }
        bucket.allSessionIds.add(session.id)
      }
      if (session.endedAt === null) continue
      const startMs = session.startedAt.getTime()
      const endMs = session.endedAt.getTime()
      const rawSlices = splitIntervalByLocalBands(
        startMs,
        endMs,
        monthStartMs,
        nextMonthStartMs,
        input.timezone,
      )
      const slices =
        countedConflictExclusions.length > 0
          ? subtractIntervals(
              startMs,
              endMs,
              countedConflictExclusions,
            ).remaining.flatMap((interval) =>
              splitIntervalByLocalBands(
                interval.startMs,
                interval.endMs,
                monthStartMs,
                nextMonthStartMs,
                input.timezone,
              ),
            )
          : rawSlices

      if (countedConflictExclusions.length > 0) {
        const rawByDate = new Map<string, number>()
        const keptByDate = new Map<string, number>()
        for (const s of rawSlices) {
          rawByDate.set(s.date, (rawByDate.get(s.date) ?? 0) + s.seconds)
        }
        for (const s of slices) {
          keptByDate.set(s.date, (keptByDate.get(s.date) ?? 0) + s.seconds)
        }
        for (const [date, rawSec] of rawByDate) {
          const carved = Math.max(0, rawSec - (keptByDate.get(date) ?? 0))
          if (carved > 0) {
            const bucket = ensureBucket(date)
            bucket.carvedGpsSeconds += carved
            bucket.allSessionIds.add(session.id)
          }
        }
      }

      for (const slice of slices) {
        const bucket = ensureBucket(slice.date)
        bucket.slices.push({
          band: slice.band,
          seconds: slice.seconds,
          sessionId: session.id,
        })
        if (isIncomplete && !bucket.incompleteSessionIds.includes(session.id)) {
          bucket.incompleteSessionIds.push(session.id)
        }
        bucket.allSessionIds.add(session.id)
      }
    }

    const sortedDates = [...buckets.keys()].sort()
    for (const date of sortedDates) {
      const bucket = buckets.get(date)!
      if (!isDateWithinEmployment(input.employmentPeriods, date)) continue
      const termOnDay = resolveSalaryTermOnDate(input.salaryTerms, date)
      if (!termOnDay || termOnDay.kind !== 'hourly') continue
      hourlyProcessedDates.add(date)

      const daySchedule = scheduleByDate.get(date)
      const flags: AttendancePayrollFlag[] = []
      if (bucket.incompleteSessionIds.length > 0)
        flags.push('incomplete_attendance')
      if (
        !daySchedule ||
        daySchedule.kind === 'unknown_history' ||
        daySchedule.kind === 'unconfigured'
      ) {
        flags.push('schedule_unknown')
      }

      const segments: HourlyBandSegment[] = []
      if (daySchedule?.kind === 'day_off') {
        // Non-stacking rest-day rule: single 1.30x multiplier for all rest-day hours.
        const totalSeconds = bucket.slices.reduce(
          (sum, slice) => sum + slice.seconds,
          0,
        )
        if (totalSeconds > 0) {
          segments.push({
            date,
            band: 'rest_day',
            multiplierPercent: 130,
            rateMinor: termOnDay.amountMinor,
            seconds: totalSeconds,
            amountMinor: calculateHourlySegmentMinor(
              termOnDay.amountMinor,
              totalSeconds,
              130,
            ),
            sessionIds: [...bucket.allSessionIds],
          })
        }
      } else {
        const daytimeTotal = bucket.slices
          .filter((slice) => slice.band === 'daytime')
          .reduce((sum, slice) => sum + slice.seconds, 0)
        const eveningTotal = bucket.slices
          .filter((slice) => slice.band === 'evening')
          .reduce((sum, slice) => sum + slice.seconds, 0)
        const nightTotal = bucket.slices
          .filter((slice) => slice.band === 'night')
          .reduce((sum, slice) => sum + slice.seconds, 0)

        const allowance =
          (daySchedule ? scheduledDurationSeconds(daySchedule) : 0) +
          HOURLY_DAYTIME_ALLOWANCE_SECONDS
        const normalDaytime =
          daySchedule?.kind === 'scheduled'
            ? Math.min(daytimeTotal, allowance)
            : daytimeTotal
        const excessDaytime =
          daySchedule?.kind === 'scheduled'
            ? Math.max(0, daytimeTotal - allowance)
            : 0

        if (excessDaytime > 0) flags.push('excess_daytime_hours')

        const pushBand = (
          band: HourlyBandKind,
          seconds: number,
          multiplierPercent: number,
        ) => {
          if (seconds <= 0) return
          segments.push({
            date,
            band,
            multiplierPercent,
            rateMinor: termOnDay.amountMinor,
            seconds,
            amountMinor: calculateHourlySegmentMinor(
              termOnDay.amountMinor,
              seconds,
              multiplierPercent,
            ),
            sessionIds: [...bucket.allSessionIds],
          })
        }

        pushBand('daytime', normalDaytime, 100)
        pushBand('daytime_excess', excessDaytime, 100)
        pushBand('evening', eveningTotal, 110)
        pushBand('night', nightTotal, 130)
      }

      const totalSeconds = segments.reduce((sum, seg) => sum + seg.seconds, 0)
      const totalAmountMinor = segments.reduce(
        (sum, seg) => sum + seg.amountMinor,
        0,
      )
      if (totalSeconds === 0 && flags.length === 0) continue

      const itemKey = `hourly_earning:${date}`
      const sourceHash = hashSource({
        kind: 'hourly_earning',
        date,
        rateMinor: termOnDay.amountMinor,
        scheduleKind: daySchedule?.kind ?? 'unknown',
        scheduleHours: daySchedule?.hours ?? null,
        segments: segments.map((s) => ({
          band: s.band,
          seconds: s.seconds,
          multiplierPercent: s.multiplierPercent,
        })),
        ...(bucket.carvedGpsSeconds > 0
          ? { carvedGpsSeconds: bucket.carvedGpsSeconds }
          : {}),
        incompleteSessionIds: bucket.incompleteSessionIds,
      })

      const decided = applyDecision(
        {
          itemKey,
          itemKind: 'hourly_earning',
          date,
          title:
            daySchedule?.kind === 'day_off'
              ? `საათობრივი ანაზღაურება · დასვენების დღე (${date})`
              : `საათობრივი ანაზღაურება (${date})`,
          note:
            daySchedule?.kind === 'day_off'
              ? `დასვენების დღის საათობრივი მუშაობა +30% (${date})`
              : `საათობრივი დარიცხვა (${date})`,
          sourceHash,
          calculatedSeconds: totalSeconds,
          calculatedAmountMinor: totalAmountMinor,
          flags,
          stage: 'salary',
          formula: {
            hourlyRateMinor: termOnDay.amountMinor,
            ...(bucket.carvedGpsSeconds > 0
              ? { carvedGpsSeconds: bucket.carvedGpsSeconds }
              : {}),
            sessionIds: [...bucket.allSessionIds],
            segments,
          },
        },
        input.decisionsByKey.get(itemKey) ?? null,
      )
      items.push(decided)

      if (decided.reviewStatus !== 'voided' && date <= `${input.month}-15`) {
        firstHalfHourlyMinor += decided.effectiveAmountMinor ?? 0
        firstHalfHourlySeconds += decided.effectiveSeconds ?? 0
      }
    }
  }

  let autoBonusMinor = 0
  let hourlyCalculatedMinor = 0
  let hourlyPayableSeconds = 0
  let salaryNeedsReviewCount = 0
  let adjustmentsNeedsReviewCount = 0

  let standardSeconds = 0
  let hourlyStandardMinor = 0
  let eveningSeconds = 0
  let eveningAmountMinor = 0
  let nightSeconds = 0
  let nightAmountMinor = 0
  let restDaySeconds = 0
  let hourlyRestDayMinor = 0
  let gpsSeconds = 0
  let gpsAmountMinor = 0
  let pendingGpsSeconds = 0

  const hourlyEarningDates = new Set<string>()
  const gpsOwnedSessionIds = new Set<string>()
  const workedByDate = new Map<string, number>()
  const addWorkedOnDate = (date: string, seconds: number) => {
    if (seconds <= 0) return
    workedByDate.set(date, (workedByDate.get(date) ?? 0) + seconds)
  }

  const dailyMap = new Map<string, AttendancePayrollDailySummary>()
  const ensureDaily = (date: string): AttendancePayrollDailySummary => {
    let entry = dailyMap.get(date)
    if (!entry) {
      const daySchedule = scheduleByDate.get(date)
      const termOnDate = resolveSalaryTermOnDate(input.salaryTerms, date)
      entry = {
        date,
        salaryKind: termOnDate?.kind ?? null,
        scheduleKind: daySchedule?.kind ?? 'unconfigured',
        employed:
          !input.employmentConfirmed ||
          isDateWithinEmployment(input.employmentPeriods, date),
        scheduledSeconds: daySchedule
          ? scheduledDurationSeconds(daySchedule)
          : 0,
        fulfilledShift: false,
        standardSeconds: 0,
        standardAmountMinor: 0,
        eveningSeconds: 0,
        eveningAmountMinor: 0,
        nightSeconds: 0,
        nightAmountMinor: 0,
        restDaySeconds: 0,
        restDayAmountMinor: 0,
        gpsSeconds: 0,
        gpsAmountMinor: 0,
        pendingGpsSeconds: 0,
        gpsVisits: [],
        totalWorkedSeconds: 0,
        earnedMinor: 0,
        autoBonusMinor: 0,
        hourlyEarnedMinor: 0,
        needsReviewCount: 0,
        itemCount: 0,
        hasMissingAttendance: false,
        hasGps: false,
      }
      dailyMap.set(date, entry)
    }
    return entry
  }

  for (let date = start; date <= end; date = addDays(date, 1)) {
    ensureDaily(date)
  }

  for (const item of items) {
    const dayEntry =
      item.date >= start && item.date <= end ? ensureDaily(item.date) : null
    if (dayEntry) {
      dayEntry.itemCount += 1
      if (item.itemKind === 'missing_scheduled_day') {
        dayEntry.hasMissingAttendance = true
      }
      if (item.reviewStatus === 'needs_review') {
        dayEntry.needsReviewCount += 1
      }
    }
    if (item.itemKind === 'hourly_earning') {
      hourlyEarningDates.add(item.date)
    }
    if (
      item.itemKind === 'gps_job_earning' ||
      item.itemKind === 'gps_conflict'
    ) {
      for (const id of item.formula.sessionIds ?? []) gpsOwnedSessionIds.add(id)
    }
    if (item.reviewStatus === 'needs_review') {
      if (item.stage === 'adjustments') adjustmentsNeedsReviewCount++
      else salaryNeedsReviewCount++
    }
    if (item.reviewStatus === 'voided') continue
    if (item.itemKind === 'fixed_rest_day_bonus') {
      const bonus = item.effectiveAmountMinor ?? 0
      autoBonusMinor += bonus
      if (dayEntry) {
        dayEntry.autoBonusMinor += bonus
        dayEntry.restDayAmountMinor += bonus
        dayEntry.earnedMinor += bonus
      }
    } else if (item.itemKind === 'hourly_earning') {
      const effectiveAmount = item.effectiveAmountMinor ?? 0
      hourlyCalculatedMinor += effectiveAmount
      hourlyPayableSeconds += item.effectiveSeconds ?? 0
      if (dayEntry) {
        dayEntry.hourlyEarnedMinor += effectiveAmount
        dayEntry.earnedMinor += effectiveAmount
      }
      let daySegSeconds = 0
      for (const seg of item.formula.segments ?? []) {
        daySegSeconds += seg.seconds
        if (seg.band === 'daytime' || seg.band === 'daytime_excess') {
          standardSeconds += seg.seconds
          hourlyStandardMinor += seg.amountMinor
          if (dayEntry) {
            dayEntry.standardSeconds += seg.seconds
            dayEntry.standardAmountMinor += seg.amountMinor
          }
        } else if (seg.band === 'evening') {
          eveningSeconds += seg.seconds
          eveningAmountMinor += seg.amountMinor
          if (dayEntry) {
            dayEntry.eveningSeconds += seg.seconds
            dayEntry.eveningAmountMinor += seg.amountMinor
          }
        } else if (seg.band === 'night') {
          nightSeconds += seg.seconds
          nightAmountMinor += seg.amountMinor
          if (dayEntry) {
            dayEntry.nightSeconds += seg.seconds
            dayEntry.nightAmountMinor += seg.amountMinor
          }
        } else if (seg.band === 'rest_day') {
          restDaySeconds += seg.seconds
          hourlyRestDayMinor += seg.amountMinor
          if (dayEntry) {
            dayEntry.restDaySeconds += seg.seconds
            dayEntry.restDayAmountMinor += seg.amountMinor
          }
        }
      }
      addWorkedOnDate(item.date, daySegSeconds || (item.effectiveSeconds ?? 0))
    } else if (
      item.itemKind === 'gps_job_earning' ||
      item.itemKind === 'gps_conflict'
    ) {
      if (
        item.itemKind === 'gps_conflict' &&
        item.reviewStatus === 'needs_review'
      ) {
        const pendingSec = item.calculatedSeconds ?? 0
        pendingGpsSeconds += pendingSec
        if (dayEntry) {
          dayEntry.hasGps = true
          dayEntry.pendingGpsSeconds =
            (dayEntry.pendingGpsSeconds ?? 0) + pendingSec
        }
        continue
      }
      const effectiveAmount = item.effectiveAmountMinor ?? 0
      const effectiveSeconds = item.effectiveSeconds ?? 0
      hourlyCalculatedMinor += effectiveAmount
      hourlyPayableSeconds += effectiveSeconds
      gpsSeconds += effectiveSeconds
      gpsAmountMinor += effectiveAmount
      addWorkedOnDate(item.date, effectiveSeconds)
      if (dayEntry) {
        dayEntry.hasGps = true
        dayEntry.gpsSeconds += effectiveSeconds
        dayEntry.gpsAmountMinor += effectiveAmount
        dayEntry.hourlyEarnedMinor += effectiveAmount
        dayEntry.earnedMinor += effectiveAmount
      }
    }
  }

  const gpsVisitsSummary: EmployeeGpsZoneVisit[] = []
  for (const visit of sortedGpsVisits) {
    if (visit.workDate < start || visit.workDate > end) continue
    const matchedItem = itemByVisitId.get(visit.visitId)
    const entry: EmployeeGpsZoneVisit = {
      visitId: visit.visitId,
      jobId: visit.jobId,
      jobTitle: visit.jobTitle,
      workDate: visit.workDate,
      timezone: visit.timezone ?? input.timezone,
      confirmedEntryAt: visit.confirmedEntryAt.toISOString(),
      confirmedExitAt: visit.confirmedExitAt?.toISOString() ?? null,
      onSiteSeconds: visit.onSiteSeconds,
      mode: visit.mode ?? 'automatic',
      visitStatus:
        visit.visitStatus ??
        (visit.status === 'open'
          ? 'open'
          : visit.status === 'uncertain'
            ? 'uncertain'
            : 'completed'),
      crewOutcome:
        visit.crewOutcome ??
        (visit.status === 'conflict'
          ? 'conflict_open_session'
          : visit.status === 'open'
            ? 'clocked_in'
            : 'completed'),
      conflictReason: visit.conflictReason ?? null,
      attendanceSessionId: visit.attendanceSessionId ?? null,
      payrollReviewStatus: matchedItem?.reviewStatus ?? null,
      payrollAmountMinor: matchedItem
        ? matchedItem.itemKind === 'gps_conflict' &&
          matchedItem.reviewStatus === 'needs_review'
          ? matchedItem.calculatedAmountMinor
          : matchedItem.effectiveAmountMinor
        : null,
    }
    gpsVisitsSummary.push(entry)
    const dayEntry = ensureDaily(visit.workDate)
    dayEntry.hasGps = true
    if (!dayEntry.gpsVisits) dayEntry.gpsVisits = []
    dayEntry.gpsVisits.push(entry)
  }

  // Split closed ordinary sessions on non-hourly dates (fixed monthly or unconfigured) across local bands.
  for (const session of validSessions) {
    if (session.endedAt === null) continue
    if (gpsOwnedSessionIds.has(session.id)) continue
    const slices = splitIntervalByLocalBands(
      session.startedAt.getTime(),
      session.endedAt.getTime(),
      monthStartMs,
      nextMonthStartMs,
      input.timezone,
    )
    for (const slice of slices) {
      if (
        hourlyEarningDates.has(slice.date) ||
        hourlyProcessedDates.has(slice.date)
      )
        continue
      if (
        input.employmentConfirmed &&
        !isDateWithinEmployment(input.employmentPeriods, slice.date)
      ) {
        continue
      }
      addWorkedOnDate(slice.date, slice.seconds)
      const daySchedule = scheduleByDate.get(slice.date)
      const dayEntry =
        slice.date >= start && slice.date <= end
          ? ensureDaily(slice.date)
          : null
      if (daySchedule?.kind === 'day_off') {
        restDaySeconds += slice.seconds
        if (dayEntry) dayEntry.restDaySeconds += slice.seconds
      } else if (slice.band === 'daytime') {
        standardSeconds += slice.seconds
        if (dayEntry) dayEntry.standardSeconds += slice.seconds
      } else if (slice.band === 'evening') {
        eveningSeconds += slice.seconds
        if (dayEntry) dayEntry.eveningSeconds += slice.seconds
      } else {
        nightSeconds += slice.seconds
        if (dayEntry) dayEntry.nightSeconds += slice.seconds
      }
    }
  }

  let fulfilledShiftDays = 0
  let scheduledShiftDays = 0
  let scheduledShiftSeconds = 0
  for (const day of input.scheduleDays) {
    if (
      input.employmentConfirmed &&
      !isDateWithinEmployment(input.employmentPeriods, day.date)
    ) {
      continue
    }
    if (day.kind !== 'scheduled') continue
    const expected = scheduledDurationSeconds(day)
    if (expected <= 0) continue
    scheduledShiftDays += 1
    scheduledShiftSeconds += expected
    if ((workedByDate.get(day.date) ?? 0) >= expected) {
      fulfilledShiftDays += 1
      const entry = dailyMap.get(day.date)
      if (entry) entry.fulfilledShift = true
    }
  }

  const dailySummaries = [...dailyMap.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => ({
      ...day,
      totalWorkedSeconds:
        day.standardSeconds +
        day.eveningSeconds +
        day.nightSeconds +
        day.restDaySeconds +
        day.gpsSeconds,
    }))

  const resolvedFixedTerms = resolvedDailyTerms
    .map(({ term }) => term)
    .filter((term) => term.kind === 'monthly')
  const fixedAllNet =
    resolvedFixedTerms.length > 0 &&
    resolvedFixedTerms.every((term) => term.amountBasis === 'net')
  const fixedSingleRate =
    resolvedFixedTerms.length > 0 &&
    resolvedFixedTerms.every(
      (term) => term.amountMinor === resolvedFixedTerms[0].amountMinor,
    )

  let fixedBaseMinor: number | null = null
  let fixedBaseNeedsConfirmation = false
  if (hasMixedSalaryKinds) {
    fixedBaseMinor = fixedProrationComplete ? proratedFixedMinor : null
    fixedBaseNeedsConfirmation = !fixedProrationComplete
  } else if (hasFixed && input.employmentConfirmed) {
    fixedBaseMinor =
      fullMonthEmployed && fixedSingleRate && fixedAllNet
        ? resolvedFixedTerms[0].amountMinor
        : null
    fixedBaseNeedsConfirmation = fixedBaseMinor === null
  }

  const standardAmountMinor = hasMixedSalaryKinds
    ? fixedBaseMinor !== null
      ? fixedBaseMinor + hourlyStandardMinor
      : null
    : hasFixed && input.employmentConfirmed
      ? fixedBaseMinor
      : hasHourly && input.employmentConfirmed
        ? hourlyStandardMinor
        : null

  const restDayAmountMinor = autoBonusMinor + hourlyRestDayMinor
  const totalWorkedSeconds =
    standardSeconds +
    eveningSeconds +
    nightSeconds +
    restDaySeconds +
    gpsSeconds
  const totalEarnedMinor = hasMixedSalaryKinds
    ? fixedBaseMinor !== null
      ? fixedBaseMinor + hourlyCalculatedMinor + autoBonusMinor
      : hourlyCalculatedMinor + autoBonusMinor
    : hasFixed && input.employmentConfirmed
      ? fixedBaseMinor !== null
        ? fixedBaseMinor + autoBonusMinor
        : autoBonusMinor > 0
          ? autoBonusMinor
          : null
      : hasHourly && input.employmentConfirmed
        ? hourlyCalculatedMinor
        : null

  const breakdown: AttendancePayrollBreakdown = {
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
    totalWorkedSeconds,
    totalEarnedMinor,
    fixedBaseNeedsConfirmation,
  }

  return {
    scheduledWorkingDays,
    hasMixedSalaryKinds,
    fixedProrationComplete,
    proratedFixedMinor,
    firstHalfProratedFixedMinor,
    fixedProrationSegments,
    autoBonusMinor,
    hourlyCalculatedMinor,
    hourlyPayableSeconds,
    firstHalfHourlyMinor,
    firstHalfHourlySeconds,
    breakdown,
    dailySummaries,
    gpsVisits: gpsVisitsSummary,
    salaryNeedsReviewCount,
    adjustmentsNeedsReviewCount,
    items,
  }
}
