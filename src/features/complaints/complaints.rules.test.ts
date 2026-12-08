import { expect, it } from 'vitest'
import {
  canAssignComplaint,
  canChangeComplaintStatus,
  canManageComplaint,
  canReadComplaint,
  complaintUnreadState,
} from './complaints.rules'
import {
  createComplaintSchema,
  complaintSearchSchema,
  complaintReadSchema,
  complaintReplySchema,
} from './complaints.schemas'
import type { Role } from '#/lib/authorization/permissions'

const actor = (id: string, role: Role) => ({ id, authorization: [role] })
const standard = {
  requesterId: 'worker',
  assigneeId: 'supervisor',
  visibility: 'standard' as const,
}
it('keeps ownership, assigned review and confidential permissions separate', () => {
  expect(canReadComplaint(actor('worker', 'employee'), standard)).toBe(true)
  expect(canManageComplaint(actor('worker', 'hr_manager'), standard)).toBe(
    false,
  )
  expect(canManageComplaint(actor('supervisor', 'supervisor'), standard)).toBe(
    false,
  )
  const scopedReviewer = {
    id: 'supervisor',
    authorization: {
      roles: ['admin'] as Array<Role>,
      permissionOverrides: {
        allow: [
          'complaints.review.assigned',
        ] as Array<'complaints.review.assigned'>,
        deny: ['complaints.review.all'] as Array<'complaints.review.all'>,
      },
    },
  }
  expect(canManageComplaint(scopedReviewer, standard)).toBe(true)
  expect(canAssignComplaint(scopedReviewer, standard)).toBe(false)
  expect(canAssignComplaint(actor('supervisor', 'supervisor'), standard)).toBe(
    false,
  )
  expect(canReadComplaint(actor('other', 'supervisor'), standard)).toBe(false)
  const confidential = { ...standard, visibility: 'hr_only' as const }
  expect(
    canReadComplaint(actor('supervisor', 'supervisor'), confidential),
  ).toBe(false)
  expect(canReadComplaint(actor('hr', 'hr_manager'), confidential)).toBe(true)
  expect(canReadComplaint(actor('admin', 'admin'), confidential)).toBe(true)
  expect(
    canReadComplaint(
      {
        id: 'admin',
        authorization: {
          roles: ['admin'],
          permissionOverrides: {
            allow: [],
            deny: ['complaints.read.confidential'],
          },
        },
      },
      confidential,
    ),
  ).toBe(false)
  expect(canReadComplaint(actor('owner', 'owner'), confidential)).toBe(true)
})
it('allows resolving new complaints directly and explicit reopening', () => {
  expect(canChangeComplaintStatus('new', 'resolved')).toBe(true)
  expect(canChangeComplaintStatus('new', 'closed')).toBe(true)
  expect(canChangeComplaintStatus('new', 'new')).toBe(false)
  expect(canChangeComplaintStatus('new', 'in_review')).toBe(true)
  expect(canChangeComplaintStatus('closed', 'resolved')).toBe(false)
  expect(canChangeComplaintStatus('in_review', 'resolved')).toBe(true)
  expect(canChangeComplaintStatus('closed', 'in_review')).toBe(true)
  expect(canChangeComplaintStatus('resolved', 'new')).toBe(false)
})
it('validates bounded content, pagination, identifiers and writable fields', () => {
  const value = {
    submissionId: '019aac01-0000-7000-8000-000000000001',
    title: ' თემა ',
    description: ' აღწერა ',
    category: 'other',
  }
  expect(createComplaintSchema.parse(value).title).toBe('თემა')
  for (const invalid of [
    { ...value, title: ' ' },
    { ...value, requesterId: 'other' },
    { ...value, description: 'x'.repeat(5001) },
    { ...value, visibility: 'public' },
    { ...value, visibility: 'hr_only' },
    { ...value, visibility: 'standard' },
  ])
    expect(createComplaintSchema.safeParse(invalid).success).toBe(false)
  expect(complaintSearchSchema.safeParse({ page: -1 }).success).toBe(false)
  expect(complaintSearchSchema.safeParse({ complaintId: 'bad' }).success).toBe(
    false,
  )
  expect(
    complaintReplySchema.safeParse({
      id: value.submissionId,
      submissionId: value.submissionId,
      body: '',
    }).success,
  ).toBe(false)
})

it('derives per-account complaint unread state from receipts and the historical baseline', () => {
  const state = (value: Partial<Parameters<typeof complaintUnreadState>[0]>) =>
    complaintUnreadState({
      revision: 0,
      readRevision: null,
      readBaselineRevision: null,
      status: 'new',
      review: true,
      ...value,
    })
  // A reviewer who never opened a new complaint sees it as new, even after employee replies.
  expect(state({})).toBe('complaint')
  expect(state({ revision: 2 })).toBe('complaint')
  // After opening, only later activity by others raises the revision past the receipt.
  expect(state({ revision: 2, readRevision: 2 })).toBeNull()
  expect(state({ revision: 3, readRevision: 2 })).toBe('activity')
  // Historical complaints count as read up to their migration baseline.
  expect(state({ revision: 4, readBaselineRevision: 4 })).toBeNull()
  expect(state({ revision: 5, readBaselineRevision: 4 })).toBe('activity')
  expect(
    state({ revision: 5, readRevision: 5, readBaselineRevision: 4 }),
  ).toBeNull()
  // Completed complaints leave the reviewer's queue but still inform the requester.
  for (const status of ['closed', 'resolved'] as const) {
    expect(state({ revision: 3, readRevision: 1, status })).toBeNull()
    expect(state({ revision: 3, readRevision: 1, status, review: false })).toBe(
      'activity',
    )
  }
  expect(state({ review: false, status: 'in_review' })).toBe('activity')
})
it('validates complaint read receipts strictly', () => {
  const id = '019aac01-0000-7000-8000-000000000001'
  expect(complaintReadSchema.parse({ id, revision: 3 })).toEqual({
    id,
    revision: 3,
  })
  for (const input of [
    { id, revision: -1 },
    { id, revision: 1.5 },
    { id: 'not-an-id', revision: 1 },
    { id, revision: 1, userId: 'someone-else' },
  ])
    expect(complaintReadSchema.safeParse(input).success).toBe(false)
})
