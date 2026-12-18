import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
} from 'drizzle-orm'
import { db } from '#/db'
import {
  companyNonWorkingDay,
  companySchedule,
  companyScheduleDay,
  companyScheduleAudit,
  user,
  employee,
  employeeWorkSchedule,
  employeeWorkLocation,
} from '#/db/schema'
import type { CompanySchedule } from '../scheduling.schemas'
import {
  companyLocalDate,
  isoWeekday,
  sameWorkingWeek,
} from '../scheduling.rules'
import type { CompanyWorkday, WorkLocationPlan } from '../scheduling.types'
import { employeeWorkingWeekSchema } from '../scheduling.schemas'

export type ScheduleTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]
export const transactSchedules = db.transaction.bind(db)

export async function readWorkLocationPlan(
  tx: ScheduleTransaction,
  userId: string,
  today: string,
): Promise<WorkLocationPlan> {
  const rows = await tx
    .select({
      weekday: employeeWorkLocation.weekday,
      date: employeeWorkLocation.date,
      remote: employeeWorkLocation.remote,
    })
    .from(employeeWorkLocation)
    .innerJoin(employee, eq(employee.id, employeeWorkLocation.employeeId))
    .where(
      and(
        eq(employee.userId, userId),
        or(
          isNotNull(employeeWorkLocation.weekday),
          gte(employeeWorkLocation.date, today),
        ),
      ),
    )
    .orderBy(asc(employeeWorkLocation.weekday), asc(employeeWorkLocation.date))
    .limit(27)
  return {
    today,
    remoteWeekdays: rows.flatMap((row) =>
      row.weekday === null ? [] : [row.weekday],
    ),
    overrides: rows.flatMap((row) =>
      row.date === null ? [] : [{ date: row.date, remote: row.remote }],
    ),
  }
}

export async function readClockEmployeeId(
  tx: ScheduleTransaction,
  userId: string,
) {
  const rows = await tx
    .select({ id: employee.id })
    .from(employee)
    .where(eq(employee.userId, userId))
  return rows.at(0)?.id
}

export async function readRemoteFlag(
  tx: ScheduleTransaction,
  employeeId: string,
  date: string,
) {
  const rows = await tx
    .select({ remote: employeeWorkLocation.remote })
    .from(employeeWorkLocation)
    .where(
      and(
        eq(employeeWorkLocation.employeeId, employeeId),
        or(
          eq(employeeWorkLocation.date, date),
          eq(employeeWorkLocation.weekday, isoWeekday(date)),
        ),
      ),
    )
    .orderBy(sql`${employeeWorkLocation.date} is null`)
    .limit(1)
  return rows.at(0)?.remote ?? false
}

export async function readRemoteWorkdayEmployeeIds(
  tx: ScheduleTransaction,
  workday: CompanyWorkday,
  employeeIds: Array<string>,
): Promise<Set<string>> {
  if (!employeeIds.length || !workday.effectiveFrom) return new Set()
  const weekday = isoWeekday(workday.date)
  const locationRows = await tx
    .select({
      employeeId: employeeWorkLocation.employeeId,
      date: employeeWorkLocation.date,
      remote: employeeWorkLocation.remote,
    })
    .from(employeeWorkLocation)
    .where(
      and(
        inArray(employeeWorkLocation.employeeId, employeeIds),
        or(
          eq(employeeWorkLocation.date, workday.date),
          eq(employeeWorkLocation.weekday, weekday),
        ),
      ),
    )
  const effectiveRemote = new Map<string, { remote: boolean; dated: boolean }>()
  for (const row of locationRows) {
    const dated = row.date !== null
    const existing = effectiveRemote.get(row.employeeId)
    if (!existing || (dated && !existing.dated))
      effectiveRemote.set(row.employeeId, { remote: row.remote, dated })
  }
  const candidates = [...effectiveRemote.entries()].flatMap(
    ([employeeId, value]) => (value.remote ? [employeeId] : []),
  )
  if (!candidates.length) return new Set()
  const assignments = await tx
    .select({
      employeeId: employeeWorkSchedule.employeeId,
      days: employeeWorkSchedule.days,
    })
    .from(employeeWorkSchedule)
    .where(inArray(employeeWorkSchedule.employeeId, candidates))
  const byEmployee = new Map(
    assignments.map((row) => [row.employeeId, row.days]),
  )
  const result = new Set<string>()
  const customShifts = new Map<
    string,
    { start: string; end: string; employeeIds: Array<string> }
  >()
  for (const employeeId of candidates) {
    const days = byEmployee.get(employeeId)
    if (!days) {
      if (workday.kind === 'scheduled') result.add(employeeId)
      continue
    }
    const parsed = employeeWorkingWeekSchema.safeParse(days)
    if (!parsed.success) continue
    const hours = parsed.data.find((day) => day.weekday === weekday)?.hours
    if (!hours) continue
    const key = `${hours.start}-${hours.end}`
    const group = customShifts.get(key)
    if (group) group.employeeIds.push(employeeId)
    else customShifts.set(key, { ...hours, employeeIds: [employeeId] })
  }
  for (const shift of customShifts.values()) {
    // Verify local-time validity on DST transitions, matching employeeWorkdayAt.
    const start = sql`(${workday.date}::date + ${shift.start}::time) at time zone ${workday.timezone}`
    const end = sql`(${workday.date}::date + ${shift.end}::time) at time zone ${workday.timezone}`
    const valid = (
      await tx.execute<{ valid: boolean }>(
        sql`select to_char((${start}) at time zone ${workday.timezone}, 'HH24:MI') = ${shift.start} and to_char((${end}) at time zone ${workday.timezone}, 'HH24:MI') = ${shift.end} and (${end}) > (${start}) as valid`,
      )
    ).rows.at(0)?.valid
    if (valid)
      for (const employeeId of shift.employeeIds) result.add(employeeId)
  }
  return result
}

/** The employee account transaction locks the target before replacing location entries. */
export async function replaceRemoteWeekdays(
  tx: ScheduleTransaction,
  employeeId: string,
  weekdays: Array<number>,
) {
  const filter = and(
    eq(employeeWorkLocation.employeeId, employeeId),
    isNotNull(employeeWorkLocation.weekday),
  )
  const rows = await tx
    .select({ weekday: employeeWorkLocation.weekday })
    .from(employeeWorkLocation)
    .where(filter)
  if (
    rows.length === weekdays.length &&
    weekdays.every((day) => rows.some((row) => row.weekday === day))
  )
    return false
  await tx.delete(employeeWorkLocation).where(filter)
  if (weekdays.length)
    await tx
      .insert(employeeWorkLocation)
      .values(
        weekdays.map((weekday) => ({ employeeId, weekday, remote: true })),
      )
  return true
}

export async function setWorkLocationOverride(
  tx: ScheduleTransaction,
  employeeId: string,
  date: string,
  remote: boolean | null,
) {
  if (remote === null) {
    const removed = await tx
      .delete(employeeWorkLocation)
      .where(
        and(
          eq(employeeWorkLocation.employeeId, employeeId),
          eq(employeeWorkLocation.date, date),
        ),
      )
      .returning({ date: employeeWorkLocation.date })
    return removed.length > 0
  }
  const saved = await tx
    .insert(employeeWorkLocation)
    .values({ employeeId, date, remote })
    .onConflictDoUpdate({
      target: [employeeWorkLocation.employeeId, employeeWorkLocation.date],
      set: { remote },
      setWhere: sql`${employeeWorkLocation.remote} is distinct from ${remote}`,
    })
    .returning({ date: employeeWorkLocation.date })
  return saved.length > 0
}

export async function insertEmployeeWeek(
  tx: ScheduleTransaction,
  employeeId: string,
  days: typeof employeeWorkSchedule.$inferInsert.days,
  actorId: string,
) {
  await tx
    .insert(employeeWorkSchedule)
    .values({ employeeId, days, assignedBy: actorId })
}

/** Locks the existing row so concurrent edits of one employee cannot interleave; returns whether the stored week changed. */
export async function replaceEmployeeWeek(
  tx: ScheduleTransaction,
  employeeId: string,
  days: typeof employeeWorkSchedule.$inferInsert.days | null,
  actorId: string,
) {
  const existing = (
    await tx
      .select({ days: employeeWorkSchedule.days })
      .from(employeeWorkSchedule)
      .where(eq(employeeWorkSchedule.employeeId, employeeId))
      .for('update')
  ).at(0)
  if (days === null) {
    if (!existing) return false
    await tx
      .delete(employeeWorkSchedule)
      .where(eq(employeeWorkSchedule.employeeId, employeeId))
    return true
  }
  if (existing && sameWorkingWeek(existing.days, days)) return false
  await tx
    .insert(employeeWorkSchedule)
    .values({ employeeId, days, assignedBy: actorId })
    .onConflictDoUpdate({
      target: employeeWorkSchedule.employeeId,
      set: { days, assignedBy: actorId, createdAt: new Date() },
    })
  return true
}

/** Employee records are linked to accounts one to one, so the signed-in account identifies the assignment. */
export async function readEmployeeWeekByUser(
  tx: ScheduleTransaction,
  userId: string,
) {
  const row = (
    await tx
      .select({ days: employeeWorkSchedule.days })
      .from(employee)
      .innerJoin(
        employeeWorkSchedule,
        eq(employeeWorkSchedule.employeeId, employee.id),
      )
      .where(eq(employee.userId, userId))
      .limit(1)
  ).at(0)
  return row?.days ?? null
}

export async function readCurrentCompanyWeek(tx: ScheduleTransaction) {
  const today = (await companyWorkdayAt(new Date(), tx)).date
  const { current } = await readVersions(tx, today)
  const hydrated = (await hydrateVersions(tx, current ? [current] : [])).at(0)
  return hydrated?.days ?? null
}

export async function employeeWorkdayAt(
  now: Date,
  employeeId: string,
  tx: ScheduleTransaction,
  localDate?: string,
): Promise<CompanyWorkday> {
  const base = await companyWorkdayAt(now, tx, localDate)
  // Company-wide non-working dates override individual weeks as well.
  if (base.closureName) return base
  const assignment = (
    await tx
      .select()
      .from(employeeWorkSchedule)
      .where(eq(employeeWorkSchedule.employeeId, employeeId))
      .limit(1)
  ).at(0)
  if (!assignment) return base
  const empty: CompanyWorkday = {
    ...base,
    kind: 'unconfigured',
    start: null,
    end: null,
    startsAt: null,
    endsAt: null,
  }
  if (!base.effectiveFrom) return empty
  const parsed = employeeWorkingWeekSchema.safeParse(assignment.days)
  if (!parsed.success) return empty
  const weekday = new Date(`${base.date}T12:00:00Z`).getUTCDay() || 7
  const hours = parsed.data.find((day) => day.weekday === weekday)?.hours
  if (!hours) return { ...empty, kind: 'day_off' }
  const start = sql`(${base.date}::date + ${hours.start}::time) at time zone ${base.timezone}`
  const end = sql`(${base.date}::date + ${hours.end}::time) at time zone ${base.timezone}`
  const record = (
    await tx
      .select({
        startsAt: sql<Date>`${start}`.mapWith(companySchedule.createdAt),
        endsAt: sql<Date>`${end}`.mapWith(companySchedule.createdAt),
        valid: sql<boolean>`to_char((${start}) at time zone ${base.timezone}, 'HH24:MI') = ${hours.start} and to_char((${end}) at time zone ${base.timezone}, 'HH24:MI') = ${hours.end}`,
      })
      .from(employeeWorkSchedule)
      .where(eq(employeeWorkSchedule.employeeId, employeeId))
  ).at(0)
  if (!record?.valid || record.endsAt <= record.startsAt) return empty
  return {
    ...base,
    kind: 'scheduled',
    start: hours.start,
    end: hours.end,
    startsAt: record.startsAt.toISOString(),
    endsAt: record.endsAt.toISOString(),
  }
}

/** Shared singleton lock also serializes the first write, when there is no schedule row to lock. */
export async function lockScheduleTimeline(tx: ScheduleTransaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(812734, 1)`)
}

export async function currentAccount(tx: ScheduleTransaction, actorId: string) {
  // Share locks keep suspension/role and employment changes from racing this transaction.
  const identity = (
    await tx
      .select({
        roles: user.roles,
        permissionOverrides: user.permissionOverrides,
        state: user.accessState,
      })
      .from(user)
      .where(eq(user.id, actorId))
      .for('share')
  ).at(0)
  const person = (
    await tx
      .select({ status: employee.status })
      .from(employee)
      .where(eq(employee.userId, actorId))
      .for('share')
  ).at(0)
  return { identity, person }
}

export async function latestVersion(tx: ScheduleTransaction) {
  return (
    (
      await tx
        .select()
        .from(companySchedule)
        .orderBy(desc(companySchedule.effectiveFrom))
        .limit(1)
    ).at(0) ?? null
  )
}

export async function readVersions(tx: ScheduleTransaction, today: string) {
  const current =
    (
      await tx
        .select()
        .from(companySchedule)
        .where(lte(companySchedule.effectiveFrom, today))
        .orderBy(desc(companySchedule.effectiveFrom))
        .limit(1)
    ).at(0) ?? null
  const upcoming = await tx
    .select()
    .from(companySchedule)
    .where(gt(companySchedule.effectiveFrom, today))
    .orderBy(asc(companySchedule.effectiveFrom))
    .limit(21)
  return { current, upcoming }
}

export async function hydrateVersions(
  tx: ScheduleTransaction,
  versions: Array<typeof companySchedule.$inferSelect>,
): Promise<Array<CompanySchedule>> {
  if (!versions.length) return []
  const days = await tx
    .select()
    .from(companyScheduleDay)
    .where(
      inArray(
        companyScheduleDay.effectiveFrom,
        versions.map((version) => version.effectiveFrom),
      ),
    )
    .orderBy(asc(companyScheduleDay.weekday))
  return versions.map(({ createdAt: _, ...version }) => ({
    ...version,
    days: days
      .filter((day) => day.effectiveFrom === version.effectiveFrom)
      .map((day) => ({
        weekday: day.weekday,
        hours:
          day.startTime !== null && day.endTime !== null
            ? { start: day.startTime.slice(0, 5), end: day.endTime.slice(0, 5) }
            : null,
      })),
  }))
}

export async function insertVersion(
  tx: ScheduleTransaction,
  schedule: CompanySchedule,
  actorId: string,
  reason: string,
) {
  const { days, ...version } = schedule
  await tx.insert(companySchedule).values(version)
  await tx.insert(companyScheduleDay).values(
    days.map((day) => ({
      effectiveFrom: version.effectiveFrom,
      weekday: day.weekday,
      startTime: day.hours?.start ?? null,
      endTime: day.hours?.end ?? null,
    })),
  )
  await tx
    .insert(companyScheduleAudit)
    .values({ effectiveFrom: version.effectiveFrom, actorId, reason })
}

/** Private read interface for attendance; no administration or audit fields leave this boundary. */
export async function companyWorkdayAt(
  now: Date,
  connection: ScheduleTransaction,
  localDate?: string,
): Promise<CompanyWorkday> {
  // Match the schedule writer's exclusive lock so first-time configuration cannot change timezone/date between these reads.
  await connection.execute(sql`select pg_advisory_xact_lock_shared(812734, 1)`)
  const latest = (
    await connection
      .select({ timezone: companySchedule.timezone })
      .from(companySchedule)
      .orderBy(desc(companySchedule.effectiveFrom))
      .limit(1)
  ).at(0)
  const timezone = latest?.timezone ?? 'Asia/Tbilisi'
  const date = localDate ?? companyLocalDate(now, timezone)
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7
  const start = sql`(${date}::date + ${companyScheduleDay.startTime}) at time zone ${companySchedule.timezone}`
  const end = sql`(${date}::date + ${companyScheduleDay.endTime}) at time zone ${companySchedule.timezone}`
  const record = (
    await connection
      .select({
        effectiveFrom: companySchedule.effectiveFrom,
        start: companyScheduleDay.startTime,
        end: companyScheduleDay.endTime,
        startsAt: sql<Date>`${start}`.mapWith(companySchedule.createdAt),
        endsAt: sql<Date>`${end}`.mapWith(companySchedule.createdAt),
        // Reject nonexistent local times on spring-forward days. Ambiguous fall-back times use PostgreSQL's standard-time choice.
        valid: sql<boolean>`to_char((${start}) at time zone ${companySchedule.timezone}, 'HH24:MI:SS') = ${companyScheduleDay.startTime}::text and to_char((${end}) at time zone ${companySchedule.timezone}, 'HH24:MI:SS') = ${companyScheduleDay.endTime}::text`,
      })
      .from(companySchedule)
      .innerJoin(
        companyScheduleDay,
        and(
          eq(companySchedule.effectiveFrom, companyScheduleDay.effectiveFrom),
          eq(companyScheduleDay.weekday, weekday),
        ),
      )
      .where(lte(companySchedule.effectiveFrom, date))
      .orderBy(desc(companySchedule.effectiveFrom))
      .limit(1)
  ).at(0)
  const empty: CompanyWorkday = {
    date,
    timezone,
    kind: 'unconfigured',
    effectiveFrom: null,
    start: null,
    end: null,
    startsAt: null,
    endsAt: null,
  }
  if (!record) return empty
  const closure = await activeClosureName(connection, date)
  if (closure)
    return {
      ...empty,
      kind: 'day_off',
      effectiveFrom: record.effectiveFrom,
      closureName: closure,
    }
  if (!record.start || !record.end)
    return { ...empty, kind: 'day_off', effectiveFrom: record.effectiveFrom }
  if (!record.valid || record.endsAt <= record.startsAt) return empty
  return {
    date,
    timezone,
    kind: 'scheduled',
    effectiveFrom: record.effectiveFrom,
    start: record.start.slice(0, 5),
    end: record.end.slice(0, 5),
    startsAt: record.startsAt.toISOString(),
    endsAt: record.endsAt.toISOString(),
  }
}

/** Name of the active company-wide non-working day on a date, or null. */
async function activeClosureName(
  connection: ScheduleTransaction,
  date: string,
) {
  const row = (
    await connection
      .select({ name: companyNonWorkingDay.name })
      .from(companyNonWorkingDay)
      .where(
        and(
          eq(companyNonWorkingDay.date, date),
          isNull(companyNonWorkingDay.removedAt),
        ),
      )
      .limit(1)
  ).at(0)
  return row?.name ?? null
}

/** Bounded inclusive dates for paid-vacation charging. The caller owns authorization and the employee lock. */
export async function vacationWorkingDates(
  tx: ScheduleTransaction,
  userId: string,
  startDate: string,
  endDate: string,
) {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(812734, 1)`)
  const result = await tx.execute<{
    date: string
    working: boolean
    configured: boolean
  }>(sql`
    select dates.day::date::text as date, version.effective_from is not null as configured,
      case when assignment.days is not null then exists (
        select 1 from jsonb_array_elements(assignment.days) item
        where (item->>'weekday')::int = extract(isodow from dates.day)::int and item->'hours' <> 'null'::jsonb
      ) else weekday.start_time is not null and weekday.end_time is not null end
      -- Company-wide non-working dates are never charged as vacation days.
      and not exists (select 1 from company_non_working_day closure
        where closure.date = dates.day::date and closure.removed_at is null) as working
    from generate_series(${startDate}::date, ${endDate}::date, '1 day'::interval) dates(day)
    left join lateral (select effective_from from company_schedule where effective_from <= dates.day::date order by effective_from desc limit 1) version on true
    left join company_schedule_day weekday on weekday.effective_from = version.effective_from and weekday.weekday = extract(isodow from dates.day)::int
    left join employee person on person.user_id = ${userId}
    left join employee_work_schedule assignment on assignment.employee_id = person.id
  `)
  return result.rows
}

export async function employeeNotificationContext(
  tx: ScheduleTransaction,
  employeeId: string,
) {
  const person = (
    await tx
      .select({ userId: employee.userId })
      .from(employee)
      .where(eq(employee.id, employeeId))
      .for('update')
  ).at(0)
  if (!person) return null
  return { ...person, week: await readEmployeeWeekByUser(tx, person.userId) }
}

/** Active employees with active accounts in bounded pages; `inheritingOnly` keeps those without their own week. */
export async function* inheritingEmployeePages(
  tx: ScheduleTransaction,
  inheritingOnly = true,
) {
  let cursor = ''
  for (;;) {
    const people = await tx
      .select({ userId: employee.userId })
      .from(employee)
      .innerJoin(user, eq(user.id, employee.userId))
      .leftJoin(
        employeeWorkSchedule,
        eq(employeeWorkSchedule.employeeId, employee.id),
      )
      .where(
        and(
          gt(employee.userId, cursor),
          eq(employee.status, 'active'),
          eq(user.accessState, 'active'),
          inheritingOnly ? isNull(employeeWorkSchedule.employeeId) : undefined,
        ),
      )
      .orderBy(asc(employee.userId))
      .limit(500)
    if (!people.length) return
    yield people.map((person) => person.userId)
    cursor = people[people.length - 1].userId
  }
}
