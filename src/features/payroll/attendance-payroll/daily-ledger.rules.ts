import {
  isDateWithinEmployment,
  resolveSalaryTermOnDate,
  scheduledDurationSeconds,
} from './effective-terms.rules'
import { addDays } from './local-time.rules'
import type { AttendancePayrollDailySummary } from '../attendance-payroll.types'
import type { MonthContext } from './month-context.rules'

/** Per-date summaries plus worked seconds used to decide whether each scheduled shift was fulfilled. */
export type DailyLedger = {
  entries: Map<string, AttendancePayrollDailySummary>
  ensure: (date: string) => AttendancePayrollDailySummary
  /** Entry only for dates inside the earning month. */
  inMonth: (date: string) => AttendancePayrollDailySummary | null
  workedByDate: Map<string, number>
  addWorked: (date: string, seconds: number) => void
}

export function createDailyLedger(ctx: MonthContext): DailyLedger {
  const { input } = ctx
  const entries = new Map<string, AttendancePayrollDailySummary>()
  const workedByDate = new Map<string, number>()

  const ensure = (date: string) => {
    let entry = entries.get(date)
    if (!entry) {
      const daySchedule = ctx.scheduleByDate.get(date)
      entry = {
        date,
        salaryKind:
          resolveSalaryTermOnDate(input.salaryTerms, date)?.kind ?? null,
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
        pendingGpsAmountMinor: 0,
        gpsWaitingCount: 0,
        gpsVisits: [],
        totalWorkedSeconds: 0,
        earnedMinor: 0,
        hourlyEarnedMinor: 0,
        needsReviewCount: 0,
        itemCount: 0,
        hasMissingAttendance: false,
        hasGps: false,
      }
      entries.set(date, entry)
    }
    return entry
  }

  for (let date = ctx.start; date <= ctx.end; date = addDays(date, 1)) {
    ensure(date)
  }

  return {
    entries,
    ensure,
    inMonth: (date) =>
      date >= ctx.start && date <= ctx.end ? ensure(date) : null,
    workedByDate,
    addWorked: (date, seconds) => {
      if (seconds <= 0) return
      workedByDate.set(date, (workedByDate.get(date) ?? 0) + seconds)
    },
  }
}

/** Final per-date list with total worked time across every band, including approved GPS time. */
export function finalizeDailySummaries(ledger: DailyLedger) {
  return [...ledger.entries.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => ({
      ...day,
      totalWorkedSeconds:
        day.standardSeconds +
        day.eveningSeconds +
        day.nightSeconds +
        day.restDaySeconds +
        day.gpsSeconds +
        (day.businessTripDaySeconds ?? 0),
    }))
}
