import { createContext } from 'react'
import type { JobStatus } from './jobs.types'

/**
 * The jobs page's applied status filter, shared with status-change dialogs that
 * open deep inside map markers and detail panels. Outside the jobs workspace
 * there is no filter, and the value is null.
 */
export type JobsStatusFilter = {
  statuses: ReadonlyArray<JobStatus>
  /** Adds a status to the applied filter so its jobs become visible again. */
  show: (status: JobStatus) => void
}

export const JobsStatusFilterContext = createContext<JobsStatusFilter | null>(
  null,
)
