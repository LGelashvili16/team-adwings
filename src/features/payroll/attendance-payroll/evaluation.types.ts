import type { GpsVisitStatus } from '#/db/schema/gps/gps-geofence.schema'
import type { TravelRouteProvider } from '#/db/schema/gps/gps-travel.schema'
import type { BusinessTripRouteSource } from '#/db/schema/business-trips/business-trip.schema'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { AbsenceKind } from '#/features/leave/leave.types'
import type {
  TravelLegDestinationKind,
  TravelLegOriginKind,
  TravelPoint,
  TravelRoute,
} from '#/features/gps/gps-travel.rules'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { RateRules } from '../rates/payroll-rates.rules'
import type { SalaryTerm } from '../salary.types'
import type {
  AttendancePayrollBreakdown,
  AttendancePayrollDailySummary,
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
  FixedMonthBase,
  FixedProrationSegment,
  SplitAttendanceSession,
} from '../attendance-payroll.types'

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
  /** Set when the server ended the session at its evening cutoff; the real departure is unknown. */
  scheduleClosedAt?: Date | null
  reviewState: string
  /**
   * Forgotten after-hours session the server closed at the morning clock-out, whose clock-in block
   * HR has not lifted yet. It counts 0 hours in every payroll amount until HR unblocks.
   */
  awaitingClockUnblock?: boolean
  /** Attendance facts behind the "needs check" rule; absent in older fixtures, which then never match. */
  attendanceCheck?: {
    cutoffKind: string | null
    expectedStartAt: Date
    expectedEndAt: Date
    lateStartGraceMinutes: number
    earlyStartGraceMinutes: number
  }
}

export type ApprovedLeaveRange = {
  kind: AbsenceKind
  startDate: string
  endDate: string | null
}

export type EmploymentPeriodInput = {
  startDate: string
  endDate: string | null
}

/** One crew member's GPS job visit, the input of the separate GPS counter. */
export type GpsJobVisitPayrollInput = {
  visitId: string
  jobId: string
  jobTitle: string
  workDate: string
  timezone?: string
  confirmedEntryAt: Date
  confirmedExitAt: Date | null
  onSiteSeconds: number
  status: GpsVisitStatus
  /** Georgian diagnostic from the presence worker, such as overlapping job zones. */
  note?: string | null
  /** Crew corrections of this person's row on the visit; 0 or absent for the snapshot at entry. */
  crewRevision?: number
}

/** One GPS travel leg earned by this employee, the input of paid travel (docs/gps/gps-travel-pay-tasks.md). */
export type GpsTravelLegPayrollInput = {
  legId: string
  /** Company-local date of the departure. */
  workDate: string
  timezone?: string
  originKind: TravelLegOriginKind
  destinationKind: TravelLegDestinationKind
  fromJobTitle: string | null
  toJobTitle: string | null
  departedAt: Date
  /** Null when the vehicle never returned to the office. */
  arrivedAt: Date | null
  straightLineMeters: number | null
  /** Start and end points of the leg; null when unknown. */
  from: TravelPoint | null
  to: TravelPoint | null
  /** Road distance and drive time with the routing provider that gave them; null when not known. */
  route: (TravelRoute & { provider: TravelRouteProvider }) | null
  officeDistanceJobId: string | null
  /** HR's distance for the office leg in force for this month; null when none. */
  overrideMeters: number | null
  /** The employee's recorded crew rows that earn the leg, with their correction revisions. */
  crewVisits: ReadonlyArray<{ visitId: string; revision: number }>
}

/** One paid drive of a business trip person, already placed on its day (decision 19). */
export type BusinessTripDrivePayrollInput = {
  date: string
  fromLabel: string | null
  toLabel: string | null
  meters: number
  seconds: number
  source: BusinessTripRouteSource
}

/** One person's place on one active business trip (docs/business-trips/business-trips-tasks.md). */
export type BusinessTripPayrollInput = {
  tripId: string
  title: string
  /** The person's own first and last trip day. */
  startDate: string
  endDate: string
  dailyAllowanceMinor: number
  drives: readonly BusinessTripDrivePayrollInput[]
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
  gpsTravelLegs?: readonly GpsTravelLegPayrollInput[]
  /** Active business trips of the person touching the month; their days replace clock-in and GPS pay. */
  businessTrips?: readonly BusinessTripPayrollInput[]
  decisionsByKey: ReadonlyMap<string, AttendancePayrollDecisionRecord>
  /** Rate rules in force for this earning month; defaults to the original confirmed rules. */
  rates?: RateRules
}

export type EvaluateMonthResult = {
  scheduledWorkingDays: number
  hasMixedSalaryKinds: boolean
  fixedProrationComplete: boolean
  proratedFixedMinor: number
  firstHalfProratedFixedMinor: number
  fixedProrationSegments: FixedProrationSegment[]
  /** Fixed-salary base for the month and its 1-15 share; null without fixed terms or when it needs review. */
  fixedBase: FixedMonthBase | null
  hourlyCalculatedMinor: number
  hourlyPayableSeconds: number
  firstHalfHourlyMinor: number
  firstHalfHourlySeconds: number
  breakdown: AttendancePayrollBreakdown
  dailySummaries: AttendancePayrollDailySummary[]
  gpsVisits: EmployeeGpsZoneVisit[]
  /** Closed sessions crossing midnight, with their parts per day. */
  splitSessions: SplitAttendanceSession[]
  salaryNeedsReviewCount: number
  adjustmentsNeedsReviewCount: number
  items: AttendancePayrollItem[]
  /** Rules used for this month, so screens label bands and multipliers from the actual calculation. */
  rates: RateRules
}
