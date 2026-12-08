import { hasPermission } from '#/lib/authorization/permissions'
import type { PermissionSubject } from '#/lib/authorization/permissions'
import type { ComplaintStatus, ComplaintVisibility } from './complaints.schemas'

export type ComplaintScope = { id: string; authorization: PermissionSubject }
export type ScopedComplaint = {
  requesterId: string
  assigneeId: string | null
  visibility: ComplaintVisibility
}
export function canReviewComplaints(actor: ComplaintScope) {
  return (
    hasPermission(actor.authorization, 'complaints.review.all') ||
    hasPermission(actor.authorization, 'complaints.review.assigned')
  )
}
export function canReadComplaint(actor: ComplaintScope, item: ScopedComplaint) {
  if (item.requesterId === actor.id) return true
  if (item.visibility === 'hr_only')
    return (
      hasPermission(actor.authorization, 'complaints.review.all') &&
      hasPermission(actor.authorization, 'complaints.read.confidential')
    )
  return (
    hasPermission(actor.authorization, 'complaints.review.all') ||
    (item.assigneeId === actor.id &&
      hasPermission(actor.authorization, 'complaints.review.assigned'))
  )
}
export function canManageComplaint(
  actor: ComplaintScope,
  item: ScopedComplaint,
) {
  return item.requesterId !== actor.id && canReadComplaint(actor, item)
}
export function canAssignComplaint(
  actor: ComplaintScope,
  item: ScopedComplaint,
) {
  return (
    canManageComplaint(actor, item) &&
    hasPermission(actor.authorization, 'complaints.review.all')
  )
}
/** A quick fix may be resolved straight from new; completed complaints only reopen to review. */
export function canChangeComplaintStatus(
  from: ComplaintStatus,
  to: ComplaintStatus,
) {
  return (
    (from === 'new' && to !== 'new') ||
    (from === 'in_review' && (to === 'resolved' || to === 'closed')) ||
    ((from === 'resolved' || from === 'closed') && to === 'in_review')
  )
}

/**
 * Per-account unread state for one complaint row.
 * - complaint: a reviewer has never opened a complaint created after read tracking began.
 * - activity: someone else replied, changed status or reassigned it since this account last read it.
 * The account's own changes advance its receipt in the same transaction, so they never count.
 * Review lists ignore closed and resolved records, matching the management navigation dot;
 * the requester still sees the outcome of a completed complaint.
 */
export type ComplaintUnread = 'complaint' | 'activity'
export function complaintUnreadState(input: {
  revision: number
  readRevision: number | null
  readBaselineRevision: number | null
  status: ComplaintStatus
  review: boolean
}): ComplaintUnread | null {
  if (
    input.review &&
    (input.status === 'closed' || input.status === 'resolved')
  )
    return null
  const seen = [input.readRevision, input.readBaselineRevision].filter(
    (value): value is number => value !== null,
  )
  if (!seen.length) return input.review ? 'complaint' : 'activity'
  return Math.max(...seen) < input.revision ? 'activity' : null
}
