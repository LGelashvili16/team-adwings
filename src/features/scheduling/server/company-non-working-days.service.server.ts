import '@tanstack/react-start/server-only'
import { formatGeorgianDate } from '#/lib/date-format'
import { deliverNotifications } from '#/features/notifications/server/notifications.service.server'
import {
  addNonWorkingDaysSchema,
  nonWorkingDaysYearSchema,
  removeNonWorkingDaySchema,
} from '../company-non-working-days.schemas'
import * as repository from './company-non-working-days.repository.server'
import * as schedules from './scheduling.repository.server'
import {
  ScheduleWorkflowError,
  authorizeScheduleConfiguration,
} from './scheduling.service.server'
import type { Actor } from '#/lib/authorization/actor'
import type { CompanyNonWorkingDaysView } from '../company-non-working-days.types'

/**
 * Company-wide non-working dates. Schedule resolution reads them for attendance, reminders,
 * vacation charging and payroll, so a marked date is a rest day for every employee.
 */
export function readCompanyNonWorkingDays(
  actor: Actor | null,
  input: unknown,
): Promise<CompanyNonWorkingDaysView> {
  const { year } = nonWorkingDaysYearSchema.parse(input)
  return schedules.transactSchedules(async (tx) => {
    await authorizeScheduleConfiguration(tx, actor)
    const today = (await schedules.companyWorkdayAt(new Date(), tx)).date
    const rows = await repository.listActiveInYear(tx, year)
    return {
      year,
      today,
      days: rows.map((row) => ({ ...row, removable: row.date > today })),
    }
  })
}

/**
 * Only dates after today can change. Started attendance keeps the expectations it began with,
 * so changing today or the past would make attendance and payroll disagree.
 */
function assertFuture(date: string, today: string) {
  if (date <= today)
    throw new ScheduleWorkflowError(
      'დღევანდელი ან წარსული თარიღის შეცვლა შეუძლებელია. აირჩიეთ მომავალი თარიღი.',
    )
}

function describeDays(days: ReadonlyArray<{ date: string; name: string }>) {
  return days
    .map((day) => `${formatGeorgianDate(day.date)} (${day.name})`)
    .join(', ')
    .slice(0, 1800)
}

/**
 * A company rest day changes every employee's working days, including those with their own
 * week, so everyone active is told. Only future dates can change, which leaves time to plan.
 */
async function notifyNonWorkingDays(
  tx: schedules.ScheduleTransaction,
  notice: { eventKey: string; actorId: string; title: string; body: string },
) {
  for await (const recipientIds of schedules.inheritingEmployeePages(tx, false))
    await deliverNotifications(tx, {
      ...notice,
      recipientIds,
      destination: { kind: 'schedule' },
    })
}

export async function addCompanyNonWorkingDays(
  actor: Actor | null,
  input: unknown,
) {
  const data = addNonWorkingDaysSchema.parse(input)
  return schedules.transactSchedules(async (tx) => {
    const administrator = await authorizeScheduleConfiguration(tx, actor)
    // The same lock as schedule versions: check-in reads take its shared form.
    await schedules.lockScheduleTimeline(tx)
    const today = (await schedules.companyWorkdayAt(new Date(), tx)).date
    for (const day of data.days) assertFuture(day.date, today)
    const taken = await repository.activeDates(
      tx,
      data.days.map((day) => day.date),
    )
    const first = taken.sort().at(0)
    if (first)
      throw new ScheduleWorkflowError(
        `${formatGeorgianDate(first)} უკვე დასვენების დღეა.`,
      )
    const inserted = await repository.insertDays(
      tx,
      data.days,
      administrator.id,
    )
    await notifyNonWorkingDays(tx, {
      eventKey: `non-working-day:${inserted[0].id}:added`,
      actorId: administrator.id,
      title:
        data.days.length === 1
          ? 'დაემატა დასვენების დღე'
          : 'დაემატა დასვენების დღეები',
      body: `${describeDays(data.days)}. ამ დღეებში სამუშაოს დაწყება საჭირო არ არის.`,
    })
    return { added: data.days.length }
  })
}

export async function removeCompanyNonWorkingDay(
  actor: Actor | null,
  input: unknown,
) {
  const { id } = removeNonWorkingDaySchema.parse(input)
  return schedules.transactSchedules(async (tx) => {
    const administrator = await authorizeScheduleConfiguration(tx, actor)
    await schedules.lockScheduleTimeline(tx)
    const row = await repository.findActive(tx, id)
    if (!row)
      throw new ScheduleWorkflowError(
        'დასვენების დღე ვერ მოიძებნა ან უკვე წაშლილია. განაახლეთ გვერდი.',
      )
    const today = (await schedules.companyWorkdayAt(new Date(), tx)).date
    assertFuture(row.date, today)
    await repository.markRemoved(tx, id, administrator.id)
    await notifyNonWorkingDays(tx, {
      eventKey: `non-working-day:${row.id}:removed`,
      actorId: administrator.id,
      title: 'დასვენების დღე გაუქმდა',
      body: `${describeDays([row])} ჩვეულებრივი სამუშაო დღეა თქვენი განრიგის მიხედვით.`,
    })
    return { date: row.date }
  })
}
