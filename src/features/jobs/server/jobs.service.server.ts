import { syncOpenVisitCrew } from '#/features/gps/server/gps-visit-crew.service.server'
import {
  deliverNotificationBatch,
  deliverNotifications,
} from '#/features/notifications/server/notifications.service.server'
import { readJobNotificationRoles } from '#/features/notifications/server/notification-settings.service.server'
import { signalRealtime } from '#/lib/realtime/postgres-events.server'
import { assertPermissions } from '#/lib/authorization/access'
import '@tanstack/react-start/server-only'
import {
  createJobSchema,
  editJobSchema,
  jobLookupSchema,
  jobSearchSchema,
  jobTransitionSchema,
  jobAssignmentsSchema,
  jobAssignmentSearchSchema,
  jobAssignmentTeamSchema,
  jobGeofenceSettingsSchema,
  companyOfficeSchema,
} from '../jobs.schemas'
import {
  hasJobCoordinates,
  JobConflictError,
  JobWorkflowError,
  canAssignJobs,
  officeManagementPermissions,
} from '../jobs.rules'
import {
  assertJobManager,
  assertJobEditor,
  assertJobTransition,
  requireJobActor,
} from './jobs.policy.server'
import * as repository from './jobs.repository.server'
import * as assignments from './job-assignments.repository.server'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  currentAuthorization,
  hasPermission,
  parseRoles,
} from '#/lib/authorization/permissions'
import { canJoinProductionTeam } from '#/features/teams/teams.rules'
import type { Actor } from '#/lib/authorization/actor'
import type {
  CompanyOffice,
  JobDetail,
  JobsWorkspace,
  JobAssignments,
} from '../jobs.types'
import { formatJobDay, jobsTimeZone, jobsToday } from '../jobs.dates'

function validateInput<T>(
  schema: {
    safeParse: (
      input: unknown,
    ) => { success: true; data: T } | { success: false }
  },
  input: unknown,
): T {
  const parsed = schema.safeParse(input)
  if (!parsed.success)
    throw new JobWorkflowError(
      'მოთხოვნა არასწორია. გადაამოწმეთ შეყვანილი მონაცემები.',
    )
  return parsed.data
}

function assertAssignmentManager(actor: Actor) {
  if (!canAssignJobs(actor)) throw new AuthorizationError()
}
function assignmentHistoryNote(crew: JobAssignments) {
  return `შემსრულებლები: ${crew.employees.length}\nGPS: ${crew.gpsDevice?.name ?? 'არ არის მითითებული'}`
}
/** Locks and rechecks the chosen device and people so a concurrent deactivation cannot slip into a saved crew. */
async function assertAssignableCrew(
  tx: repository.JobsTransaction,
  crew: { employeeIds: Array<string>; gpsDeviceId: string | null },
) {
  if (
    crew.gpsDeviceId &&
    !(await assignments.assignmentDevice(tx, crew.gpsDeviceId))?.enabled
  )
    throw new JobWorkflowError('აირჩიეთ მოქმედი GPS მოწყობილობა.')
  // A stable lock order avoids deadlocks between concurrent crew saves.
  for (const id of [...crew.employeeIds].sort()) {
    const { identity, person } = await repository.currentIdentity(tx, id, true)
    if (
      !identity ||
      identity.state !== 'active' ||
      person?.status !== 'active' ||
      !canJoinProductionTeam(parseRoles(identity.roles))
    )
      throw new JobWorkflowError(
        'აირჩიეთ მოქმედი თანამშრომლები დასაშვები როლით.',
      )
  }
}
const emptyAssignments: JobAssignments = {
  employees: [],
  team: null,
  gpsDevice: null,
}
export async function listJobAssignmentCandidates(
  actor: Actor | null,
  input: unknown,
) {
  const data = validateInput(jobAssignmentSearchSchema, input)
  return repository.transactJobs(
    async (tx) => {
      assertAssignmentManager(await requireJobActor(tx, actor))
      return assignments.assignmentCandidates(tx, data)
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}
export async function getJobAssignmentTeam(
  actor: Actor | null,
  input: unknown,
) {
  const { id } = validateInput(jobAssignmentTeamSchema, input)
  return repository.transactJobs(
    async (tx) => {
      assertAssignmentManager(await requireJobActor(tx, actor))
      const team = await assignments.assignmentTeam(tx, id)
      if (!team?.active) throw new JobWorkflowError('აირჩიეთ მოქმედი გუნდი.')
      const employees = await assignments.assignmentTeamMembers(tx, id)
      if (employees.length > 200)
        throw new JobWorkflowError(
          'გუნდში 200-ზე მეტი თანამშრომელია. სამუშაოს შემსრულებლები ცალ-ცალკე აირჩიეთ.',
        )
      return {
        ...team,
        employees,
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}
export async function saveCompanyJobAssignments(
  actor: Actor | null,
  input: unknown,
) {
  const data = validateInput(jobAssignmentsSchema, input)
  return repository.transactJobs(async (tx) => {
    const current = await requireJobActor(tx, actor, true)
    assertAssignmentManager(current)
    const record = await currentJob(tx, data.id, data.version)
    if (record.status === 'completed' || record.status === 'rejected')
      throw new JobWorkflowError(
        'შემსრულებლების შეცვლამდე სამუშაო თავიდან დაგეგმეთ.',
      )
    const before = await assignments.readAssignments(tx, record.id)
    if (data.teamId) {
      const team = await assignments.assignmentTeam(tx, data.teamId, true)
      if (!team?.active) throw new JobWorkflowError('აირჩიეთ მოქმედი გუნდი.')
      if (data.teamVersion !== null && team.version !== data.teamVersion)
        throw new JobWorkflowError(
          'გუნდი შეიცვალა. ხელახლა აირჩიეთ გუნდი და გადაამოწმეთ თანამშრომლები.',
        )
    }
    await assertAssignableCrew(tx, data)
    if (
      record.teamId === data.teamId &&
      record.gpsDeviceId === data.gpsDeviceId &&
      before.employees.length === data.employeeIds.length &&
      before.employees.every((person) => data.employeeIds.includes(person.id))
    )
      return { id: record.id }
    await assignments.replaceEmployees(tx, record.id, data.employeeIds)
    // A visit still on site follows the new crew at once (task I of the overtime task list).
    await syncOpenVisitCrew(tx, {
      jobId: record.id,
      userIds: data.employeeIds,
      actorId: current.id,
    })
    await repository.updateJob(tx, record.id, {
      teamId: data.teamId,
      gpsDeviceId: data.gpsDeviceId,
      version: record.version + 1,
    })
    const after = await assignments.readAssignments(tx, record.id)
    await repository.appendJobEvent(tx, {
      jobId: record.id,
      actorId: current.id,
      action: 'assignments_changed',
      status: record.status,
      assignmentChange: { before, after },
      note: assignmentHistoryNote(after),
    })
    await signalRealtime(tx, { topic: 'jobs', subjectId: record.id })
    await notifyJobEvent(tx, current, {
      jobId: record.id,
      eventKey: `job:${record.id}:${record.version + 1}:assignments`,
      title: 'სამუშაოს შემსრულებლები შეიცვალა',
      body: 'გადაამოწმეთ სამუშაოზე დამატებული თანამშრომლები, გუნდი და GPS მოწყობილობა.',
      assignmentChange: { before, after },
    })
    return { id: record.id }
  })
}
export async function listCompanyJobs(
  actor: Actor | null,
  input: unknown,
): Promise<JobsWorkspace> {
  const search = validateInput(jobSearchSchema, input)
  return repository.transactJobs(
    async (tx) => {
      const current = await requireJobActor(tx, actor)
      const result = await repository.listJobs(tx, current.id, search)
      return {
        ...result,
        geofenceDiameter: (await repository.readGeofenceSetting(tx)).diameter,
        markers: result.markers.map((marker) => ({
          ...marker,
          createdAt: marker.createdAt.toISOString(),
        })),
        items: result.items.map((item) => ({
          ...item,
          createdAt: item.createdAt.toISOString(),
          updatedAt: item.updatedAt.toISOString(),
        })),
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}
export async function getCompanyJob(
  actor: Actor | null,
  input: unknown,
): Promise<JobDetail> {
  const { id } = validateInput(jobLookupSchema, input)
  return repository.transactJobs(
    async (tx) => {
      await requireJobActor(tx, actor)
      const record = await repository.readJob(tx, id)
      if (!record) throw new JobWorkflowError('სამუშაო ვერ მოიძებნა.')
      return {
        ...record,
        geofenceDiameter: (await repository.readGeofenceSetting(tx)).diameter,
        createdAt: record.createdAt.toISOString(),
        updatedAt: record.updatedAt.toISOString(),
        locationResolvedAt: record.locationResolvedAt?.toISOString() ?? null,
        history: record.history.map(({ assignmentChange, ...event }) => ({
          ...event,
          note:
            event.action === 'assignments_changed' && assignmentChange
              ? assignmentHistoryNote(assignmentChange.after)
              : event.note,
          createdAt: event.createdAt.toISOString(),
        })),
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}
export async function getCompanyJobGeofenceSettings(actor: Actor | null) {
  return repository.transactJobs(
    async (tx) => {
      await requireJobActor(tx, actor)
      return repository.readGeofenceSetting(tx)
    },
    { accessMode: 'read only' },
  )
}

export async function saveCompanyJobGeofenceSettings(
  actor: Actor | null,
  input: unknown,
) {
  const { diameter } = validateInput(jobGeofenceSettingsSchema, input)
  return repository.transactJobs(async (tx) => {
    const current = await requireJobActor(tx, actor, true)
    assertPermissions(current, ['manage.access', 'gps.read', 'gps.manage'])
    const { setting, changed } = await repository.saveGeofenceSetting(
      tx,
      current.id,
      diameter,
    )
    if (changed) await signalRealtime(tx, { topic: 'jobs' })
    return setting
  })
}
/** Serializable office projection for the jobs map. */
function officeView(
  office: NonNullable<Awaited<ReturnType<typeof repository.readCompanyOffice>>>,
): CompanyOffice {
  return { ...office, updatedAt: office.updatedAt.toISOString() }
}

/** The company office for everyone who can open the jobs map; null until it is set. */
export async function getCompanyOffice(
  actor: Actor | null,
): Promise<CompanyOffice | null> {
  return repository.transactJobs(
    async (tx) => {
      await requireJobActor(tx, actor)
      const office = await repository.readCompanyOffice(tx)
      return office ? officeView(office) : null
    },
    { accessMode: 'read only' },
  )
}

/**
 * Sets or moves the company office. Only administrators and owners may change it (decided on
 * 2026-12-15): it is a company setting (`company.configure`), and its zone decides when a job
 * vehicle has left the office, which later ends after-hours sessions.
 */
export async function saveCompanyOfficeLocation(
  actor: Actor | null,
  input: unknown,
): Promise<CompanyOffice> {
  const data = validateInput(companyOfficeSchema, input)
  return repository.transactJobs(async (tx) => {
    const current = await requireJobActor(tx, actor, true)
    assertPermissions(current, officeManagementPermissions)
    const { office, changed } = await repository.saveCompanyOffice(
      tx,
      current.id,
      {
        latitude: data.latitude,
        longitude: data.longitude,
        diameter: data.diameter,
      },
    )
    if (changed) await signalRealtime(tx, { topic: 'jobs' })
    return officeView(office)
  })
}
export async function getUnreadCompanyJobs(actor: Actor | null) {
  return repository.transactJobs(
    async (tx) => {
      const current = await requireJobActor(tx, actor)
      return { hasUnread: await repository.hasUnreadJobs(tx, current.id) }
    },
    { accessMode: 'read only' },
  )
}
export async function acknowledgeCompanyJob(
  actor: Actor | null,
  input: unknown,
) {
  const { id } = validateInput(jobLookupSchema, input)
  return repository.transactJobs(async (tx) => {
    const current = await requireJobActor(tx, actor, true)
    const record = await repository.readJob(tx, id)
    if (!record) throw new JobWorkflowError('სამუშაო ვერ მოიძებნა.')
    await repository.markJobRead(tx, current.id, id)
    await signalRealtime(tx, { topic: 'jobs', recipientId: current.id })
    return { id }
  })
}
export async function createCompanyJob(actor: Actor | null, input: unknown) {
  const data = validateInput(createJobSchema, input)
  // Saving never waits on the geocoder: the required, validated address field
  // is the job's address. Derived street names stay empty for new jobs.
  return repository.transactJobs(async (tx) => {
    const current = await requireJobActor(tx, actor, true)
    assertJobManager(current)
    const hasCrew = data.employeeIds.length > 0 || data.gpsDeviceId !== null
    // Creating a job stays available to every manager; choosing its crew
    // still requires the separate assignment grant.
    if (hasCrew) {
      assertAssignmentManager(current)
      await assertAssignableCrew(tx, data)
    }
    const record = await repository.insertJob(tx, {
      title: data.title,
      notes: data.notes,
      address: data.address,
      kind: data.kind,
      deadline: data.deadline,
      longitude: data.longitude,
      latitude: data.latitude,
      gpsDeviceId: data.gpsDeviceId,
      requestId: data.requestId,
      createdBy: current.id,
    })
    // A retried request returns the original job without reapplying its crew.
    if (!record.inserted) return { id: record.id }
    await repository.appendJobEvent(tx, {
      jobId: record.id,
      actorId: current.id,
      action: 'created',
      status: 'pending',
    })
    let assignmentChange:
      { before: JobAssignments; after: JobAssignments } | undefined
    if (hasCrew) {
      await assignments.replaceEmployees(tx, record.id, data.employeeIds)
      const after = await assignments.readAssignments(tx, record.id)
      assignmentChange = { before: emptyAssignments, after }
      // A separate entry keeps the initial crew visible in history and audits.
      await repository.appendJobEvent(tx, {
        jobId: record.id,
        actorId: current.id,
        action: 'assignments_changed',
        status: 'pending',
        assignmentChange,
        note: assignmentHistoryNote(after),
      })
    }
    await signalRealtime(tx, { topic: 'jobs', subjectId: record.id })
    // The creation event also tells newly added employees that they were assigned.
    await notifyJobEvent(tx, current, {
      jobId: record.id,
      eventKey: `job:${record.id}:created`,
      title: 'ახალი სამუშაო დაემატა',
      body: 'ახალი სამუშაო ხელმისაწვდომია. დეტალების სანახავად გახსენით სამუშაო.',
      assignmentChange,
      availability: true,
    })
    return { id: record.id }
  })
}
async function currentJob(
  tx: repository.JobsTransaction,
  id: string,
  version: number,
) {
  const record = await repository.lockJob(tx, id)
  if (!record) throw new JobWorkflowError('სამუშაო ვერ მოიძებნა.')
  if (record.version !== version)
    throw new JobConflictError(
      'სამუშაო უკვე შეიცვალა. განაახლეთ მონაცემები და სცადეთ ხელახლა.',
    )
  return record
}
export async function editCompanyJob(actor: Actor | null, input: unknown) {
  const data = validateInput(editJobSchema, input)
  return repository.transactJobs(async (tx) => {
    const current = await requireJobActor(tx, actor, true)
    const record = await currentJob(tx, data.id, data.version)
    assertJobEditor(current, record)
    if (record.status === 'completed' || record.status === 'rejected')
      throw new JobWorkflowError('რედაქტირებამდე სამუშაო თავიდან დაგეგმეთ.')
    const materialChange =
      record.address !== data.address ||
      record.deadline !== data.deadline ||
      record.notes !== data.notes ||
      record.longitude !== data.longitude ||
      record.latitude !== data.latitude
    const moved =
      record.longitude !== data.longitude || record.latitude !== data.latitude
    const changed =
      materialChange || record.title !== data.title || record.kind !== data.kind
    if (!changed) return { id: record.id }
    await repository.updateJob(tx, record.id, {
      title: data.title,
      notes: data.notes,
      address: data.address,
      kind: data.kind,
      deadline: data.deadline,
      // The legacy diameter constraint still requires coordinates.
      ...(hasJobCoordinates(data) ? {} : { geofenceDiameter: null }),
      longitude: data.longitude,
      latitude: data.latitude,
      version: record.version + 1,
      // Street names derived from an earlier pin no longer describe a moved
      // or removed position. No lookup runs here, so they are cleared.
      ...(moved ? clearedLocationFields : {}),
    })
    await repository.appendJobEvent(tx, {
      jobId: record.id,
      actorId: current.id,
      action: 'edited',
      status: record.status,
    })
    await signalRealtime(tx, { topic: 'jobs', subjectId: record.id })
    // A new title or kind refreshes open job views; only details the crew acts on notify.
    if (materialChange)
      await notifyJobEvent(tx, current, {
        eventKey: `job:${record.id}:${record.version + 1}:edited`,
        jobId: record.id,
        title: 'სამუშაოს დეტალები შეიცვალა',
        body: 'გადაამოწმეთ სამუშაოს მისამართი, ვადა და ინსტრუქცია.',
      })
    return { id: record.id }
  })
}
const clearedLocationFields = {
  streetNameKa: null,
  streetNameEn: null,
  locationLabelKa: null,
  locationLabelEn: null,
  locationResolvedAt: null,
}
export async function transitionCompanyJob(
  actor: Actor | null,
  input: unknown,
) {
  const data = validateInput(jobTransitionSchema, input)
  return repository.transactJobs(async (tx) => {
    const current = await requireJobActor(tx, actor, true)
    const record = await currentJob(tx, data.id, data.version)
    assertJobTransition(current, record, data.status)
    const assigneeId =
      data.status === 'pending'
        ? null
        : record.status === 'pending' && data.status === 'en_route'
          ? current.id
          : data.status === 'completed' && record.assigneeId === null
            ? current.id
            : record.assigneeId
    await repository.updateJob(tx, record.id, {
      status: data.status,
      assigneeId,
      version: record.version + 1,
    })
    await repository.appendJobEvent(tx, {
      jobId: record.id,
      actorId: current.id,
      action: 'status_changed',
      status: data.status,
      note: data.note,
    })
    await signalRealtime(tx, { topic: 'jobs', subjectId: record.id })
    await notifyJobEvent(tx, current, {
      jobId: record.id,
      eventKey: `job:${record.id}:${record.version + 1}:${data.status}`,
      title: jobStatusNotificationTitles[data.status],
      // A reopened job can be claimed again; the previous assignee still hears about it.
      availability: data.status === 'pending',
      formerIds: [record.assigneeId],
      body: `${record.title}${data.note ? `. ${data.note}` : ''}`.slice(
        0,
        2000,
      ),
    })
    return { id: record.id }
  })
}

const jobStatusNotificationTitles = {
  pending: 'სამუშაო თავიდან დაიგეგმა',
  en_route: 'სამუშაო აღებულია',
  on_site: 'თანამშრომელი ადგილზე მივიდა',
  completed: 'სამუშაო დასრულდა',
  rejected: 'სამუშაო უარყოფილია',
}

/**
 * Job notices go to the people a job concerns: its creator while they may still manage jobs, the
 * assignee, the crew and anyone the event removed. Roles chosen in the company notification policy
 * additionally hear only about work that becomes available (a new or reopened job), not every
 * claim, arrival or edit on jobs they have nothing to do with. The actor never notifies
 * themself; their action toast already confirms the write.
 */
async function notifyJobEvent(
  tx: repository.JobsTransaction,
  actor: Actor,
  event: {
    jobId: string
    eventKey: string
    title: string
    body: string
    /** Announce to the policy roles because the job is open to claim. */
    availability?: boolean
    /** People affected by the event who are no longer on the job, such as a prior assignee. */
    formerIds?: Array<string | null>
    assignmentChange?: { before: JobAssignments; after: JobAssignments }
  },
) {
  const job = await repository.jobNotificationDetails(tx, event.jobId)
  if (!job) throw new JobWorkflowError('სამუშაო ვერ მოიძებნა.')
  const details = [
    `სამუშაო: ${job.title}`,
    `შემქმნელი: ${job.creatorName}`,
    `მისამართი: ${job.address || 'არ არის მითითებული'}`,
    ...(job.deadline ? [`ვადა: ${formatJobDay(job.deadline)}`] : []),
  ]
  const destination = { kind: 'job' as const, jobId: event.jobId }
  if (event.assignmentChange) {
    const { before, after } = event.assignmentChange
    const beforeIds = new Set(before.employees.map((person) => person.id))
    const afterIds = new Set(after.employees.map((person) => person.id))
    const personal = {
      eventKey: event.eventKey,
      actorId: actor.id,
      body: [...details, `ცვლილება შეასრულა: ${actor.name}`]
        .join('\n')
        .slice(0, 2000),
      destination,
    }
    // Deliver personal messages first; event deduplication suppresses the generic message for the same recipient.
    await deliverNotificationBatch(tx, [
      {
        ...personal,
        recipientIds: [...afterIds].filter((id) => !beforeIds.has(id)),
        title: 'სამუშაოზე დაგამატეს',
      },
      {
        ...personal,
        recipientIds: [...beforeIds].filter((id) => !afterIds.has(id)),
        title: 'სამუშაოდან მოგხსნეს',
      },
    ])
  }
  const creatorManagesJobs = hasPermission(
    currentAuthorization({
      roles: job.creatorRoles,
      permissionOverrides: job.creatorOverrides,
    }),
    'jobs.manage',
  )
  const concerned = [
    ...(creatorManagesJobs ? [job.creatorId] : []),
    ...(job.assigneeId ? [job.assigneeId] : []),
    ...job.crewIds,
    ...(event.formerIds ?? []).filter((id): id is string => Boolean(id)),
  ]
  const delivery = {
    eventKey: event.eventKey,
    title: event.title,
    body: [...details, event.body].join('\n').slice(0, 2000),
    destination,
    actorId: actor.id,
  }
  await deliverNotifications(tx, { ...delivery, recipientIds: concerned })
  if (!event.availability) return
  const roles = await readJobNotificationRoles(tx)
  if (!roles.length) return
  let afterId: string | undefined
  do {
    const page = await repository.jobNotificationCandidates(tx, roles, afterId)
    await deliverNotifications(tx, {
      ...delivery,
      recipientIds: page.recipientIds,
    })
    afterId = page.afterId
  } while (afterId)
}

/** Company-local hour from which the day's deadline reminders go out, so nobody is woken at night. */
const deadlineReminderHour = 9
const jobsHourFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: jobsTimeZone,
  hour: '2-digit',
  hourCycle: 'h23',
})

/**
 * Called only by the scheduled task. In the morning of a job's deadline, the people doing it (the
 * assignee and crew) are reminded; an unclaimed job reminds its creator instead. The day after a
 * missed deadline the creator is told once. Event keys make every reminder single-use across
 * retries and replicas.
 */
export async function runJobDeadlineReminders(now = new Date()) {
  if (Number(jobsHourFormat.format(now)) < deadlineReminderHour) return 0
  const today = jobsToday(now)
  return repository.transactJobs(async (tx) => {
    const candidates = await repository.deadlineReminderCandidates(
      tx,
      today,
      200,
    )
    const messages = candidates.map((item) => {
      const creatorManagesJobs = hasPermission(
        currentAuthorization({
          roles: item.creatorRoles,
          permissionOverrides: item.creatorOverrides,
        }),
        'jobs.manage',
      )
      const creator = creatorManagesJobs ? [item.creatorId] : []
      const workers = [
        ...(item.assigneeId ? [item.assigneeId] : []),
        ...item.crewIds,
      ]
      const due = item.reminder === 'due'
      return {
        eventKey: `job-deadline:${item.id}:${item.deadline}:${item.reminder}`,
        recipientIds: due ? (workers.length ? workers : creator) : creator,
        title: due ? 'სამუშაოს ვადა დღეს იწურება' : 'სამუშაოს ვადა გავიდა',
        body: [
          `სამუშაო: ${item.title}`,
          `მისამართი: ${item.address || 'არ არის მითითებული'}`,
          `ვადა: ${formatJobDay(item.deadline)}`,
          ...(due && !workers.length ? ['სამუშაო ჯერ არავის აუღია.'] : []),
        ].join('\n'),
        destination: { kind: 'job' as const, jobId: item.id },
      }
    })
    return (await deliverNotificationBatch(tx, messages)).length
  })
}
