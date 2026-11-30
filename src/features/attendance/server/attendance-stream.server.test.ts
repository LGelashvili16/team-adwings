// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { attendanceRealtimeHandler } from './attendance-stream.server'
import type { Actor } from '#/lib/authorization/actor'

vi.mock('@tanstack/react-start/server-only', () => ({}))

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  isAssignedReviewer: vi.fn(),
}))

vi.mock('./attendance.repository.server', () => ({
  transactAttendance: <T,>(callback: (tx: unknown) => Promise<T>) =>
    callback({}),
}))
vi.mock('./attendance-review.policy.server', () => ({
  authorizeAttendanceWorkspace: mocks.authorize,
}))
vi.mock('./company-attendance.repository.server', () => ({
  isAssignedReviewer: mocks.isAssignedReviewer,
}))

const actor: Actor = {
  id: 'hr-1',
  name: 'HR',
  email: null,
  emailVerified: false,
  roles: ['hr_manager'],
}
const employeeId = '019abb95-5882-78b2-94c1-83d1093b44ca'

beforeEach(() => {
  vi.clearAllMocks()
})

it('sends snapshots and live changes to company-wide attendance readers', async () => {
  mocks.authorize.mockResolvedValue({
    actor,
    company: true,
    canReadAttendance: true,
    canReadTimesheets: true,
  })

  expect(await attendanceRealtimeHandler.snapshot(actor)).toEqual({
    event: 'attendance',
    data: { recipientId: 'hr-1', changed: false },
  })
  expect(
    await attendanceRealtimeHandler.changed(actor, {
      topic: 'attendance',
      subjectId: employeeId,
    }),
  ).toEqual({
    event: 'attendance',
    data: { recipientId: 'hr-1', changed: true },
  })
  expect(mocks.isAssignedReviewer).not.toHaveBeenCalled()
})

it('scopes live updates for assigned reviewers to their assigned employees only', async () => {
  mocks.authorize.mockResolvedValue({
    actor,
    company: false,
    canReadAttendance: true,
    canReadTimesheets: false,
  })
  mocks.isAssignedReviewer.mockResolvedValueOnce(false).mockResolvedValueOnce(true)

  expect(
    await attendanceRealtimeHandler.changed(actor, {
      topic: 'attendance',
      subjectId: employeeId,
    }),
  ).toBeNull()
  expect(
    await attendanceRealtimeHandler.changed(actor, {
      topic: 'attendance',
      subjectId: employeeId,
    }),
  ).toEqual({
    event: 'attendance',
    data: { recipientId: 'hr-1', changed: true },
  })
})

it('suppresses attendance events for unauthorized actors and timesheet-only reviewers', async () => {
  mocks.authorize.mockResolvedValueOnce({
    actor,
    company: false,
    canReadAttendance: false,
    canReadTimesheets: true,
  })
  expect(
    await attendanceRealtimeHandler.changed(actor, {
      topic: 'attendance',
      subjectId: employeeId,
    }),
  ).toBeNull()

  mocks.authorize.mockRejectedValueOnce(new AuthorizationError())
  expect(await attendanceRealtimeHandler.snapshot(actor)).toBeNull()

  expect(
    await attendanceRealtimeHandler.changed(actor, {
      topic: 'attendance',
      recipientId: 'other-actor',
      subjectId: employeeId,
    }),
  ).toBeNull()
})
