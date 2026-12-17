import '@tanstack/react-start/server-only'
import { assertPermissions } from '#/lib/authorization/access'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { currentAuthorization } from '#/lib/authorization/permissions'
import type { Actor } from '#/lib/authorization/actor'
import { signalRealtimeBatch } from '#/lib/realtime/postgres-events.server'
import { reopenGpsDeparturesAfterCrewRemoval } from '#/features/attendance/server/attendance-gps-departure.service.server'
import { currentAccount } from '#/features/payroll/server/payroll-settings.repository.server'
import {
  MonthlyPayrollError,
  assertPayrollMonthOpenFor,
} from '#/features/payroll/server/monthly.service.server'
import {
  gpsVisitCrewCorrectionSchema,
  gpsVisitCrewReadSchema,
} from '../gps-visit-crew.schemas'
import * as repository from './gps-visit-crew.repository.server'
import type { GpsCrewTransaction } from './gps-visit-crew.repository.server'

/** A refused crew change with a safe Georgian message. */
export class GpsCrewError extends Error {}

/** Default note of a crew change made by editing the job's assigned employees. */
const JOB_ASSIGNMENT_REASON = 'სამუშაოს შემსრულებლები შეიცვალა'
/** Default note of an HR correction saved without a reason (the audit needs 5 to 500 characters). */
const CORRECTION_REASON = 'GPS ვიზიტის შემსრულებლები შესწორდა'

/**
 * HR, administrators and owners who review GPS pay (decision 21). Rechecked from the stored
 * account inside the transaction, so a revoked grant cannot correct a crew.
 */
async function authorize(tx: GpsCrewTransaction, actor: Actor | null) {
  if (!actor) throw new AuthorizationError()
  const { account, person } = await currentAccount(tx, actor.id)
  if (!account || account.state !== 'active' || person?.status === 'inactive')
    throw new AuthorizationError()
  const current = { ...actor, ...currentAuthorization(account) }
  assertPermissions(current, ['manage.access', 'payroll.gps.review'])
  return current
}

async function signalCrew(tx: GpsCrewTransaction, userIds: readonly string[]) {
  await signalRealtimeBatch(tx, [
    { topic: 'attendance' as const },
    ...userIds.map((recipientId) => ({
      topic: 'gps-presence' as const,
      recipientId,
    })),
  ])
}

/** The visit, its crew with removed people kept as history, the change log and who may be added. */
export async function readGpsVisitCrew(actor: Actor | null, input: unknown) {
  const { visitId } = gpsVisitCrewReadSchema.parse(input)
  return repository.transactGpsCrew(async (tx) => {
    await authorize(tx, actor)
    const visit = await repository.readVisit(tx, visitId)
    if (!visit) throw new GpsCrewError('GPS ვიზიტი ვერ მოიძებნა.')
    const crew = await repository.crewRows(tx, visitId)
    const counted = crew
      .filter((member) => member.outcome === 'recorded')
      .map((member) => member.employeeId)
    return {
      visit: {
        id: visit.id,
        jobTitle: visit.jobTitle,
        workDate: visit.workDate,
        timezone: visit.timezone,
        confirmedEntryAt: visit.confirmedEntryAt.toISOString(),
        confirmedExitAt: visit.confirmedExitAt?.toISOString() ?? null,
        onSiteSeconds: visit.onSiteSeconds,
        status: visit.status,
      },
      crew: crew.map(({ employeeId, name, outcome }) => ({
        employeeId,
        name,
        outcome,
      })),
      history: (await repository.crewHistory(tx, visitId)).map((change) => ({
        ...change,
        createdAt: change.createdAt.toISOString(),
      })),
      candidates: await repository.candidateEmployees(tx, counted),
    }
  })
}

/**
 * HR corrects the crew of a recorded GPS job visit (task I of the overtime task list): remove the
 * wrong person, add a missing one, or both at once to replace one with the other. The times belong
 * to the vehicle, so an added person gets the visit's entry, exit and on-site seconds. A removed
 * person keeps the row with outcome `removed` and stops counting; their approval is never reused,
 * because the row's revision joins the GPS payroll fingerprint. An after-hours session that GPS
 * closed for the removed person because of this visit returns to review.
 *
 * The reason is optional; an empty one stores a default note. Refused for one's own pay, a month finalized in the old format, or a person already paid for
 * the month. Lock order: payroll month, visit, crew rows, then departure evidence and sessions.
 */
export async function correctGpsVisitCrew(actor: Actor | null, input: unknown) {
  const data = gpsVisitCrewCorrectionSchema.parse(input)
  return repository.transactGpsCrew(async (tx) => {
    const current = await authorize(tx, actor)
    const reason = data.reason || CORRECTION_REASON
    const visit = await repository.readVisit(tx, data.visitId)
    if (!visit) throw new GpsCrewError('GPS ვიზიტი ვერ მოიძებნა.')
    const people = await repository.employeesById(
      tx,
      [data.removeEmployeeId, data.addEmployeeId].filter(
        (id): id is string => id !== null,
      ),
    )
    const removed = people.find((person) => person.id === data.removeEmployeeId)
    const added = people.find((person) => person.id === data.addEmployeeId)
    if ((data.removeEmployeeId && !removed) || (data.addEmployeeId && !added))
      throw new GpsCrewError('თანამშრომელი ვერ მოიძებნა.')
    if (people.some((person) => person.userId === current.id))
      throw new GpsCrewError(
        'საკუთარი GPS ანაზღაურების შეცვლა დაუშვებელია. მიმართეთ სხვა განმხილველს.',
      )
    try {
      await assertPayrollMonthOpenFor(
        tx,
        people.map((person) => person.id),
        visit.workDate.slice(0, 7),
      )
    } catch (error) {
      if (error instanceof MonthlyPayrollError)
        throw new GpsCrewError(error.message)
      throw error
    }
    const locked = await repository.lockVisit(tx, visit.id)
    if (!locked) throw new GpsCrewError('GPS ვიზიტი ვერ მოიძებნა.')
    const crew = await repository.crewRows(tx, visit.id, true)

    if (removed) {
      const row = crew.find((member) => member.employeeId === removed.id)
      if (!row || row.outcome !== 'recorded')
        throw new GpsCrewError(
          `${removed.name} ამ ვიზიტზე არ ითვლება. განაახლეთ გვერდი.`,
        )
      await repository.setCrewOutcome(tx, row.id, {
        outcome: 'removed',
        revision: row.revision + 1,
      })
      await reopenGpsDeparturesAfterCrewRemoval(tx, {
        employeeId: removed.id,
        visit,
        actorId: current.id,
        reason,
      })
    }
    if (added) {
      const row = crew.find((member) => member.employeeId === added.id)
      if (row?.outcome === 'recorded')
        throw new GpsCrewError(
          `${added.name} უკვე ამ ვიზიტის შემსრულებლებს შორისაა.`,
        )
      if (row)
        await repository.setCrewOutcome(tx, row.id, {
          outcome: 'recorded',
          revision: row.revision + 1,
          onSiteSeconds: locked.onSiteSeconds,
        })
      else
        await repository.insertCrewRow(tx, {
          visitId: visit.id,
          employeeId: added.id,
          userId: added.userId,
          outcome: 'recorded',
          onSiteSeconds: locked.onSiteSeconds,
        })
    }
    await repository.insertCrewChange(tx, {
      visitId: visit.id,
      actorId: current.id,
      source: 'hr_correction',
      removedEmployeeId: removed?.id ?? null,
      addedEmployeeId: added?.id ?? null,
      reason,
    })
    await signalCrew(
      tx,
      people.map((person) => person.userId),
    )
    return { visitId: visit.id }
  })
}

/**
 * Jobs interface: after a job's assigned employees change, its open GPS visits follow at once, so
 * the right person shows as in the zone and starts counting. People no longer assigned are
 * removed and people newly assigned are added with the visit's times, as with an HR correction;
 * each change is logged with the job editor as the actor. Completed visits never change here: HR
 * corrects them deliberately. The caller owns the transaction and has authorized the job edit.
 */
export async function syncOpenVisitCrew(
  tx: GpsCrewTransaction,
  input: { jobId: string; userIds: readonly string[]; actorId: string },
) {
  const visits = await repository.lockOpenJobVisits(tx, input.jobId)
  if (!visits.length) return
  const assigned = await repository.employeesByUserId(tx, input.userIds)
  const touched = new Set<string>()
  for (const visit of visits) {
    const crew = await repository.crewRows(tx, visit.id, true)
    for (const member of crew) {
      if (member.outcome !== 'recorded') continue
      if (assigned.some((person) => person.id === member.employeeId)) continue
      await repository.setCrewOutcome(tx, member.id, {
        outcome: 'removed',
        revision: member.revision + 1,
      })
      await reopenGpsDeparturesAfterCrewRemoval(tx, {
        employeeId: member.employeeId,
        visit,
        actorId: input.actorId,
        reason: JOB_ASSIGNMENT_REASON,
      })
      await repository.insertCrewChange(tx, {
        visitId: visit.id,
        actorId: input.actorId,
        source: 'job_assignment',
        removedEmployeeId: member.employeeId,
        addedEmployeeId: null,
        reason: JOB_ASSIGNMENT_REASON,
      })
      touched.add(member.userId)
    }
    for (const person of assigned) {
      const row = crew.find((member) => member.employeeId === person.id)
      if (row?.outcome === 'recorded' || row?.outcome === 'ineligible') continue
      // Same rule as at entry: an inactive account or employment is kept but does not count.
      const outcome = person.active ? 'recorded' : 'ineligible'
      if (row)
        await repository.setCrewOutcome(tx, row.id, {
          outcome,
          revision: row.revision + 1,
          onSiteSeconds: visit.onSiteSeconds,
        })
      else
        await repository.insertCrewRow(tx, {
          visitId: visit.id,
          employeeId: person.id,
          userId: person.userId,
          outcome,
          onSiteSeconds: visit.onSiteSeconds,
        })
      await repository.insertCrewChange(tx, {
        visitId: visit.id,
        actorId: input.actorId,
        source: 'job_assignment',
        removedEmployeeId: null,
        addedEmployeeId: person.id,
        reason: JOB_ASSIGNMENT_REASON,
      })
      touched.add(person.userId)
    }
  }
  if (touched.size) await signalCrew(tx, [...touched])
}
