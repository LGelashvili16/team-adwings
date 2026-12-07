import type {
  GpsVisitCrewOutcome,
  GpsVisitMode,
  GpsVisitStatus,
} from '#/db/schema/gps/gps-geofence.schema'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { EmployeeScheduleDay } from '#/features/scheduling/scheduling.types'
import type { RateRules } from '../rates/payroll-rates.rules'
import type { SalaryTerm } from '../salary.types'
import type {
  AttendancePayrollBreakdown,
  AttendancePayrollDailySummary,
  AttendancePayrollDecisionRecord,
  AttendancePayrollItem,
  FixedProrationSegment,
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
  /** Rules used for this month, so screens label bands and multipliers from the actual calculation. */
  rates: RateRules
}
