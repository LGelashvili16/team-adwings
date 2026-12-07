import type { CompanyWorkday } from '#/features/scheduling/scheduling.types'
import type { ApprovedLeave } from '#/features/leave/leave.types'
import type { EmployeeGpsZoneVisit } from '#/features/gps/gps-visit.types'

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
  /** Fixed-salary automatic checkout instant captured at check-in; null when only the hour limit applies. */
  scheduleCutoffAt?: string | null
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
  /** Instant the server ended the session at its fixed-salary schedule cutoff; no review needed. */
  scheduleClosedAt: string | null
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
  openSession: WorkingSession | null
  lastSessionId: string | null
  today: AttendanceDay | null
  recent: Array<AttendanceDay>
  week: {
    seconds: number
    days: number
    lateSeconds: number
    daily: Array<{ date: string; seconds: number }>
  }
}
