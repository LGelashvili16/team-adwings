import type { CompanyWorkday } from '#/features/scheduling/scheduling.types'
import type {
  AbsenceHistoryItem,
  ApprovedLeave,
} from '#/features/leave/leave.types'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'
import type { BusinessTripRange } from '#/features/business-trips/business-trips.types'

export type WorkingSession = {
  id: string
  workDate: string
  timezone: string
  startedAt: string
  endedAt: string | null
  expectedEndAt: string
  expectedStartAt: string
  maxOpenHours: number
  /** Start grace minutes copied from the attendance setting at check-in. */
  lateStartGraceMinutes: number
  earlyStartGraceMinutes: number
  /** Automatic clock-out instant captured at check-in; null for manual entries and older sessions. */
  scheduleCutoffAt?: string | null
  /** 'evening' expected close or 'after_hours' session that needs review; null with no cutoff. */
  cutoffKind?: string | null
  /** Own open session only: instant from which finishing it starts the three-hour night lock; null when it never does. */
  nightLockFrom?: string | null
}
/** An active clock-in block and the after-hours session the server closed at the morning clock-out. */
export type ClockBlock = {
  id: string
  blockedAt: string
  session: {
    id: string
    workDate: string
    timezone: string
    startedAt: string
    endedAt: string
    revision: number
  }
}
/**
 * GPS evidence about an after-hours session (task E): `closed` when the server ended it as the
 * job's vehicle left (at the office exit or the trip start), `flagged` when the positions could not
 * show it and HR decides. `departedAt` is null when flagged; `stops` lists 10 to 60 minute stops.
 */
export type GpsDepartureInfo = {
  trigger: 'office_exit' | 'job_arrival'
  outcome: 'closed' | 'flagged'
  departedAt: string | null
  flagReason: 'trip_before_session' | 'no_clear_trip' | null
  stops: Array<{ startAt: string; endAt: string }>
  /** The tracker fell silent right after leaving the office, so the exit is dated at its first outside fix. */
  silentExit: boolean
  /** HR took the employee off the job visit behind this close, so the session is back in review. */
  crewCorrected?: boolean
}
/** A night clock-out lock still in force: clock-in stays disabled until `endsAt` or an HR lift. */
export type NightLock = {
  id: string
  sessionId: string
  clockedOutAt: string
  endsAt: string
}
/** Evening rest period in force now: nobody can start work until `endsAt` (company-local 20:00). */
export type RestPeriod = {
  startsAt: string
  endsAt: string
}
export type AttendanceDay = {
  date: string
  timezone: string
  firstIn: string
  lastOut: string | null
  seconds: number
  lateSeconds: number
  earlySeconds: number
  earlyStartSeconds: number
  outsideSeconds: number
  approvedOutsideSeconds: number
  pendingReviews: number
  rejectedReviews: number
  requiresReview: boolean
  corrected: boolean
  incomplete: boolean
  /** A forgotten after-hours session of this day counts 0 hours (left out of `seconds`) until HR unblocks clock-in. */
  uncounted?: boolean
  gpsVisits?: EmployeeGpsZoneVisit[]
}

export type ReviewSession = WorkingSession & {
  isFirstOfDay: boolean
  isLastOfDay: boolean
  employeeId: string
  employeeName: string
  revision: number
  reviewState: string
  approvedOutsideSeconds: number
  originalStartedAt: string | null
  originalEndedAt: string | null
  autoClosedAt: string | null
  /** Instant the server ended the session at its evening cutoff; no review needed. */
  scheduleClosedAt: string | null
  /** Forgotten after-hours session whose clock-in block is still active: it counts 0 hours until HR unblocks. */
  uncounted?: boolean
  canReview: boolean
  canCorrect: boolean
}
export type AttendanceCorrection = {
  id: string
  actorName: string
  reason: string
  createdAt: string
  workDate: string
  timezone: string
  before: { startedAt: string; endedAt: string | null }
  after: { startedAt: string; endedAt: string | null }
}
export type AttendanceOverview = {
  serverNow: string
  workday: CompanyWorkday
  remoteWorkday: boolean
  restDayClockInAllowed: boolean
  approvedLeave: ApprovedLeave | null
  /** The active business trip the employee is on today; the day is paid as 8 hours (decision 16). */
  businessTrip: BusinessTripRange | null
  openSession: WorkingSession | null
  lastSessionId: string | null
  /** Active clock-in block; the clock button stays disabled until HR unblocks. */
  clockBlock: ClockBlock | null
  /** HR, admin and owner: a forgotten after-hours clock-out is reviewed but never blocks them, and a night clock-out never locks them. */
  clockBlockExempt: boolean
  /** Night clock-out lock in force; the clock button stays disabled until it ends or HR lifts it. */
  nightLock: NightLock | null
  /** Evening rest period in force now; null while a session is open. The clock button returns at its end. */
  restPeriod: RestPeriod | null
  today: AttendanceDay | null
  recent: Array<AttendanceDay>
  /** Pending or approved absences up to today that belong between the recent days. */
  recentAbsences: Array<AbsenceHistoryItem>
  /** Salary agreement in effect on the work date; null when none is configured. */
  salaryKind: 'monthly' | 'hourly' | null
  /** The job zone the employee's crew tracker is inside now; null when outside every zone. */
  gpsZone: { jobTitle: string; enteredAt: string } | null
  week: {
    seconds: number
    days: number
    lateSeconds: number
    daily: Array<{ date: string; seconds: number }>
  }
}
/** One employee whose clock-in is blocked, for the HR dashboard card. */
export type AttentionBlockedEmployee = {
  userId: string
  name: string
  /** UTC instant the morning cutoff closed the session and created the block. */
  blockedAt: string
  /** Company work date of the forgotten session. */
  workDate: string
  timezone: string
  /** UTC instant the forgotten session started. */
  startedAt: string
}
/** One employee with sessions awaiting review, for the HR dashboard card. */
export type AttentionReviewEmployee = {
  userId: string
  name: string
  /** Sessions of this employee awaiting review in the card's window. */
  sessions: number
  /** Oldest work date with a session awaiting review, opened by the card's link. */
  oldestDate: string
}
/**
 * Company-wide attendance items that need HR action, shown on the dashboard. Lists are bounded
 * previews; the totals count every matching item.
 */
export type AttendanceAttention = {
  /** First work date the awaiting-review card counts: the first day of the company's current month. */
  since: string
  blocked: {
    total: number
    employees: Array<AttentionBlockedEmployee>
  }
  review: {
    sessions: number
    employeeTotal: number
    employees: Array<AttentionReviewEmployee>
  }
}
