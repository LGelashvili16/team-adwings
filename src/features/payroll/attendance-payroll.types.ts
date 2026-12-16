import type {
  PayrollAttendanceDecisionAction,
  PayrollAttendanceItemKind,
} from '#/db/schema/payroll/payroll-attendance.schema'
import type { TravelRouteProvider } from '#/db/schema/gps/gps-travel.schema'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type {
  TravelLegDestinationKind,
  TravelLegOriginKind,
  TravelLegPlan,
} from '#/features/gps/gps-travel.rules'
import type { FixedRestDayBasis, RateRules } from './rates/payroll-rates.rules'
import type { SalaryTerm } from './salary.types'

export type AttendancePayrollFlag =
  | 'missing_scheduled_attendance'
  | 'short_rest_day_session'
  | 'incomplete_attendance'
  /** A forgotten after-hours session counts 0 hours until HR unblocks clock-in and confirms or corrects its end. */
  | 'forgotten_session_uncounted'
  | 'divisor_needs_review'
  | 'excess_daytime_hours'
  | 'schedule_unknown'
  | 'gps_uncertain_visit'
  /** The GPS visit is longer than the review limit, for example a tracker left on site overnight. */
  | 'gps_long_visit'
  /** Part of the GPS visit's zone time is already paid through an earlier overlapping visit. */
  | 'gps_overlapping_visit'
  /** The GPS travel leg took longer than planned by more than the review threshold; it still pays the planned time. */
  | 'gps_travel_over_planned'
  /** The job vehicle never re-entered the office zone after its last job; the planned return time is paid. */
  | 'gps_travel_not_returned'
  /** The leg cannot be planned: a job has no coordinates and no HR distance, so nothing is paid yet. */
  | 'gps_travel_no_distance'
  | 'stale_override'
  | 'attendance_needs_check'
  | 'overtime_needs_approval'
  /** A fixed-salary extra approved before 2026-12-15, when automatic amounts still counted; HR re-adds it as a manual line or declines it. */
  | 'auto_approval_retired'
  | 'salary_starts_mid_month'

export type AttendancePayrollReviewStatus =
  'ready' | 'needs_review' | 'approved' | 'overridden' | 'voided' | 'resolved'

/**
 * Priced band of a segment. `gps_allowance` is the GPS counter's paid extra time after a completed
 * visit; `gps_travel` is paid road time at the flat base rate (decision 6 of the travel task list).
 */
export type HourlyBandKind =
  | 'daytime'
  | 'daytime_excess'
  | 'evening'
  | 'night'
  | 'rest_day'
  | 'gps_allowance'
  | 'gps_travel'

export type HourlyBandSegment = {
  date: string
  band: HourlyBandKind
  multiplierPercent: number
  rateMinor: number
  seconds: number
  amountMinor: number
  sessionIds: string[]
}

/** Facts and plan of one paid GPS travel leg, for transparent review. */
export type GpsTravelFormula = {
  legId: string
  originKind: TravelLegOriginKind
  destinationKind: TravelLegDestinationKind
  /** Job left at the start; null for an office departure. */
  fromJobTitle: string | null
  /** Job reached at the end; null for the office. */
  toJobTitle: string | null
  departedAt: string
  /** Null when the vehicle never returned to the office. */
  arrivedAt: string | null
  distanceSource: TravelLegPlan['distanceSource']
  straightLineMeters: number | null
  /** Road distance from the routing provider; null when no route is known. */
  routeMeters: number | null
  /** Service that gave the road route ('osrm' or 'geoapify'); null when no route is known. */
  routeProvider: TravelRouteProvider | null
  plannedMeters: number | null
  plannedSeconds: number
  actualSeconds: number | null
  /** min(actual, planned), before the scheduled-shift part is removed. */
  paidSeconds: number
  /** Paid seconds inside the scheduled shift, left out for a fixed salary that already pays them; always 0 for hourly pay (decision 8). */
  scheduledSeconds: number
  /** Job whose office distance HR may set; null for a leg between two jobs. */
  officeDistanceJobId: string | null
  /** The HR distance in force for this month, in meters; null when none is set. */
  overrideMeters: number | null
}

export type AttendancePayrollDecisionRecord = {
  version: number
  action: PayrollAttendanceDecisionAction
  sourceHash: string
  calculatedSeconds: number | null
  overrideSeconds: number | null
  calculatedAmountMinor: number | null
  overrideAmountMinor: number | null
  note: string
  reason: string
  actorName: string
  recordedAt: string
}

/** A clock-in session that shares time with a GPS visit. */
export type OverlappingManualSessionSummary = {
  id: string
  workDate: string
  startedAt: string
  endedAt: string | null
  overlapSeconds: number
}

export type AttendancePayrollItem = {
  itemKey: string
  itemKind: PayrollAttendanceItemKind
  date: string
  title: string
  note: string
  sourceHash: string
  calculatedSeconds: number | null
  effectiveSeconds: number | null
  calculatedAmountMinor: number | null
  effectiveAmountMinor: number | null
  flags: AttendancePayrollFlag[]
  reviewStatus: AttendancePayrollReviewStatus
  stage: 'salary' | 'adjustments'
  /** Structured formula details for transparent review in HR/admin UI. */
  formula: {
    monthlySalaryMinor?: number
    workingDays?: number
    /** Planned seconds of every scheduled working day in the month; the hourly rest-day bonus divisor. */
    scheduledMonthSeconds?: number
    /** Set to `hour` when a fixed-salary rest-day bonus is priced per hour worked. */
    restDayBasis?: FixedRestDayBasis
    hourlyRateMinor?: number
    multiplierPercent?: number
    allowanceMinutes?: number
    jobId?: string
    jobTitle?: string
    visitId?: string
    confirmedEntryAt?: string
    confirmedExitAt?: string | null
    onSiteSeconds?: number
    /** GPS seconds that were also clock-in time; an approved GPS item pays them instead of clock-in. */
    overlapSeconds?: number
    overlappingSessions?: OverlappingManualSessionSummary[]
    /** Zone seconds of this visit already paid through earlier overlapping GPS visits. */
    sharedGpsSeconds?: number
    /** The earlier overlapping GPS visits that pay the shared seconds. */
    sharedGpsVisits?: Array<{ visitId: string; jobTitle: string }>
    sessionIds?: string[]
    /** Clock-in seconds on this date removed because an approved GPS visit pays that time. */
    carvedGpsSeconds?: number
    segments?: HourlyBandSegment[]
    /** Set on `gps_travel` and `fixed_gps_travel` items. */
    travel?: GpsTravelFormula
  }
  decision: AttendancePayrollDecisionRecord | null
}

export type FixedProrationSegment = {
  version: number
  startDate: string
  endDate: string
  monthlySalaryMinor: number
  coveredWorkingDays: number
  firstHalfCoveredWorkingDays: number
  /** Scheduled working days of this agreement left unpaid by approved unpaid leave. */
  unpaidLeaveDays: number
  totalWorkingDays: number
  amountMinor: number
  firstHalfAmountMinor: number
}

/** Fixed-salary base for one earning month: the full amount and the share earned on days 1-15. */
export type FixedMonthBase = {
  /** Integer tetri earned for the whole month. */
  amountMinor: number
  /** Integer tetri for days 1-15; the second half receives the rest. */
  firstHalfMinor: number
  /** True when working-day proration applied (partial month, rate change, unpaid leave or mixed month). */
  prorated: boolean
  /** Scheduled working days removed by approved unpaid leave; 0 when none. */
  unpaidLeaveDays: number
}

export type AttendancePayrollBreakdown = {
  /** Closed working-day seconds in the daytime band (base rate). Band edges come from the month's rate rules. */
  standardSeconds: number
  /** Earned amount in integer tetri for standard working-day work (hourly daytime 1.0x, fixed monthly/prorated base, or combined for mixed; null when unconfigured or fixed base needs confirmation). */
  standardAmountMinor: number | null
  /** Count of employed scheduled working days where closed worked time met or exceeded the day's scheduled shift duration. */
  fulfilledShiftDays: number
  /** Total employed scheduled working days in the month with a configured shift duration. */
  scheduledShiftDays: number
  /** Total scheduled shift seconds across employed scheduled working days in the month. */
  scheduledShiftSeconds: number
  /** Working-day evening band; its premium comes from the month's rate rules. */
  eveningSeconds: number
  eveningAmountMinor: number
  /** Working-day night band; its premium comes from the month's rate rules. */
  nightSeconds: number
  nightAmountMinor: number
  /** Rest-day (day_off) worked seconds and earned amount (hourly rest-day premium and/or fixed automatic rest-day bonus). */
  restDaySeconds: number
  restDayAmountMinor: number
  /**
   * Approved GPS counter: zone seconds (including allowances) and their amount at the GPS rules.
   * Part of worked time and earnings; the clock-in time they overlap is not paid again.
   */
  gpsSeconds: number
  gpsAmountMinor: number
  /** GPS time and amount still waiting for a decision; a reference outside every total. */
  pendingGpsSeconds: number
  pendingGpsAmountMinor: number
  /** GPS items waiting for a decision. They never block the month. */
  gpsWaitingCount: number
  /** Approved GPS travel time and amount, already included in `gpsSeconds` and `gpsAmountMinor`. */
  gpsTravelSeconds?: number
  gpsTravelAmountMinor?: number
  /** Total worked/payable seconds across all sections, including approved GPS time. */
  totalWorkedSeconds: number
  /** Total earned salary + bonuses in integer tetri, including approved GPS (null when salary is unconfigured and no bonuses apply). */
  totalEarnedMinor: number | null
  /** True when fixed base could not be resolved automatically (partial month, rate change, or gross term). */
  fixedBaseNeedsConfirmation: boolean
}

export type AttendancePayrollPeriod = 'all' | 'first' | 'second'

/** A closed attendance session that crosses local midnight, shown as one part on each day it touches. */
export type SplitAttendanceSession = {
  id: string
  /** UTC instants of the whole session. */
  startedAt: string
  endedAt: string
  /** Company-local dates the session touches, in order, with the seconds worked on each. */
  parts: Array<{ date: string; seconds: number }>
}

export type AttendancePayrollDailySummary = {
  date: string
  /** Active salary agreement kind on this specific date (when resolved from daily terms). */
  salaryKind?: 'monthly' | 'hourly' | null
  scheduleKind: 'scheduled' | 'day_off' | 'unknown_history' | 'unconfigured'
  employed: boolean
  scheduledSeconds: number
  fulfilledShift: boolean
  standardSeconds: number
  standardAmountMinor: number
  eveningSeconds: number
  eveningAmountMinor: number
  nightSeconds: number
  nightAmountMinor: number
  restDaySeconds: number
  restDayAmountMinor: number
  /** Approved GPS time and amount for this date; part of worked time and earnings. */
  gpsSeconds: number
  gpsAmountMinor: number
  /** GPS time and amount waiting for a decision; a reference outside the totals. */
  pendingGpsSeconds: number
  pendingGpsAmountMinor: number
  gpsWaitingCount: number
  /** Approved GPS travel time and amount on this date, already included in the GPS totals. */
  gpsTravelSeconds?: number
  gpsTravelAmountMinor?: number
  gpsVisits?: EmployeeGpsZoneVisit[]
  totalWorkedSeconds: number
  /** Attendance-driven earnings on this date: hourly pay and approved GPS. */
  earnedMinor: number
  hourlyEarnedMinor: number
  needsReviewCount: number
  /** Distinct reasons of this date's items still waiting for a reviewer; facts, never notes. */
  reviewFlags?: AttendancePayrollFlag[]
  itemCount: number
  hasMissingAttendance: boolean
  hasGps: boolean
  /**
   * Set only on a fixed-salary employee's own page: hours worked beyond the schedule on this day,
   * that is overtime past the shift or any work on a day off. Hours only, never an amount.
   */
  extraWorkedSeconds?: number
}

export type EmployeeAttendancePayrollEvaluation = {
  userId: string
  employeeId: string
  employeeName: string
  month: string
  timezone: string
  salary: SalaryTerm | null
  /** Confirmed employment overlapping the month, confirmed dates outside it, or no confirmed dates yet. */
  employment: 'confirmed' | 'not_employed' | 'unknown'
  restDayClockInAllowed: boolean
  autoRestDayBonusEnabled: boolean
  scheduledWorkingDays: number
  /** True when the employee has both fixed monthly and hourly terms active on employed days within the month. */
  hasMixedSalaryKinds: boolean
  /** True when mixed-month fixed proration has a complete schedule and net-only terms and can calculate automatically. */
  fixedProrationComplete: boolean
  /** Prorated fixed-salary earnings in integer tetri for mixed Fixed <-> Hourly months. */
  proratedFixedMinor: number
  /** First-half (days 1..15) prorated fixed-salary earnings for split schedules in mixed months. */
  firstHalfProratedFixedMinor: number
  /** Transparent per-segment fixed proration breakdown for mixed months. */
  fixedProrationSegments: FixedProrationSegment[]
  /** Fixed-salary base and its 1-15 share; null without fixed terms or when the base needs review. */
  fixedBase: FixedMonthBase | null
  /** Sum of non-voided calculated clock-in hourly earnings in integer tetri; GPS is excluded. */
  hourlyCalculatedMinor: number
  /** Total non-voided payable clock-in hourly seconds; GPS is excluded. */
  hourlyPayableSeconds: number
  /** First-half (days 1..15) calculated hourly earnings for split schedules. */
  firstHalfHourlyMinor: number
  /** First-half payable hourly seconds. */
  firstHalfHourlySeconds: number
  /** Per-band hours and earnings breakdown for summary tables and totals. */
  breakdown: AttendancePayrollBreakdown
  /** Per-day breakdown across the earning month for half-month and weekly inspection. */
  dailySummaries: AttendancePayrollDailySummary[]
  /** GPS job visits detected in the earning month for clickable detail inspection. */
  gpsVisits?: EmployeeGpsZoneVisit[]
  /** Closed sessions that cross midnight, so the review sheet can show their parts as one session. */
  splitSessions?: SplitAttendanceSession[]
  /** Unresolved items blocking the salary stage. */
  salaryNeedsReviewCount: number
  /** Unresolved items blocking the adjustments/bonus stage. */
  adjustmentsNeedsReviewCount: number
  items: AttendancePayrollItem[]
  /** Rate rules in force for this earning month; labels and formulas use them instead of fixed values. */
  rates: RateRules
}

export type AttendancePayrollReviewRow = {
  userId: string
  employeeName: string
  salaryKind: 'monthly' | 'hourly' | null
  hasMixedSalaryKinds: boolean
  proratedFixedMinor: number
  autoRestDayBonusEnabled: boolean
  restDayClockInAllowed: boolean
  hourlyCalculatedMinor: number
  hourlyPayableSeconds: number
  breakdown: AttendancePayrollBreakdown
  /** Per-day summaries for the active week when weekly view is selected. */
  days?: AttendancePayrollDailySummary[]
  /** GPS job visits within the selected period/week for clickable detail inspection. */
  gpsVisits?: EmployeeGpsZoneVisit[]
  needsReviewCount: number
  totalItems: number
}

export type AttendancePayrollEmployeeDetail =
  EmployeeAttendancePayrollEvaluation & {
    /** Attendance items other than GPS. */
    canReview: boolean
    /** GPS items, which count toward salary once approved. */
    canReviewGps: boolean
    canEditSelf: boolean
    history: Record<string, AttendancePayrollDecisionRecord[]>
  }
