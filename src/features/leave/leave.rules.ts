import type { LeaveKind } from './leave.types'

const singleDayLeaveKinds = [
  'day_off',
  'unpaid_day_off',
  'early_leave',
] as const satisfies ReadonlyArray<LeaveKind>

const unpaidLeaveKinds = [
  'unpaid_leave',
  'unpaid_day_off',
] as const satisfies ReadonlyArray<LeaveKind>

/** Kinds that cover exactly one date, so their forms ask for a single date. */
export type SingleDayLeaveKind = (typeof singleDayLeaveKinds)[number]
type UnpaidLeaveKind = (typeof unpaidLeaveKinds)[number]

export function isSingleDayLeave(kind: string): kind is SingleDayLeaveKind {
  return singleDayLeaveKinds.some((value) => value === kind)
}

/**
 * Absences without pay. Payroll removes their scheduled working days from a fixed salary; hourly
 * pay simply has no recorded time on them. They never use the day-off or vacation allowance.
 */
export function isUnpaidLeave(kind: string): kind is UnpaidLeaveKind {
  return unpaidLeaveKinds.some((value) => value === kind)
}

/**
 * An approved request a reviewer may cancel: a whole-day absence of exactly one date. A longer
 * one is shortened by correcting its dates, and an early leave already changed that day's
 * attendance session.
 */
export function isCancellableApprovedLeave(request: {
  kind: string
  startDate: string
  endDate: string | null
}) {
  return request.kind !== 'early_leave' && request.startDate === request.endDate
}
