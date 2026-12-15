import { AFTER_HOURS_EARLY_MORNING_END } from '#/features/attendance/attendance.rules'
import { parseClock } from '../rates/payroll-rates.rules'
import {
  isDateWithinEmployment,
  resolveSalaryTermOnDate,
} from './effective-terms.rules'
import { keepAsSuggestion } from './held-fixed-items.rules'
import { splitIntervalByLocalBands } from './hourly-bands.rules'
import { getLocalParts, localDateTimeToUtcMs } from './local-time.rules'
import { isIncompleteSession, sessionFingerprint } from './month-context.rules'
import {
  calculateHourlySegmentMinor,
  calculateMonthlyHourlyRateMinor,
} from './pay-amounts.rules'
import { applyDecision, hashSource } from './review-decision.rules'
import type {
  AttendancePayrollFlag,
  AttendancePayrollItem,
  HourlyBandSegment,
} from '../attendance-payroll.types'
import type { AttendanceSessionInput } from './evaluation.types'
import type { FixedBonusDivisors } from './fixed-salary-items.rules'
import type { PremiumBandName } from './hourly-bands.rules'
import type { MonthContext } from './month-context.rules'
import type { RateBands } from '../rates/payroll-rates.rules'

type PremiumDate = {
  seconds: Record<PremiumBandName, number>
  sessions: AttendanceSessionInput[]
}

/**
 * Fixed-salary evening and night premium, decided on 2026-12-15: time worked in the clock-in
 * evening band (from 21:00 by default) earns the evening premium, and time in the night band
 * (from 00:00) the night premium, using the same band edges and percentages as hourly pay. Only
 * the premium share is paid (110% pays 10% of the hourly equivalent), because the salary or the
 * overtime item already pays the base hour.
 *
 * Time is grouped by the local date it falls on, like hourly pay, and only scheduled working days
 * qualify: a day off has its own rest-day bonus. Unlike hourly pay, an early arrival earns
 * nothing: a session that starts between 05:00 and the daytime start (10:00) counts only from the
 * daytime start, decided on 2026-12-15. Night time of a session that was already running before
 * 05:00 (worked through the night, or an after-hours session started after midnight) still counts. Every item is held until HR approves it and the
 * employee never sees it while it waits, so HR may also void it and pay a manual bonus instead.
 */
export function buildFixedEveningPremiumItems(
  ctx: MonthContext,
  divisors: FixedBonusDivisors,
): AttendancePayrollItem[] {
  const { rates, input } = ctx
  const premiumPercent: Record<PremiumBandName, number> = {
    evening: rates.eveningPercent,
    night: rates.nightPercent,
  }
  if (premiumPercent.evening <= 100 && premiumPercent.night <= 100) return []

  const items: AttendancePayrollItem[] = []
  for (const [date, entry] of premiumTimeByScheduledDate(ctx)) {
    if (!isDateWithinEmployment(input.employmentPeriods, date)) continue
    const term = resolveSalaryTermOnDate(input.salaryTerms, date)
    if (term?.kind !== 'monthly') continue

    const hourlyRateMinor = calculateMonthlyHourlyRateMinor(
      term.amountMinor,
      divisors.scheduledMonthSeconds,
    )
    const sessionIds = entry.sessions.map((session) => session.id)
    // A segment keeps the band's full percentage so the breakdown reads "+10%"; its amount is
    // priced from the premium share alone.
    const segments: HourlyBandSegment[] = (['evening', 'night'] as const)
      .filter((band) => premiumPercent[band] > 100 && entry.seconds[band] > 0)
      .map((band) => ({
        date,
        band,
        multiplierPercent: premiumPercent[band],
        rateMinor: hourlyRateMinor,
        seconds: entry.seconds[band],
        amountMinor: calculateHourlySegmentMinor(
          hourlyRateMinor,
          entry.seconds[band],
          premiumPercent[band] - 100,
        ),
        sessionIds,
      }))
    if (segments.length === 0) continue

    const flags: AttendancePayrollFlag[] = ['overtime_needs_approval']
    if (entry.sessions.some(isIncompleteSession))
      flags.push('incomplete_attendance')
    if (
      ctx.scheduleHasGaps ||
      !divisors.singleFixedRate ||
      !divisors.allShiftLengthsKnown
    )
      flags.push('divisor_needs_review')

    const itemKey = `fixed_evening_premium:${date}`
    items.push(
      keepAsSuggestion(
        applyDecision(
          {
            itemKey,
            itemKind: 'fixed_evening_premium',
            date,
            title: `საღამოს და ღამის დანამატი (${date})`,
            note: `${rates.bands.eveningStart}-დან ნამუშევარი დროის დანამატი (${date})`,
            sourceHash: hashSource({
              kind: 'fixed_evening_premium',
              date,
              monthlySalaryMinor: term.amountMinor,
              scheduledMonthSeconds: divisors.scheduledMonthSeconds,
              bands: rates.bands,
              premiumPercent,
              sessions: entry.sessions.map(sessionFingerprint),
            }),
            calculatedSeconds: segments.reduce(
              (sum, segment) => sum + segment.seconds,
              0,
            ),
            calculatedAmountMinor: segments.reduce(
              (sum, segment) => sum + segment.amountMinor,
              0,
            ),
            flags,
            stage: 'adjustments',
            formula: {
              monthlySalaryMinor: term.amountMinor,
              scheduledMonthSeconds: divisors.scheduledMonthSeconds,
              hourlyRateMinor,
              sessionIds,
              segments,
            },
          },
          input.decisionsByKey.get(itemKey) ?? null,
        ),
      ),
    )
  }
  return items
}

/**
 * Closed attendance in the evening and night bands per scheduled local date, split at the band
 * edges and local midnight and clamped to the month exactly like hourly pay. Open sessions wait
 * until they are closed, as with fixed overtime.
 */
function premiumTimeByScheduledDate(ctx: MonthContext) {
  const scheduledDates = new Set(
    ctx.input.scheduleDays
      .filter((day) => day.kind === 'scheduled')
      .map((day) => day.date),
  )
  const byDate = new Map<string, PremiumDate>()
  for (const session of ctx.validSessions) {
    if (session.endedAt === null) continue
    const slices = splitIntervalByLocalBands(
      premiumStartMs(session, ctx.input.timezone, ctx.rates.bands),
      session.endedAt.getTime(),
      ctx.monthStartMs,
      ctx.nextMonthStartMs,
      ctx.input.timezone,
      ctx.rates.bands,
    )
    for (const slice of slices) {
      if (slice.band === 'daytime' || !scheduledDates.has(slice.date)) continue
      const entry = byDate.get(slice.date) ?? {
        seconds: { evening: 0, night: 0 },
        sessions: [],
      }
      entry.seconds[slice.band] += slice.seconds
      if (!entry.sessions.includes(session)) entry.sessions.push(session)
      byDate.set(slice.date, entry)
    }
  }
  return [...byDate].sort(([left], [right]) => left.localeCompare(right))
}

/**
 * Where premium time of a session may begin. A session that starts at or after 05:00 (where
 * attendance stops treating a start as after-hours work) and before the daytime band is an early
 * arrival for the working day, so its premium time starts at the daytime start instead.
 */
function premiumStartMs(
  session: AttendanceSessionInput,
  timezone: string,
  bands: RateBands,
) {
  const startMs = session.startedAt.getTime()
  const local = getLocalParts(startMs, timezone)
  const minute = local.hour * 60 + local.minute
  const daytimeStart = parseClock(bands.daytimeStart)
  if (
    minute < parseClock(AFTER_HOURS_EARLY_MORNING_END) ||
    minute >= daytimeStart
  )
    return startMs
  return localDateTimeToUtcMs(
    local.date,
    Math.floor(daytimeStart / 60),
    daytimeStart % 60,
    0,
    timezone,
  )
}
