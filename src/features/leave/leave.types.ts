export type LeaveKind =
  'day_off' | 'vacation' | 'sick_leave' | 'unpaid_leave' | 'early_leave'
/** Kinds that make the whole day an absence; an early leave keeps the day a working day. */
export type AbsenceKind = Exclude<LeaveKind, 'early_leave'>
export type LeaveItem = {
  id: string
  requesterId: string
  name: string
  image: string | null
  kind: LeaveKind
  startDate: string
  endDate: string | null
  /** Company-local HH:MM leaving time of an early leave; null for every other kind. */
  leaveTime: string | null
  note: string
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  canCancel: boolean
  /** The viewer may change the dates of this approved request from the management list. */
  canCorrect: boolean
  revision: number
  reviewReason: string
  reviewerName: string | null
  /** Reviewers: still awaiting a decision. Requesters: reviewed since they last saw it. */
  unread: boolean
  createdAt: string
}
export type LeaveList = {
  items: Array<LeaveItem>
  total: number
  pageSize: number
}

/** Minimal approved absence facts used by attendance; notes and review details stay in the vacation workflow. */
export type ApprovedLeave = Pick<LeaveItem, 'startDate' | 'endDate'> & {
  kind: AbsenceKind
}
