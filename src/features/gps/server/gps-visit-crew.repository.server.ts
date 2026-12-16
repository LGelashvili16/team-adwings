import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  ne,
  notInArray,
  sql,
} from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '#/db'
import {
  employee,
  gpsJobVisit,
  gpsJobVisitCrew,
  gpsJobVisitCrewChange,
  job,
  user,
} from '#/db/schema'
import type {
  GpsVisitCrewChangeSource,
  GpsVisitCrewOutcome,
} from '#/db/schema/gps/gps-geofence.schema'

export const transactGpsCrew = db.transaction.bind(db)
export type GpsCrewTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]

const visitProjection = {
  id: gpsJobVisit.id,
  jobId: gpsJobVisit.jobId,
  deviceId: gpsJobVisit.deviceId,
  jobTitle: job.title,
  workDate: gpsJobVisit.workDate,
  timezone: gpsJobVisit.timezone,
  confirmedEntryAt: gpsJobVisit.confirmedEntryAt,
  confirmedExitAt: gpsJobVisit.confirmedExitAt,
  onSiteSeconds: gpsJobVisit.onSiteSeconds,
  status: gpsJobVisit.status,
}

export async function readVisit(tx: GpsCrewTransaction, visitId: string) {
  return (
    (
      await tx
        .select(visitProjection)
        .from(gpsJobVisit)
        .innerJoin(job, eq(job.id, gpsJobVisit.jobId))
        .where(eq(gpsJobVisit.id, visitId))
    ).at(0) ?? null
  )
}

/** Locks the visit so its crew and on-site seconds cannot change under a correction. */
export async function lockVisit(tx: GpsCrewTransaction, visitId: string) {
  return (
    (
      await tx
        .select({
          id: gpsJobVisit.id,
          onSiteSeconds: gpsJobVisit.onSiteSeconds,
        })
        .from(gpsJobVisit)
        .where(eq(gpsJobVisit.id, visitId))
        .for('update')
    ).at(0) ?? null
  )
}

/** Open visits of a job, locked, oldest first. */
export async function lockOpenJobVisits(tx: GpsCrewTransaction, jobId: string) {
  return tx
    .select({
      id: gpsJobVisit.id,
      jobId: gpsJobVisit.jobId,
      deviceId: gpsJobVisit.deviceId,
      confirmedEntryAt: gpsJobVisit.confirmedEntryAt,
      onSiteSeconds: gpsJobVisit.onSiteSeconds,
    })
    .from(gpsJobVisit)
    .where(
      and(eq(gpsJobVisit.jobId, jobId), isNull(gpsJobVisit.confirmedExitAt)),
    )
    .orderBy(asc(gpsJobVisit.confirmedEntryAt))
    .for('update')
}

export async function crewRows(
  tx: GpsCrewTransaction,
  visitId: string,
  lock = false,
) {
  const query = tx
    .select({
      id: gpsJobVisitCrew.id,
      employeeId: gpsJobVisitCrew.employeeId,
      userId: gpsJobVisitCrew.userId,
      name: employee.fullName,
      outcome: gpsJobVisitCrew.outcome,
      revision: gpsJobVisitCrew.revision,
    })
    .from(gpsJobVisitCrew)
    .innerJoin(employee, eq(employee.id, gpsJobVisitCrew.employeeId))
    .where(eq(gpsJobVisitCrew.visitId, visitId))
    .orderBy(asc(employee.fullName), asc(gpsJobVisitCrew.id))
  return lock ? query.for('update', { of: gpsJobVisitCrew }) : query
}

/** Employee rows of the given ids, with whether the account and employment are active. */
export async function employeesById(
  tx: GpsCrewTransaction,
  employeeIds: readonly string[],
) {
  if (!employeeIds.length) return []
  return tx
    .select({
      id: employee.id,
      userId: employee.userId,
      name: employee.fullName,
      active: sql<boolean>`${employee.status} = 'active' and ${user.accessState} = 'active'`,
    })
    .from(employee)
    .innerJoin(user, eq(user.id, employee.userId))
    .where(inArray(employee.id, [...employeeIds]))
}

/** Employee rows of the given accounts, with whether the account and employment are active. */
export async function employeesByUserId(
  tx: GpsCrewTransaction,
  userIds: readonly string[],
) {
  if (!userIds.length) return []
  return tx
    .select({
      id: employee.id,
      userId: employee.userId,
      name: employee.fullName,
      active: sql<boolean>`${employee.status} = 'active' and ${user.accessState} = 'active'`,
    })
    .from(employee)
    .innerJoin(user, eq(user.id, employee.userId))
    .where(inArray(employee.userId, [...userIds]))
}

/** Active employees not counted on the visit, by name: the people HR may add. */
export async function candidateEmployees(
  tx: GpsCrewTransaction,
  excludedEmployeeIds: readonly string[],
) {
  return tx
    .select({ employeeId: employee.id, name: employee.fullName })
    .from(employee)
    .innerJoin(user, eq(user.id, employee.userId))
    .where(
      and(
        eq(employee.status, 'active'),
        eq(user.accessState, 'active'),
        excludedEmployeeIds.length
          ? notInArray(employee.id, [...excludedEmployeeIds])
          : undefined,
      ),
    )
    .orderBy(asc(employee.fullName), asc(employee.id))
    .limit(500)
}

export async function setCrewOutcome(
  tx: GpsCrewTransaction,
  rowId: string,
  values: {
    outcome: GpsVisitCrewOutcome
    revision: number
    onSiteSeconds?: number
  },
) {
  return tx
    .update(gpsJobVisitCrew)
    .set({ ...values, updatedAt: new Date() })
    .where(
      and(
        eq(gpsJobVisitCrew.id, rowId),
        ne(gpsJobVisitCrew.outcome, values.outcome),
      ),
    )
    .returning({ id: gpsJobVisitCrew.id })
}

export async function insertCrewRow(
  tx: GpsCrewTransaction,
  values: {
    visitId: string
    employeeId: string
    userId: string
    outcome: GpsVisitCrewOutcome
    onSiteSeconds: number
  },
) {
  await tx.insert(gpsJobVisitCrew).values(values)
}

export async function insertCrewChange(
  tx: GpsCrewTransaction,
  values: {
    visitId: string
    actorId: string
    source: GpsVisitCrewChangeSource
    removedEmployeeId: string | null
    addedEmployeeId: string | null
    reason: string
  },
) {
  await tx.insert(gpsJobVisitCrewChange).values(values)
}

export async function crewHistory(tx: GpsCrewTransaction, visitId: string) {
  const removed = alias(employee, 'removed_employee')
  const added = alias(employee, 'added_employee')
  return tx
    .select({
      id: gpsJobVisitCrewChange.id,
      createdAt: gpsJobVisitCrewChange.createdAt,
      source: gpsJobVisitCrewChange.source,
      actorName: user.name,
      removedName: removed.fullName,
      addedName: added.fullName,
      reason: gpsJobVisitCrewChange.reason,
    })
    .from(gpsJobVisitCrewChange)
    .innerJoin(user, eq(user.id, gpsJobVisitCrewChange.actorId))
    .leftJoin(removed, eq(removed.id, gpsJobVisitCrewChange.removedEmployeeId))
    .leftJoin(added, eq(added.id, gpsJobVisitCrewChange.addedEmployeeId))
    .where(eq(gpsJobVisitCrewChange.visitId, visitId))
    .orderBy(
      desc(gpsJobVisitCrewChange.createdAt),
      desc(gpsJobVisitCrewChange.id),
    )
    .limit(50)
}
