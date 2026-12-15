import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import {
  authenticatedMiddleware,
  permissionsMiddleware,
} from '#/lib/auth/auth.middleware'
import { enforcePolicy } from '#/lib/authorization/guards.server'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  createJobSchema,
  editJobSchema,
  jobLookupSchema,
  jobLocationSchema,
  jobSearchSchema,
  jobTransitionSchema,
  jobAssignmentsSchema,
  jobAssignmentSearchSchema,
  jobAssignmentTeamSchema,
  jobGeofenceSettingsSchema,
  companyOfficeSchema,
} from './jobs.schemas'
import {
  JobConflictError,
  JobWorkflowError,
  officeManagementPermissions,
} from './jobs.rules'
import { locationSearchSchema } from './job-locations.schemas'
import {
  searchJobLocations,
  suggestCompanyJobAddress,
} from './server/job-locations.service.server'
import {
  createCompanyJob,
  getUnreadCompanyJobs,
  acknowledgeCompanyJob,
  editCompanyJob,
  getCompanyJob,
  listCompanyJobs,
  transitionCompanyJob,
  saveCompanyJobAssignments,
  listJobAssignmentCandidates,
  getJobAssignmentTeam,
  getCompanyJobGeofenceSettings,
  saveCompanyJobGeofenceSettings,
  getCompanyOffice,
  saveCompanyOfficeLocation,
} from './server/jobs.service.server'

async function safely<T>(action: () => Promise<T>) {
  setResponseHeader('Cache-Control', 'private, no-store')
  try {
    return { ok: true as const, value: await enforcePolicy(action) }
  } catch (error) {
    if (error instanceof AuthorizationError) throw error
    return {
      ok: false as const,
      code:
        error instanceof JobConflictError
          ? ('conflict' as const)
          : ('failed' as const),
      message:
        error instanceof JobWorkflowError
          ? error.message
          : 'სამუშაოს მონაცემები ვერ დამუშავდა. სცადეთ ხელახლა.',
    }
  }
}
export const readJobs = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .validator(jobSearchSchema)
  .handler(({ context, data }) =>
    safely(() => listCompanyJobs(context.actor, data)),
  )
export const readJobGeofenceSettings = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .handler(({ context }) =>
    safely(() => getCompanyJobGeofenceSettings(context.actor)),
  )

export const updateJobGeofenceSettings = createServerFn({ method: 'POST' })
  .middleware([
    permissionsMiddleware('manage.access', 'gps.read', 'gps.manage'),
  ])
  .validator(jobGeofenceSettingsSchema)
  .handler(({ context, data }) =>
    safely(() => saveCompanyJobGeofenceSettings(context.actor, data)),
  )
export const readCompanyOffice = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .handler(({ context }) => safely(() => getCompanyOffice(context.actor)))

export const updateCompanyOffice = createServerFn({ method: 'POST' })
  .middleware([permissionsMiddleware(...officeManagementPermissions)])
  .validator(companyOfficeSchema)
  .handler(({ context, data }) =>
    safely(() => saveCompanyOfficeLocation(context.actor, data)),
  )
export const readJobAssignmentCandidates = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .validator(jobAssignmentSearchSchema)
  .handler(({ context, data }) =>
    safely(() => listJobAssignmentCandidates(context.actor, data)),
  )
export const readJobAssignmentTeam = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .validator(jobAssignmentTeamSchema)
  .handler(({ context, data }) =>
    safely(() => getJobAssignmentTeam(context.actor, data)),
  )
export const saveJobAssignments = createServerFn({ method: 'POST' })
  .middleware([authenticatedMiddleware])
  .validator(jobAssignmentsSchema)
  .handler(({ context, data }) =>
    safely(() => saveCompanyJobAssignments(context.actor, data)),
  )
export const readUnreadJobs = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .handler(({ context }) => safely(() => getUnreadCompanyJobs(context.actor)))
export const markJobRead = createServerFn({ method: 'POST' })
  .middleware([authenticatedMiddleware])
  .validator(jobLookupSchema)
  .handler(({ context, data }) =>
    safely(() => acknowledgeCompanyJob(context.actor, data)),
  )
// Search may populate a shared cache and reserve provider capacity, so it is an explicit POST action.
export const findJobLocations = createServerFn({ method: 'POST' })
  .middleware([authenticatedMiddleware])
  .validator(locationSearchSchema)
  .handler(({ context, data }) =>
    safely(() => searchJobLocations(context.actor, data)),
  )
export const suggestJobAddress = createServerFn({ method: 'POST' })
  .middleware([authenticatedMiddleware])
  .validator(jobLocationSchema)
  .handler(({ context, data }) =>
    safely(() => suggestCompanyJobAddress(context.actor, data)),
  )
export const readJob = createServerFn({ method: 'GET' })
  .middleware([authenticatedMiddleware])
  .validator(jobLookupSchema)
  .handler(({ context, data }) =>
    safely(() => getCompanyJob(context.actor, data)),
  )
export const createJob = createServerFn({ method: 'POST' })
  .middleware([authenticatedMiddleware])
  .validator(createJobSchema)
  .handler(({ context, data }) =>
    safely(() => createCompanyJob(context.actor, data)),
  )
export const editJob = createServerFn({ method: 'POST' })
  .middleware([authenticatedMiddleware])
  .validator(editJobSchema)
  .handler(({ context, data }) =>
    safely(() => editCompanyJob(context.actor, data)),
  )
export const changeJobStatus = createServerFn({ method: 'POST' })
  .middleware([authenticatedMiddleware])
  .validator(jobTransitionSchema)
  .handler(({ context, data }) =>
    safely(() => transitionCompanyJob(context.actor, data)),
  )
