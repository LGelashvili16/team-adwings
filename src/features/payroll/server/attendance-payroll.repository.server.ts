import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  max,
  ne,
  or,
  sql,
} from 'drizzle-orm'
import { db } from '#/db'
import {
  attendanceSession,
  employee,
  leaveRequest,
  payrollAttendanceDecision,
  user,
} from '#/db/schema'
import { awaitingClockUnblockSql } from '#/features/attendance/server/attendance-counted-time.server'
import type { PayrollTransaction } from './payroll-settings.repository.server'
import type { AttendanceSessionInput } from '../attendance-payroll/evaluation.types'

export const transactAttendancePayroll = db.transaction.bind(db)
export const reviewPageSize = 20

/** Reads all attendance sessions overlapping a padded date window around the earning month across employees (covers overnight sessions crossing month boundaries). */
export async function readMonthAttendanceSessionsBatch(
  tx: PayrollTransaction,
  employeeIds: string[],
  prevDay: string,
  nextDay: string,
) {
  const uniqueIds = [...new Set(employeeIds)]
  const rows = uniqueIds.length
    ? await tx
        .select({
          employeeId: attendanceSession.employeeId,
          id: attendanceSession.id,
          workDate: attendanceSession.workDate,
          timezone: attendanceSession.timezone,
          startedAt: attendanceSession.startedAt,
          endedAt: attendanceSession.endedAt,
          autoClosedAt: attendanceSession.autoClosedAt,
          scheduleClosedAt: attendanceSession.scheduleClosedAt,
          reviewState: attendanceSession.reviewState,
          cutoffKind: attendanceSession.cutoffKind,
          expectedStartAt: attendanceSession.expectedStartAt,
          expectedEndAt: attendanceSession.expectedEndAt,
          lateStartGraceMinutes: attendanceSession.lateStartGraceMinutes,
          earlyStartGraceMinutes: attendanceSession.earlyStartGraceMinutes,
          awaitingClockUnblock: awaitingClockUnblockSql,
        })
        .from(attendanceSession)
        .where(
          and(
            inArray(attendanceSession.employeeId, uniqueIds),
            gte(attendanceSession.workDate, prevDay),
            lte(attendanceSession.workDate, nextDay),
          ),
        )
        .orderBy(asc(attendanceSession.startedAt), asc(attendanceSession.id))
    : []

  const result = new Map<string, AttendanceSessionInput[]>()
  for (const {
    employeeId,
    cutoffKind,
    expectedStartAt,
    expectedEndAt,
    lateStartGraceMinutes,
    earlyStartGraceMinutes,
    ...row
  } of rows) {
    const bucket = result.get(employeeId) ?? []
    bucket.push({
      ...row,
      attendanceCheck: {
        cutoffKind,
        expectedStartAt,
        expectedEndAt,
        lateStartGraceMinutes,
        earlyStartGraceMinutes,
      },
    })
    result.set(employeeId, bucket)
  }
  return result
}

export async function readApprovedLeavesInMonthBatch(
  tx: PayrollTransaction,
  userIds: string[],
  startDate: string,
  endDate: string,
) {
  const uniqueIds = [...new Set(userIds)]
  const rows = uniqueIds.length
    ? await tx
        .select({
          requesterId: leaveRequest.requesterId,
          kind: leaveRequest.kind,
          startDate: leaveRequest.startDate,
          endDate: leaveRequest.endDate,
        })
        .from(leaveRequest)
        .where(
          and(
            inArray(leaveRequest.requesterId, uniqueIds),
            eq(leaveRequest.status, 'approved'),
            // An early leave is not an absence; the day's attendance is reviewed as usual.
            ne(leaveRequest.kind, 'early_leave'),
            lte(leaveRequest.startDate, endDate),
            or(
              isNull(leaveRequest.endDate),
              gte(leaveRequest.endDate, startDate),
            ),
          ),
        )
    : []

  const result = new Map<
    string,
    Array<Omit<(typeof rows)[number], 'requesterId'>>
  >()
  for (const { requesterId, ...row } of rows) {
    const bucket = result.get(requesterId) ?? []
    bucket.push(row)
    result.set(requesterId, bucket)
  }
  return result
}

export async function readEmployeesMonthDecisions(
  tx: PayrollTransaction,
  employeeIds: string[],
  month: string,
) {
  const uniqueIds = [...new Set(employeeIds)]
  const rows = uniqueIds.length
    ? await tx
        .select({
          employeeId: payrollAttendanceDecision.employeeId,
          itemKey: payrollAttendanceDecision.itemKey,
          version: payrollAttendanceDecision.version,
          action: payrollAttendanceDecision.action,
          sourceHash: payrollAttendanceDecision.sourceHash,
          calculatedSeconds: payrollAttendanceDecision.calculatedSeconds,
          overrideSeconds: payrollAttendanceDecision.overrideSeconds,
          calculatedAmountMinor:
            payrollAttendanceDecision.calculatedAmountMinor,
          overrideAmountMinor: payrollAttendanceDecision.overrideAmountMinor,
          note: payrollAttendanceDecision.note,
          reason: payrollAttendanceDecision.reason,
          createdAt: payrollAttendanceDecision.createdAt,
          actorName: user.name,
        })
        .from(payrollAttendanceDecision)
        .innerJoin(user, eq(user.id, payrollAttendanceDecision.actorId))
        .where(
          and(
            inArray(payrollAttendanceDecision.employeeId, uniqueIds),
            eq(payrollAttendanceDecision.month, `${month}-01`),
          ),
        )
        .orderBy(
          asc(payrollAttendanceDecision.itemKey),
          desc(payrollAttendanceDecision.version),
        )
    : []

  const result = new Map<
    string,
    Array<Omit<(typeof rows)[number], 'employeeId'>>
  >()
  for (const { employeeId, ...row } of rows) {
    const bucket = result.get(employeeId) ?? []
    bucket.push(row)
    result.set(employeeId, bucket)
  }
  return result
}

export async function latestDecisionVersion(
  tx: PayrollTransaction,
  employeeId: string,
  month: string,
  itemKey: string,
) {
  const [{ value }] = await tx
    .select({ value: max(payrollAttendanceDecision.version) })
    .from(payrollAttendanceDecision)
    .where(
      and(
        eq(payrollAttendanceDecision.employeeId, employeeId),
        eq(payrollAttendanceDecision.month, `${month}-01`),
        eq(payrollAttendanceDecision.itemKey, itemKey),
      ),
    )
  return value ?? 0
}

/** Whether any revision of this item converted it into a manual line, so it cannot be paid twice. */
export async function hasConversion(
  tx: PayrollTransaction,
  employeeId: string,
  month: string,
  itemKey: string,
) {
  const rows = await tx
    .select({ id: payrollAttendanceDecision.id })
    .from(payrollAttendanceDecision)
    .where(
      and(
        eq(payrollAttendanceDecision.employeeId, employeeId),
        eq(payrollAttendanceDecision.month, `${month}-01`),
        eq(payrollAttendanceDecision.itemKey, itemKey),
        eq(payrollAttendanceDecision.action, 'converted'),
      ),
    )
    .limit(1)
  return rows.length > 0
}

export function decisionRetry(
  tx: PayrollTransaction,
  actorId: string,
  requestId: string,
) {
  return tx
    .select({
      commandHash: payrollAttendanceDecision.commandHash,
      version: payrollAttendanceDecision.version,
    })
    .from(payrollAttendanceDecision)
    .where(
      and(
        eq(payrollAttendanceDecision.actorId, actorId),
        eq(payrollAttendanceDecision.requestId, requestId),
      ),
    )
    .limit(1)
}

export function insertAttendancePayrollDecision(
  tx: PayrollTransaction,
  values: typeof payrollAttendanceDecision.$inferInsert,
) {
  return tx.insert(payrollAttendanceDecision).values(values)
}

/** The signed-in person's own employee record, matched by the session's user id. */
export async function ownEmployee(tx: PayrollTransaction, userId: string) {
  return (
    await tx
      .select({
        employeeId: employee.id,
        userId: employee.userId,
        fullName: employee.fullName,
      })
      .from(employee)
      .where(eq(employee.userId, userId))
  ).at(0)
}

export function listReviewEmployees(
  tx: PayrollTransaction,
  q: string,
  limit = 1000,
) {
  const term = q.trim()
  const pattern = term ? `%${term.replace(/[\\%_]/g, '\\$&')}%` : null
  return tx
    .select({
      employeeId: employee.id,
      userId: employee.userId,
      fullName: employee.fullName,
    })
    .from(employee)
    .where(
      pattern
        ? or(
            ilike(employee.fullName, pattern),
            ilike(employee.username, pattern),
          )
        : undefined,
    )
    .orderBy(asc(employee.fullName), asc(employee.id))
    .limit(limit)
}

export async function lockDecisionCommand(
  tx: PayrollTransaction,
  actorId: string,
  requestId: string,
) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('payroll-attendance-decision'), hashtext(${`${actorId}:${requestId}`}))`,
  )
}
