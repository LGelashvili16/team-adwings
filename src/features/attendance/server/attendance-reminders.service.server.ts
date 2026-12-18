import '@tanstack/react-start/server-only'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { attendanceSession } from '#/db/schema/attendance/attendance.schema'
import type { DeliverNotificationsInput } from '#/features/notifications/notifications.schemas'
import { deliverNotificationBatch } from '#/features/notifications/server/notifications.service.server'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import { formatGeorgianDate } from '#/lib/date-format'
import { transactAttendance } from './attendance.repository.server'
import type { AttendanceTransaction } from './attendance.repository.server'
import {
  automaticCloseSessions,
  automaticCloseWarnings,
  checkinCandidates,
  digestCandidates,
  openCandidates,
  saveDigestReceipts,
} from './attendance-reminder.repository.server'
import { automaticCheckoutTimes } from './attendance-session-settings.server'

/**
 * What an evening automatic close means for clocking in again. A close before the end of the
 * rest period starts it (see restPeriodWindow), so the employee cannot clock in again until
 * `restEndTime`. Both are company-local HH:MM values, so string order is time order.
 */
function eveningRestNotice(time: string, restEndTime: string) {
  return time < restEndTime
    ? `${restEndTime}-მდე დასვენების პერიოდია: სამუშაოს ხელახლა დაწყება შესაძლებელია ${restEndTime}-დან.`
    : 'თუ კვლავ მუშაობთ, ხელახლა დააფიქსირეთ შესვლა.'
}

/**
 * A forgotten checkout on the final day remains provisional and reviewable. It ends no later
 * than the session's own automatic cutoff. A departed employee cannot clock in again, so no
 * clock-in block is created.
 */
export async function closeAttendanceAtDeparture(
  tx: AttendanceTransaction,
  employeeId: string,
  cutoff: Date,
) {
  const departure = sql`${cutoff.toISOString()}::timestamptz`
  const end = sql`greatest(${attendanceSession.startedAt}, least(${departure}, coalesce(${attendanceSession.scheduleCutoffAt}, ${departure})))`
  const closed = await tx
    .update(attendanceSession)
    .set({
      endedAt: end,
      autoClosedAt: end,
      revision: sql`${attendanceSession.revision} + 1`,
      reviewState: 'pending',
      approvedOutsideSeconds: 0,
    })
    .where(
      and(
        eq(attendanceSession.employeeId, employeeId),
        isNull(attendanceSession.endedAt),
      ),
    )
    .returning({ id: attendanceSession.id })
  if (closed.length)
    await signalRealtime(tx, { topic: 'attendance', subjectId: employeeId })
}

/** Called only by the server clock. Serializable snapshots order eligibility against concurrent domain writes. */
export function runAttendanceReminders(now = new Date()) {
  const instant = now.toISOString()
  return transactAttendance(
    async (tx) => {
      await tx.execute(sql`set local statement_timeout='8s'`)
      await tx.execute(sql`set local lock_timeout='1s'`)
      await tx.execute(sql`set local transaction_timeout='40s'`)
      const lock = await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(845928341) as locked`,
      )
      if (!lock.rows[0]?.locked) return 0
      const messages: Array<DeliverNotificationsInput> = []
      function notify(
        row: { subject: string; recipient: string; date: string; key: string },
        title: string,
        body: string,
        { liveToast = true, clockReminder = false } = {},
      ) {
        const self = row.subject === row.recipient
        messages.push({
          eventKey: row.key,
          recipientIds: [row.recipient],
          title,
          body,
          liveToast,
          // Clock reminders ask the employee to act now, so their own copy opens the clock page.
          // Reviewers always open the employee's attendance for that work date.
          destination:
            self && clockReminder
              ? { kind: 'attendance_clock', workDate: row.date }
              : { kind: 'attendance', userId: row.subject, workDate: row.date },
          subjectUserId: row.subject,
        })
      }
      const { restEndTime } = await automaticCheckoutTimes(tx)
      const closed = await automaticCloseSessions(tx, instant)
      for (const row of closed) {
        const date = formatGeorgianDate(row.date)
        if (row.kind === 'evening')
          notify(
            row,
            'სამუშაო სესია ავტომატურად დასრულდა',
            `სამუშაო დღე: ${date}. სესია ავტომატურად ${row.time}-ზე დასრულდა. ${eveningRestNotice(row.time, restEndTime)}`,
            { clockReminder: true },
          )
        else if (!row.blocked)
          // HR, admin and owner: closed for review, but never blocked.
          notify(
            row,
            row.subject === row.recipient
              ? 'სამუშაო სესია ავტომატურად დასრულდა'
              : 'სესია გადასამოწმებელია',
            row.subject === row.recipient
              ? `სამუშაო დღე: ${date}. გასვლა არ დაფიქსირდა, ამიტომ სესია ავტომატურად ${row.time}-ზე დასრულდა. ნამუშევარ საათებს სხვა განმხილველი გადაამოწმებს.`
              : `სამუშაო დღე: ${date}. სამუშაო საათების შემდეგ დაწყებულ სესიაზე გასვლა არ დაფიქსირდა და სესია ავტომატურად ${row.time}-ზე დასრულდა. გადაამოწმეთ ნამუშევარი საათები.`,
            { clockReminder: row.subject === row.recipient },
          )
        else if (row.subject === row.recipient)
          notify(
            row,
            'სამუშაოს დაწყება დაბლოკილია',
            `სამუშაო დღე: ${date}. გასვლა არ დაფიქსირდა, ამიტომ სესია ავტომატურად ${row.time}-ზე დასრულდა და ნამუშევარ დროში არ ჩაითვალა. სამუშაოს დაწყება დაბლოკილია. ნამუშევარი საათების გადასამოწმებლად და განსაბლოკად მიმართეთ HR-ს.`,
            { clockReminder: true },
          )
        else
          notify(
            row,
            'თანამშრომლის შესვლა დაბლოკილია',
            `სამუშაო დღე: ${date}. თანამშრომელმა სამუშაო საათების შემდეგ დაწყებულ სესიაზე გასვლა არ დააფიქსირა და სესია ავტომატურად ${row.time}-ზე დასრულდა. განბლოკვამდე სესია 0 საათად ითვლება. გადაამოწმეთ ნამუშევარი საათები და განბლოკეთ შესვლა.`,
          )
      }
      if (closed.length) await signalRealtime(tx, { topic: 'attendance' })
      for (const row of await automaticCloseWarnings(tx, instant))
        notify(
          row,
          'სამუშაო სესია მალე დასრულდება',
          row.kind === 'evening'
            ? `სამუშაო სესია ${row.time}-ზე ავტომატურად დასრულდება. ${eveningRestNotice(row.time, restEndTime)}`
            : row.blocked
              ? `სამუშაო საათების შემდეგ დაწყებული სესია ${row.time}-ზე ავტომატურად დასრულდება და სამუშაოს დაწყება დაიბლოკება. თუ სამუშაო დაასრულეთ, ახლავე დააფიქსირეთ გასვლა.`
              : `სამუშაო საათების შემდეგ დაწყებული სესია ${row.time}-ზე ავტომატურად დასრულდება და გადასამოწმებლად მოინიშნება. თუ სამუშაო დაასრულეთ, ახლავე დააფიქსირეთ გასვლა.`,
          { clockReminder: true },
        )
      for (const row of await checkinCandidates(tx, instant))
        notify(
          row,
          'სამუშაოს დაწყების შეხსენება',
          'გადაამოწმეთ დღევანდელი განრიგი და დააფიქსირეთ სამუშაოს დაწყება.',
          { clockReminder: true },
        )
      for (const row of await openCandidates(tx, instant, false))
        notify(
          row,
          'სამუშაოს დასრულების შეხსენება',
          'სამუშაოს დასრულებისას დააფიქსირეთ გასვლა.',
          { clockReminder: true },
        )
      for (const row of await openCandidates(tx, instant, true))
        notify(
          row,
          'გახანგრძლივებული სამუშაო სესია',
          'სამუშაო სესია კვლავ ღიაა. გადაამოწმეთ დასწრების ჩანაწერი.',
          { clockReminder: true },
        )
      const candidates = await digestCandidates(tx, instant)
      const groups = new Map<string, typeof candidates>()
      for (const row of candidates) {
        const group = JSON.stringify([row.key, row.recipient])
        const rows = groups.get(group)
        if (rows) rows.push(row)
        else groups.set(group, [row])
      }
      for (const rows of groups.values()) {
        notify(
          rows[0],
          'დასწრების ჩანაწერები განსახილველია',
          `სამუშაო დღე: ${formatGeorgianDate(rows[0].date)}. განხილვას ელოდება ${rows.length} ჩანაწერი.`,
          { liveToast: false },
        )
      }
      const inserted = await deliverNotificationBatch(tx, messages)
      const covered = inserted.flatMap(
        (row) =>
          groups.get(JSON.stringify([row.eventKey, row.recipientId])) ?? [],
      )
      await saveDigestReceipts(tx, covered)
      return inserted.length
    },
    { isolationLevel: 'serializable' },
  )
}
