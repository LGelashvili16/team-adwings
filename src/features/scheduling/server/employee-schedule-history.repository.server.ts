import '@tanstack/react-start/server-only'
import { and, asc, desc, eq, gt, inArray, lte, sql } from 'drizzle-orm'
import { employee, employeeScheduleVersion } from '#/db/schema'
import type { ScheduleTransaction } from './scheduling.repository.server'
import type {
  employeeScheduleRangeSchema,
  employeesScheduleRangeSchema,
  scheduleRangeSchema,
} from '../scheduling.schemas'
import type { z } from 'zod'

export async function appendEmployeeSchedule(
  tx: ScheduleTransaction,
  data: Omit<
    typeof employeeScheduleVersion.$inferInsert,
    'version' | 'createdAt'
  >,
) {
  // The employee row exists before the first version and also serializes current-state assignment changes.
  const person = (
    await tx
      .select({ id: employee.id })
      .from(employee)
      .where(eq(employee.id, data.employeeId))
      .for('update')
  ).at(0)
  if (!person)
    throw new Error('Employee schedule history requires an existing employee')
  const latest = (
    await tx
      .select({ version: employeeScheduleVersion.version })
      .from(employeeScheduleVersion)
      .where(eq(employeeScheduleVersion.employeeId, data.employeeId))
      .orderBy(desc(employeeScheduleVersion.version))
      .limit(1)
  ).at(0)
  await tx
    .insert(employeeScheduleVersion)
    .values({ ...data, version: (latest?.version ?? 0) + 1 })
}

export type ScheduleHistoryDayRow = {
  date: string
  employee_version: number | null
  history_days: unknown
  company_effective_from: string | null
  timezone: string | null
  company_start: string | null
  company_end: string | null
  company_day_configured: boolean
  /** Name of an active company-wide non-working date; null on ordinary days. */
  company_closure: string | null
}

/** One bounded SQL snapshot resolves all dates, including explicit inheritance decisions. No per-day queries or mutable current assignments are used. */
export async function readEmployeeScheduleDates(
  tx: ScheduleTransaction,
  {
    employeeId,
    startDate,
    endDate,
  }: z.infer<typeof employeeScheduleRangeSchema>,
) {
  const result = await tx.execute<ScheduleHistoryDayRow>(sql`
    select dates.day::text as date,
      assignment.version as employee_version, assignment.days as history_days,
      company.effective_from::text as company_effective_from, company.timezone,
      to_char(weekday.start_time, 'HH24:MI') as company_start,
      to_char(weekday.end_time, 'HH24:MI') as company_end,
      (select n.name from company_non_working_day n
        where n.date = dates.day and n.removed_at is null) as company_closure,
      weekday.weekday is not null as company_day_configured
    from (select ${startDate}::date + day_number as day
      from generate_series(0, ${endDate}::date - ${startDate}::date) calendar(day_number)) dates
    left join lateral (
      select version, days from employee_schedule_version
      where employee_id = ${employeeId}::uuid and effective_from <= dates.day
      order by effective_from desc, version desc limit 1
    ) assignment on true
    left join lateral (
      select effective_from, timezone from company_schedule
      where effective_from <= dates.day order by effective_from desc limit 1
    ) company on true
    left join company_schedule_day weekday
      on weekday.effective_from = company.effective_from and weekday.weekday = extract(isodow from dates.day)::int
    order by dates.day
  `)
  return result.rows
}

export async function readCompanyScheduleDates(
  tx: ScheduleTransaction,
  { startDate, endDate }: z.infer<typeof scheduleRangeSchema>,
) {
  return (
    await tx.execute<
      Omit<ScheduleHistoryDayRow, 'employee_version' | 'history_days'>
    >(sql`
    select dates.day::text as date, company.effective_from::text as company_effective_from,
      company.timezone, to_char(weekday.start_time,'HH24:MI') as company_start,
      to_char(weekday.end_time,'HH24:MI') as company_end, weekday.weekday is not null as company_day_configured,
      (select n.name from company_non_working_day n
        where n.date = dates.day and n.removed_at is null) as company_closure
    from (select ${startDate}::date + day_number as day
      from generate_series(0, ${endDate}::date - ${startDate}::date) calendar(day_number)) dates
    left join lateral (select effective_from,timezone from company_schedule
      where effective_from <= dates.day order by effective_from desc limit 1) company on true
    left join company_schedule_day weekday on weekday.effective_from = company.effective_from
      and weekday.weekday = extract(isodow from dates.day)::int order by dates.day
  `)
  ).rows
}

/** Batched equivalent of readEmployeeScheduleDates: resolves shared company dates once and merges per-employee version timelines without N+1 queries. */
export async function readEmployeesScheduleDates(
  tx: ScheduleTransaction,
  {
    employeeIds,
    startDate,
    endDate,
  }: z.infer<typeof employeesScheduleRangeSchema>,
) {
  const result = new Map<string, ScheduleHistoryDayRow[]>()
  const uniqueIds = [...new Set(employeeIds)]
  if (!uniqueIds.length) return result

  const companyDays = await readCompanyScheduleDates(tx, { startDate, endDate })
  const initialVersions = await tx
    .selectDistinctOn([employeeScheduleVersion.employeeId], {
      employeeId: employeeScheduleVersion.employeeId,
      effectiveFrom: employeeScheduleVersion.effectiveFrom,
      version: employeeScheduleVersion.version,
      days: employeeScheduleVersion.days,
    })
    .from(employeeScheduleVersion)
    .where(
      and(
        inArray(employeeScheduleVersion.employeeId, uniqueIds),
        lte(employeeScheduleVersion.effectiveFrom, startDate),
      ),
    )
    .orderBy(
      employeeScheduleVersion.employeeId,
      desc(employeeScheduleVersion.effectiveFrom),
      desc(employeeScheduleVersion.version),
    )

  const rangeVersions = await tx
    .selectDistinctOn(
      [
        employeeScheduleVersion.employeeId,
        employeeScheduleVersion.effectiveFrom,
      ],
      {
        employeeId: employeeScheduleVersion.employeeId,
        effectiveFrom: employeeScheduleVersion.effectiveFrom,
        version: employeeScheduleVersion.version,
        days: employeeScheduleVersion.days,
      },
    )
    .from(employeeScheduleVersion)
    .where(
      and(
        inArray(employeeScheduleVersion.employeeId, uniqueIds),
        gt(employeeScheduleVersion.effectiveFrom, startDate),
        lte(employeeScheduleVersion.effectiveFrom, endDate),
      ),
    )
    .orderBy(
      employeeScheduleVersion.employeeId,
      asc(employeeScheduleVersion.effectiveFrom),
      desc(employeeScheduleVersion.version),
    )

  const timelineByEmployee = new Map<
    string,
    Array<{ effectiveFrom: string; version: number; days: unknown }>
  >()
  for (const row of initialVersions) {
    timelineByEmployee.set(row.employeeId, [
      {
        effectiveFrom: row.effectiveFrom,
        version: row.version,
        days: row.days,
      },
    ])
  }
  for (const row of rangeVersions) {
    const bucket = timelineByEmployee.get(row.employeeId) ?? []
    bucket.push({
      effectiveFrom: row.effectiveFrom,
      version: row.version,
      days: row.days,
    })
    timelineByEmployee.set(row.employeeId, bucket)
  }

  for (const employeeId of uniqueIds) {
    const timeline = timelineByEmployee.get(employeeId) ?? []
    let cursor = 0
    const rows: ScheduleHistoryDayRow[] = []
    for (const day of companyDays) {
      while (
        cursor + 1 < timeline.length &&
        timeline[cursor + 1].effectiveFrom <= day.date
      ) {
        cursor++
      }
      const active =
        cursor < timeline.length && timeline[cursor].effectiveFrom <= day.date
          ? timeline[cursor]
          : null
      rows.push({
        ...day,
        employee_version: active?.version ?? null,
        history_days: active ? active.days : null,
      })
    }
    result.set(employeeId, rows)
  }
  return result
}
