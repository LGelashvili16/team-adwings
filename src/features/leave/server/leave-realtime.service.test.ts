// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Actor } from '#/lib/authorization/actor'

vi.mock('@tanstack/react-start/server-only', () => ({}))
const repository = vi.hoisted(() => ({
  transact: vi.fn((work: (tx: object) => unknown) => work({})),
  currentAccount: vi.fn(),
  requesterOf: vi.fn(),
  hasPendingReview: vi.fn(),
  hasUnreadOwn: vi.fn(),
  acknowledgeOwn: vi.fn(),
}))
const signalRealtime = vi.hoisted(() => vi.fn())
vi.mock('./leave.repository.server', () => repository)
vi.mock('#/lib/realtime/postgres-events.server', () => ({ signalRealtime }))
vi.mock('#/features/notifications/server/notifications.service.server', () => ({
  deliverNotifications: vi.fn(),
  settleNotifications: vi.fn(),
}))
vi.mock('#/features/scheduling/server/scheduling.service.server', () => ({
  getCompanyWorkday: vi.fn(),
}))
vi.mock('./day-off-allowance.service.server', () => ({}))
vi.mock(
  '#/features/business-trips/server/business-trip-presence.server',
  () => ({
    businessTripTitleInRange: vi.fn(async () => null),
  }),
)

const { leaveRealtimeState, acknowledgeOwnLeave } =
  await import('./leave.service.server')
const actor: Actor = {
  id: 'employee-1',
  name: 'ანა',
  email: null,
  emailVerified: false,
  // Stale/forged roles in the actor are ignored; current grants come from the account row.
  roles: ['admin'],
}
const requestId = '019a0000-0000-7000-8000-000000000001'
function account(roles: string, overrides = { allow: [], deny: [] }) {
  return {
    state: 'active',
    roles,
    permissionOverrides: overrides,
    employment: 'active',
  }
}

describe('leave realtime state', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    repository.hasPendingReview.mockResolvedValue(true)
    repository.hasUnreadOwn.mockResolvedValue(false)
  })

  it('reports pending requests only to current reviewers with management access', async () => {
    repository.currentAccount.mockResolvedValue(account('hr_manager'))
    expect(await leaveRealtimeState(actor)).toEqual({
      changed: false,
      hasPendingLeaveRequests: true,
      hasUnreadOwnLeave: false,
    })
    expect(repository.hasPendingReview).toHaveBeenCalledWith({}, actor.id)

    repository.currentAccount.mockResolvedValue(account('employee'))
    expect(await leaveRealtimeState(actor)).toMatchObject({
      hasPendingLeaveRequests: false,
    })
    repository.currentAccount.mockResolvedValue(
      account('hr_manager', { allow: [], deny: ['manage.access'] } as never),
    )
    expect(await leaveRealtimeState(actor)).toMatchObject({
      hasPendingLeaveRequests: false,
    })
  })

  it('stays silent for other accounts’ requests unless the stream may review them', async () => {
    const signal = { topic: 'leave' as const, subjectId: requestId }
    repository.currentAccount.mockResolvedValue(account('employee'))
    repository.requesterOf.mockResolvedValue('employee-2')
    expect(await leaveRealtimeState(actor, signal)).toBeNull()

    repository.requesterOf.mockResolvedValue(actor.id)
    repository.hasUnreadOwn.mockResolvedValue(true)
    expect(await leaveRealtimeState(actor, signal)).toEqual({
      changed: true,
      hasPendingLeaveRequests: false,
      hasUnreadOwnLeave: true,
    })

    repository.currentAccount.mockResolvedValue(account('hr_manager'))
    repository.requesterOf.mockResolvedValue('employee-2')
    expect(await leaveRealtimeState(actor, signal)).toMatchObject({
      changed: true,
      hasPendingLeaveRequests: true,
    })
  })

  it('returns nothing for suspended, terminated or missing accounts', async () => {
    repository.currentAccount.mockResolvedValue({
      ...account('hr_manager'),
      state: 'suspended',
    })
    expect(await leaveRealtimeState(actor)).toBeNull()
    repository.currentAccount.mockResolvedValue({
      ...account('hr_manager'),
      employment: 'terminated',
    })
    expect(await leaveRealtimeState(actor)).toBeNull()
    repository.currentAccount.mockResolvedValue(undefined)
    expect(await leaveRealtimeState(actor)).toBeNull()
  })
})

describe('own leave acknowledgement', () => {
  beforeEach(() => vi.clearAllMocks())

  it('validates input, scopes receipts to the actor and signals only that account', async () => {
    repository.currentAccount.mockResolvedValue(account('employee'))
    repository.acknowledgeOwn.mockResolvedValue(true)
    const items = [{ id: requestId, revision: 2 }]
    expect(await acknowledgeOwnLeave(actor, { items })).toEqual({
      changed: true,
    })
    expect(repository.acknowledgeOwn).toHaveBeenCalledWith({}, actor.id, items)
    expect(signalRealtime).toHaveBeenCalledWith(
      {},
      { topic: 'leave', recipientId: actor.id },
    )

    repository.acknowledgeOwn.mockResolvedValue(false)
    signalRealtime.mockClear()
    await acknowledgeOwnLeave(actor, { items })
    expect(signalRealtime).not.toHaveBeenCalled()
  })

  it('rejects anonymous calls and malformed or oversized receipts', async () => {
    await expect(
      acknowledgeOwnLeave(null, { items: [{ id: requestId, revision: 0 }] }),
    ).rejects.toThrow()
    for (const items of [
      [],
      [{ id: 'not-a-uuid', revision: 0 }],
      [{ id: requestId, revision: -1 }],
      Array.from({ length: 21 }, () => ({ id: requestId, revision: 0 })),
    ])
      await expect(acknowledgeOwnLeave(actor, { items })).rejects.toThrow()
    expect(repository.acknowledgeOwn).not.toHaveBeenCalled()
  })
})
