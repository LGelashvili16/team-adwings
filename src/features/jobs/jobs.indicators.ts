import { jobsToday } from './jobs.dates'
import type { JobStatus } from './jobs.types'

export const newJobPulseDuration = 5 * 60_000
/**
 * Stacking order for overlapping pins; higher is drawn on top. Closed jobs sit
 * beneath every open one, so finished work never covers a job still to be done.
 * GPS trackers use 5, above unselected jobs but below the selected one. Popups
 * opened from a pin use a higher layer of their own.
 */
export function jobMarkerPriority(
  indicators: { isNew: boolean; dueTomorrow: boolean; isOverdue: boolean },
  selected: boolean,
  status: JobStatus,
) {
  if (selected) return 6
  if (status === 'completed' || status === 'rejected') return 0
  const hasDeadlineIndicator = indicators.dueTomorrow || indicators.isOverdue
  if (indicators.isNew && hasDeadlineIndicator) return 4
  if (indicators.isNew) return 3
  return hasDeadlineIndicator ? 2 : 1
}
export function jobIndicators(
  job: {
    deadline?: string | null
    status: JobStatus
    createdAt?: string
    isUnread?: boolean
  },
  now = Date.now(),
) {
  const deadline =
    job.status === 'completed' || job.status === 'rejected'
      ? null
      : job.deadline
  const age = job.createdAt ? now - Date.parse(job.createdAt) : Infinity
  return {
    isOverdue: Boolean(deadline && deadline < jobsToday(new Date(now))),
    dueTomorrow: Boolean(
      deadline && deadline === jobsToday(new Date(now + 24 * 60 * 60_000)),
    ),
    isNew: job.isUnread === true,
    pulse: job.isUnread === true && age >= 0 && age < newJobPulseDuration,
  }
}
