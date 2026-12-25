import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
} from 'drizzle-orm'
import type { db } from '#/db'
import {
  businessTrip,
  businessTripDrive,
  businessTripEvent,
  businessTripMember,
  businessTripStop,
  companyOffice,
  employee,
  leaveRequest,
  user,
} from '#/db/schema'
import { parseRoles } from '#/lib/authorization/permissions'
import type {
  BusinessTripSearch,
  TripCandidateSearch,
} from '../business-trips.schemas'

export type BusinessTripTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]
/** The database client or an open transaction; reads work with either. */
export type BusinessTripReader = typeof db | BusinessTripTransaction
type Reader = BusinessTripReader

export const BUSINESS_TRIP_PAGE_SIZE = 20

function likePattern(value: string) {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`
}

/** One page of trips, newest first; search covers the title, stop names and people's names. */
export async function listTrips(reader: Reader, search: BusinessTripSearch) {
  const page = search.page ?? 1
  const status = search.status ?? 'active'
  const pattern = search.q ? likePattern(search.q) : null
  const where = and(
    status === 'all' ? undefined : eq(businessTrip.status, status),
    pattern
      ? or(
          ilike(businessTrip.title, pattern),
          exists(
            reader
              .select({ one: sql`1` })
              .from(businessTripStop)
              .where(
                and(
                  eq(businessTripStop.tripId, businessTrip.id),
                  ilike(businessTripStop.label, pattern),
                ),
              ),
          ),
          exists(
            reader
              .select({ one: sql`1` })
              .from(businessTripMember)
              .innerJoin(
                employee,
                eq(employee.id, businessTripMember.employeeId),
              )
              .where(
                and(
                  eq(businessTripMember.tripId, businessTrip.id),
                  ilike(employee.fullName, pattern),
                ),
              ),
          ),
        )
      : undefined,
  )
  const [{ total }] = await reader
    .select({ total: count() })
    .from(businessTrip)
    .where(where)
  const rows = await reader
    .select({
      id: businessTrip.id,
      title: businessTrip.title,
      startDate: businessTrip.startDate,
      endDate: businessTrip.endDate,
      status: businessTrip.status,
      dailyAllowanceMinor: businessTrip.dailyAllowanceMinor,
    })
    .from(businessTrip)
    .where(where)
    .orderBy(desc(businessTrip.startDate), desc(businessTrip.id))
    .limit(BUSINESS_TRIP_PAGE_SIZE)
    .offset((page - 1) * BUSINESS_TRIP_PAGE_SIZE)
  const ids = rows.map((row) => row.id)
  const stops =
    ids.length === 0
      ? []
      : await reader
          .select({
            tripId: businessTripStop.tripId,
            label: businessTripStop.label,
          })
          .from(businessTripStop)
          .where(inArray(businessTripStop.tripId, ids))
          .orderBy(asc(businessTripStop.position))
  const members =
    ids.length === 0
      ? []
      : await reader
          .select({ tripId: businessTripMember.tripId, total: count() })
          .from(businessTripMember)
          .where(inArray(businessTripMember.tripId, ids))
          .groupBy(businessTripMember.tripId)
  return {
    total,
    page,
    records: rows.map((row) => ({
      ...row,
      stopLabels: stops
        .filter((stop) => stop.tripId === row.id)
        .map((stop) => stop.label),
      memberCount:
        members.find((member) => member.tripId === row.id)?.total ?? 0,
    })),
  }
}

/** The trip row; locked for update inside a write transaction. */
export async function readTrip(reader: Reader, tripId: string, lock: boolean) {
  const query = reader
    .select()
    .from(businessTrip)
    .where(eq(businessTrip.id, tripId))
  return (lock ? await query.for('update') : await query).at(0) ?? null
}

export async function readStops(reader: Reader, tripId: string) {
  return reader
    .select()
    .from(businessTripStop)
    .where(eq(businessTripStop.tripId, tripId))
    .orderBy(asc(businessTripStop.position), asc(businessTripStop.id))
}

export async function readDrives(reader: Reader, tripId: string) {
  return reader
    .select()
    .from(businessTripDrive)
    .where(eq(businessTripDrive.tripId, tripId))
}

export async function readMembers(reader: Reader, tripId: string) {
  return reader
    .select({
      employeeId: businessTripMember.employeeId,
      fullName: employee.fullName,
      startDate: businessTripMember.startDate,
      endDate: businessTripMember.endDate,
    })
    .from(businessTripMember)
    .innerJoin(employee, eq(employee.id, businessTripMember.employeeId))
    .where(eq(businessTripMember.tripId, tripId))
    .orderBy(asc(employee.fullName), asc(employee.id))
}

export async function readHistory(reader: Reader, tripId: string) {
  return reader
    .select({
      id: businessTripEvent.id,
      action: businessTripEvent.action,
      reason: businessTripEvent.reason,
      actorName: user.name,
      createdAt: businessTripEvent.createdAt,
    })
    .from(businessTripEvent)
    .innerJoin(user, eq(user.id, businessTripEvent.actorId))
    .where(eq(businessTripEvent.tripId, tripId))
    .orderBy(desc(businessTripEvent.id))
    .limit(200)
}

/** The office in force: the newest revision, or null before the office is set on the jobs map. */
export async function currentOffice(reader: Reader) {
  return (
    (
      await reader
        .select({
          version: companyOffice.version,
          latitude: companyOffice.latitude,
          longitude: companyOffice.longitude,
        })
        .from(companyOffice)
        .orderBy(desc(companyOffice.version))
        .limit(1)
    ).at(0) ?? null
  )
}

/**
 * Locks the employee rows of the people on a trip, in id order so two saves never deadlock.
 * Two saves that share a person then run one after the other, so the overlap check below sees
 * the other trip and a person cannot be booked twice (decision 12).
 */
/** Account of each employee, for notifying people taken off a trip. */
export async function employeeAccounts(
  reader: Reader,
  employeeIds: readonly string[],
) {
  if (employeeIds.length === 0) return []
  return reader
    .select({ id: employee.id, userId: employee.userId })
    .from(employee)
    .where(inArray(employee.id, [...employeeIds]))
}

export async function lockEmployees(
  tx: BusinessTripTransaction,
  employeeIds: readonly string[],
) {
  if (employeeIds.length === 0) return []
  return tx
    .select({
      id: employee.id,
      userId: employee.userId,
      fullName: employee.fullName,
      status: employee.status,
    })
    .from(employee)
    .where(inArray(employee.id, [...employeeIds]))
    .orderBy(asc(employee.id))
    .for('update')
}

/**
 * Takes the per-account lock leave review takes before it approves (`leave:<user id>`, see
 * `lockRequester` in the leave repository), in a fixed order. A trip save and a leave approval
 * for the same person then run one after the other, so each sees the other's result and a day
 * can never end up both on a trip and on approved leave (decision 12).
 */
export async function lockLeaveOfUsers(
  tx: BusinessTripTransaction,
  userIds: readonly string[],
) {
  for (const userId of [...new Set(userIds)].sort())
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`leave:${userId}`}, 0))`,
    )
}

/** Other active trips of these people that share a day with their dates on this trip. */
export async function findTripConflicts(
  tx: BusinessTripTransaction,
  members: readonly {
    employeeId: string
    startDate: string
    endDate: string
  }[],
  excludeTripId: string | null,
) {
  if (members.length === 0) return []
  const rows = await tx
    .select({
      employeeId: businessTripMember.employeeId,
      startDate: businessTripMember.startDate,
      endDate: businessTripMember.endDate,
      title: businessTrip.title,
    })
    .from(businessTripMember)
    .innerJoin(businessTrip, eq(businessTrip.id, businessTripMember.tripId))
    .where(
      and(
        eq(businessTrip.status, 'active'),
        excludeTripId ? ne(businessTrip.id, excludeTripId) : undefined,
        inArray(
          businessTripMember.employeeId,
          members.map((member) => member.employeeId),
        ),
      ),
    )
  return rows.filter((row) =>
    members.some(
      (member) =>
        member.employeeId === row.employeeId &&
        member.startDate <= row.endDate &&
        row.startDate <= member.endDate,
    ),
  )
}

/**
 * Approved absences (vacation, sick leave, day off, unpaid leave) of these accounts that share a
 * day with their trip dates. An early leave is not an absence, so it does not conflict.
 */
export async function findLeaveConflicts(
  tx: BusinessTripTransaction,
  members: readonly { userId: string; startDate: string; endDate: string }[],
) {
  if (members.length === 0) return []
  const first = members.reduce(
    (min, member) => (member.startDate < min ? member.startDate : min),
    members[0].startDate,
  )
  const last = members.reduce(
    (max, member) => (member.endDate > max ? member.endDate : max),
    members[0].endDate,
  )
  const rows = await tx
    .select({
      userId: leaveRequest.requesterId,
      startDate: leaveRequest.startDate,
      endDate: leaveRequest.endDate,
    })
    .from(leaveRequest)
    .where(
      and(
        eq(leaveRequest.status, 'approved'),
        ne(leaveRequest.kind, 'early_leave'),
        inArray(
          leaveRequest.requesterId,
          members.map((member) => member.userId),
        ),
        lte(leaveRequest.startDate, last),
        or(isNull(leaveRequest.endDate), gte(leaveRequest.endDate, first)),
      ),
    )
  return rows.filter((row) =>
    members.some(
      (member) =>
        member.userId === row.userId &&
        row.startDate <= member.endDate &&
        (row.endDate === null || member.startDate <= row.endDate),
    ),
  )
}

/** Active trips of an account that share a day with a range; used before approving leave. */
export async function findTripsOfUserInRange(
  reader: Reader,
  userId: string,
  startDate: string,
  endDate: string | null,
) {
  return reader
    .select({ title: businessTrip.title })
    .from(businessTripMember)
    .innerJoin(businessTrip, eq(businessTrip.id, businessTripMember.tripId))
    .innerJoin(employee, eq(employee.id, businessTripMember.employeeId))
    .where(
      and(
        eq(employee.userId, userId),
        eq(businessTrip.status, 'active'),
        endDate ? lte(businessTripMember.startDate, endDate) : undefined,
        gte(businessTripMember.endDate, startDate),
      ),
    )
    .limit(1)
}

/**
 * Each listed employee's days on active trips that share a day with the range: one row per person
 * and trip, with the person's own dates (not clipped to the range). Attendance marks these days
 * (decision 16). Uses the `business_trip_member_employee_dates` index.
 */
export async function readTripRangesOfEmployees(
  reader: Reader,
  employeeIds: ReadonlyArray<string>,
  startDate: string,
  endDate: string,
) {
  if (employeeIds.length === 0) return []
  return reader
    .select({
      employeeId: businessTripMember.employeeId,
      title: businessTrip.title,
      startDate: businessTripMember.startDate,
      endDate: businessTripMember.endDate,
    })
    .from(businessTripMember)
    .innerJoin(businessTrip, eq(businessTrip.id, businessTripMember.tripId))
    .where(
      and(
        inArray(businessTripMember.employeeId, [...employeeIds]),
        eq(businessTrip.status, 'active'),
        lte(businessTripMember.startDate, endDate),
        gte(businessTripMember.endDate, startDate),
      ),
    )
    .orderBy(
      asc(businessTripMember.employeeId),
      asc(businessTripMember.startDate),
    )
}

/**
 * Active employees with any of the chosen field roles whose name, username or job title matches,
 * for the trip's employee picker: at most 50, alphabetically, with the total match count. Roles
 * are the account's stored roles, so HR, administrators and owners never appear.
 */
/** `actorId` is left out: nobody adds themselves to a trip. */
export async function searchCandidates(
  reader: Reader,
  search: TripCandidateSearch,
  actorId: string,
) {
  const pattern = search.q ? likePattern(search.q) : null
  const where = and(
    eq(employee.status, 'active'),
    eq(user.accessState, 'active'),
    ne(user.id, actorId),
    sql`string_to_array(${user.roles}, ',') && ARRAY[${sql.join(
      search.roles.map((role) => sql`${role}`),
      sql`, `,
    )}]::text[]`,
    pattern
      ? or(
          ilike(employee.fullName, pattern),
          ilike(employee.username, pattern),
          ilike(employee.jobTitle, pattern),
        )
      : undefined,
  )
  const [{ total }] = await reader
    .select({ total: count() })
    .from(employee)
    .innerJoin(user, eq(user.id, employee.userId))
    .where(where)
  const rows = await reader
    .select({
      employeeId: employee.id,
      fullName: employee.fullName,
      jobTitle: employee.jobTitle,
      roles: user.roles,
    })
    .from(employee)
    .innerJoin(user, eq(user.id, employee.userId))
    .where(where)
    .orderBy(asc(employee.fullName), asc(employee.id))
    .limit(50)
  return {
    total,
    items: rows.map((row) => ({ ...row, roles: parseRoles(row.roles) })),
  }
}

/** Every active trip membership of these people that touches the range, for payroll. */
export async function readPayrollMemberships(
  reader: Reader,
  employeeIds: readonly string[],
  startDate: string,
  endDate: string,
) {
  if (employeeIds.length === 0) return []
  return reader
    .select({
      employeeId: businessTripMember.employeeId,
      startDate: businessTripMember.startDate,
      endDate: businessTripMember.endDate,
      tripId: businessTrip.id,
      title: businessTrip.title,
      dailyAllowanceMinor: businessTrip.dailyAllowanceMinor,
      originLabel: businessTrip.originLabel,
    })
    .from(businessTripMember)
    .innerJoin(businessTrip, eq(businessTrip.id, businessTripMember.tripId))
    .where(
      and(
        eq(businessTrip.status, 'active'),
        inArray(businessTripMember.employeeId, [...employeeIds]),
        lte(businessTripMember.startDate, endDate),
        gte(businessTripMember.endDate, startDate),
      ),
    )
}

export async function readStopsOfTrips(
  reader: Reader,
  tripIds: readonly string[],
) {
  if (tripIds.length === 0) return []
  return reader
    .select()
    .from(businessTripStop)
    .where(inArray(businessTripStop.tripId, [...tripIds]))
    .orderBy(asc(businessTripStop.position), asc(businessTripStop.id))
}

export async function readDrivesOfTrips(
  reader: Reader,
  tripIds: readonly string[],
) {
  if (tripIds.length === 0) return []
  return reader
    .select()
    .from(businessTripDrive)
    .where(inArray(businessTripDrive.tripId, [...tripIds]))
}

/** The account's active trip covering `date`, with its stops; null when there is none. */
export async function readTripOfUserOn(
  reader: Reader,
  userId: string,
  date: string,
) {
  const row = (
    await reader
      .select({
        tripId: businessTrip.id,
        title: businessTrip.title,
        startDate: businessTripMember.startDate,
        endDate: businessTripMember.endDate,
      })
      .from(businessTripMember)
      .innerJoin(businessTrip, eq(businessTrip.id, businessTripMember.tripId))
      .innerJoin(employee, eq(employee.id, businessTripMember.employeeId))
      .where(
        and(
          eq(employee.userId, userId),
          eq(businessTrip.status, 'active'),
          lte(businessTripMember.startDate, date),
          gte(businessTripMember.endDate, date),
        ),
      )
      .limit(1)
  ).at(0)
  if (!row) return null
  return { ...row, stops: await readStops(reader, row.tripId) }
}
