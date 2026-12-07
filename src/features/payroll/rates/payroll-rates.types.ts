import type { RateRules } from './payroll-rates.rules'

/** A change that is saved but starts in a later month (or the current, still unpaid month). */
export type ScheduledRateChange = {
  version: number
  effectiveMonth: string
  rules: RateRules
  /** False once the start month has a published payment; the change can then no longer be cancelled. */
  cancellable: boolean
}

/** Management view of the rates page. */
export type PayrollRatesView = {
  /** Company-local current earning month, `YYYY-MM`. */
  currentMonth: string
  /** Rules applied to the current month. */
  current: {
    rules: RateRules
    /** Null while the built-in default rules apply. */
    version: number | null
    effectiveMonth: string | null
    cancellable: boolean
  }
  /** Changes starting after the current month, earliest first. */
  scheduled: ScheduledRateChange[]
  /** Earliest month a new change may start in. */
  earliestMonth: string
  /** Latest event version for optimistic concurrency. */
  latestVersion: number
  canEdit: boolean
  /** Employees whose current salary agreement is hourly. */
  hourlyEmployeeCount: number
}

export type PayrollRatesHistoryEntry = {
  version: number
  kind: 'change' | 'cancellation'
  effectiveMonth: string
  rules: RateRules | null
  /** Rules that applied to `effectiveMonth` before this event, for a before/after comparison. */
  previousRules: RateRules
  cancelsVersion: number | null
  /** True when a later event cancelled this change. */
  cancelled: boolean
  reason: string
  actorName: string
  createdAt: string
}

export type PayrollRatesHistory = {
  entries: PayrollRatesHistoryEntry[]
  total: number
  page: number
  pageSize: number
  /** Company timezone for showing when each event was recorded. */
  timezone: string
}

/** Employee-facing projection: rules only, without authors or administrative reasons. */
export type OwnPayrollRates = {
  currentMonth: string
  current: RateRules
  upcoming: { effectiveMonth: string; rules: RateRules } | null
}
