import {
  hasEveryPermission,
  hasPermission,
} from '#/lib/authorization/permissions'
import type { Permission } from '#/lib/authorization/permissions'
import type { Actor } from '#/lib/authorization/actor'
import { activeJobStatuses, jobStatusSchema } from './jobs.schemas'
import type { JobStatus } from './jobs.types'

/**
 * Who may set or move the company office: administrators and owners only. Company settings is a
 * permission no other role holds, and management access keeps an individual grant from opening
 * it to an account outside management.
 */
export const officeManagementPermissions = [
  'manage.access',
  'company.configure',
] as const satisfies ReadonlyArray<Permission>

/** Display only; the server checks the same permissions again when saving. */
export function canManageCompanyOffice(actor: Actor) {
  return hasEveryPermission(actor, officeManagementPermissions)
}

export function hasJobCoordinates<
  T extends { longitude: number | null; latitude: number | null },
>(job: T): job is T & { longitude: number; latitude: number } {
  return job.longitude !== null && job.latitude !== null
}

/** Whether a status filter is exactly the default selection of open work. */
export const isActiveJobStatusFilter = (statuses: ReadonlyArray<JobStatus>) =>
  statuses.length === activeJobStatuses.length &&
  activeJobStatuses.every((status) => statuses.includes(status))

/**
 * Adds or removes one status from a filter, in the enum's order. Removing the
 * only status falls back to open work, because an empty filter shows nothing.
 */
export function withJobStatusFilter(
  statuses: ReadonlyArray<JobStatus>,
  status: JobStatus,
  included: boolean,
): Array<JobStatus> {
  const next = jobStatusSchema.options.filter((option) =>
    option === status ? included : statuses.includes(option),
  )
  return next.length ? next : [...activeJobStatuses]
}

export class JobWorkflowError extends Error {}
export class JobConflictError extends JobWorkflowError {}
export const canManageJobs = (actor: Actor) =>
  hasPermission(actor, 'jobs.manage')

export const canAssignJobs = (actor: Actor) =>
  actor.roles.some((role) => ['admin', 'owner', 'supervisor'].includes(role)) &&
  hasPermission(actor, 'jobs.assign')

export const canManageJobDetails = (actor: Actor, job: { createdBy: string }) =>
  actor.id === job.createdBy || hasPermission(actor, 'jobs.edit.all')

export const canEditJob = (
  actor: Actor,
  job: { status: JobStatus; createdBy: string },
) =>
  canManageJobDetails(actor, job) &&
  job.status !== 'completed' &&
  job.status !== 'rejected'

/** Claim grants are separate from management. Claiming is atomic; subsequent progress respects assignment. */
export function allowedJobTransitions(
  actor: Actor,
  job: { status: JobStatus; assigneeId: string | null; createdBy: string },
): Array<JobStatus> {
  if (job.status === 'completed' || job.status === 'rejected')
    return canManageJobDetails(actor, job) ? ['pending'] : []
  const manager = canManageJobs(actor)
  const complete = hasPermission(actor, 'jobs.complete.manage')
  if (job.status === 'pending') {
    const transitions: Array<JobStatus> = []
    if (complete) transitions.push('completed')
    if (hasPermission(actor, 'jobs.claim')) transitions.push('en_route')
    if (manager) transitions.push('rejected')
    return transitions
  }
  if (!manager && job.assigneeId !== actor.id)
    return complete ? ['completed'] : []
  switch (job.status) {
    case 'en_route':
      return complete
        ? [
            'completed',
            'on_site',
            'rejected',
            ...(manager ? ['pending' as const] : []),
          ]
        : manager
          ? ['on_site', 'rejected', 'pending']
          : ['on_site', 'rejected']
    case 'on_site': {
      // The assignee finishes their own visit; anyone else needs the completion permission.
      const finishes = complete || job.assigneeId === actor.id
      return [
        ...(finishes ? ['completed' as const] : []),
        'rejected',
        ...(manager ? ['pending' as const] : []),
      ]
    }
  }
}
