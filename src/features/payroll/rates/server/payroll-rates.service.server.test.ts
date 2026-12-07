// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import { DEFAULT_PAYROLL_RATE_RULES } from '../payroll-rates.rules'
import {
  PayrollRatesError,
  cancelPayrollRates,
  readOwnPayrollRates,
  readPayrollRates,
  savePayrollRates,
} from './payroll-rates.service.server'
import type { Actor } from '#/lib/authorization/actor'
import type { RatePolicyEvent } from './payroll-rates.repository.server'

const mocks = vi.hoisted(() => ({
  account: {
    roles: 'accountant',
    permissionOverrides: null as null | object,
    state: 'active',
  },
  events: [] as RatePolicyEvent[],
  currentMonthPaid: false,
  insertEvent: vi.fn(),
}))

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/features/scheduling/server/scheduling.service.server', () => ({
  getCompanyWorkday: () =>
    Promise.resolve({ date: '2026-12-07', timezone: 'Asia/Tbilisi' }),
}))
vi.mock('../../server/payroll-settings.repository.server', () => ({
  currentAccount: () =>
    Promise.resolve({ account: mocks.account, person: { status: 'active' } }),
}))
vi.mock('../../server/salary.repository.server', () => ({
  countCurrentHourly: () => Promise.resolve(3),
}))
vi.mock('./payroll-rates.repository.server', () => ({
  transactPayrollRates: (run: (tx: object) => unknown) => run({}),
  lockRates: () => Promise.resolve(),
  latestVersion: () => Promise.resolve(mocks.events.at(-1)?.version ?? 0),
  listEvents: () => Promise.resolve(mocks.events),
  listHistory: () => Promise.resolve({ rows: [], total: 0 }),
  monthHasPayments: () => Promise.resolve(mocks.currentMonthPaid),
  insertEvent: (...args: Array<unknown>) => mocks.insertEvent(...args),
}))

const actor: Actor = {
  id: 'user-1',
  name: 'ბუღალტერი',
  email: null,
  emailVerified: true,
  roles: ['accountant'],
}

const changedRules = { ...DEFAULT_PAYROLL_RATE_RULES, eveningPercent: 115 }

function saveInput(overrides: Record<string, unknown> = {}) {
  return {
    effectiveMonth: '2027-01',
    rules: changedRules,
    reason: 'ახალი შიდა წესი',
    expectedVersion: 0,
    ...overrides,
  }
}

beforeEach(() => {
  mocks.account = {
    roles: 'accountant',
    permissionOverrides: null,
    state: 'active',
  }
  mocks.events = []
  mocks.currentMonthPaid = false
  mocks.insertEvent.mockReset().mockResolvedValue(undefined)
})

describe('payroll rates authorization', () => {
  it('rejects anonymous callers and accounts without payroll access', async () => {
    await expect(readPayrollRates(null)).rejects.toBeInstanceOf(
      AuthorizationError,
    )
    mocks.account = { ...mocks.account, roles: 'employee' }
    await expect(readPayrollRates(actor)).rejects.toBeInstanceOf(
      AuthorizationError,
    )
    await expect(savePayrollRates(actor, saveInput())).rejects.toBeInstanceOf(
      AuthorizationError,
    )
    expect(mocks.insertEvent).not.toHaveBeenCalled()
  })

  it('re-reads stored roles, so a revoked configure grant can view but not save', async () => {
    mocks.account = {
      ...mocks.account,
      permissionOverrides: { allow: [], deny: ['payroll.configure'] },
    }
    const view = await readPayrollRates(actor)
    expect(view.canEdit).toBe(false)
    await expect(savePayrollRates(actor, saveInput())).rejects.toBeInstanceOf(
      AuthorizationError,
    )
  })

  it('lets any signed-in user read their own rules without authors or reasons', async () => {
    mocks.account = { ...mocks.account, roles: 'employee' }
    mocks.events = [
      {
        version: 1,
        effectiveMonth: '2027-01-01',
        rules: changedRules,
        cancelsVersion: null,
      },
    ]
    const own = await readOwnPayrollRates(actor)
    expect(own).toEqual({
      currentMonth: '2026-12',
      current: DEFAULT_PAYROLL_RATE_RULES,
      upcoming: { effectiveMonth: '2027-01', rules: changedRules },
    })
  })
})

describe('scheduled changes', () => {
  it('lists only the change in force for each month', async () => {
    const later = { ...changedRules, nightPercent: 140 }
    mocks.events = [
      {
        version: 1,
        effectiveMonth: '2027-01-01',
        rules: changedRules,
        cancelsVersion: null,
      },
      {
        version: 2,
        effectiveMonth: '2027-01-01',
        rules: later,
        cancelsVersion: null,
      },
      {
        version: 3,
        effectiveMonth: '2027-03-01',
        rules: changedRules,
        cancelsVersion: null,
      },
    ]
    const view = await readPayrollRates(actor)
    expect(view.scheduled.map((change) => change.version)).toEqual([2, 3])
    expect(view.latestVersion).toBe(3)
  })
})

describe('saving and cancelling payroll rates', () => {
  it('records the change with the actor, reason and next version', async () => {
    await savePayrollRates(actor, saveInput())
    expect(mocks.insertEvent).toHaveBeenCalledWith(
      {},
      {
        version: 1,
        effectiveMonth: '2027-01-01',
        rules: changedRules,
        actorId: 'user-1',
        reason: 'ახალი შიდა წესი',
      },
    )
  })

  it('records a default audit note when the reason is left empty', async () => {
    await savePayrollRates(actor, saveInput({ reason: '' }))
    expect(mocks.insertEvent).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ reason: 'ანაზღაურების წესები შეიცვალა.' }),
    )
  })

  it('allows the current month until its pay is issued, then only next month', async () => {
    await savePayrollRates(actor, saveInput({ effectiveMonth: '2026-12' }))
    expect(mocks.insertEvent).toHaveBeenCalledTimes(1)

    mocks.currentMonthPaid = true
    await expect(
      savePayrollRates(actor, saveInput({ effectiveMonth: '2026-12' })),
    ).rejects.toThrow(
      'მიმდინარე თვის ხელფასი უკვე გაიცა. ცვლილება შემდეგი თვიდან დაიწყება.',
    )
    await expect(
      savePayrollRates(actor, saveInput({ effectiveMonth: '2026-11' })),
    ).rejects.toBeInstanceOf(PayrollRatesError)
  })

  it('rejects stale versions and changes identical to the applicable rules', async () => {
    mocks.events = [
      {
        version: 1,
        effectiveMonth: '2027-01-01',
        rules: changedRules,
        cancelsVersion: null,
      },
    ]
    await expect(savePayrollRates(actor, saveInput())).rejects.toThrow(
      'წესები სხვა მომხმარებელმა შეცვალა. განაახლეთ გვერდი და გადაამოწმეთ ცვლილებები.',
    )
    await expect(
      savePayrollRates(actor, saveInput({ expectedVersion: 1 })),
    ).rejects.toThrow(
      'არჩეული თვისთვის ეს წესები უკვე მოქმედებს. შეცვალეთ მინიმუმ ერთი მნიშვნელობა.',
    )
  })

  it('cancels a scheduled change once and keeps it out of later reads', async () => {
    mocks.events = [
      {
        version: 1,
        effectiveMonth: '2027-01-01',
        rules: changedRules,
        cancelsVersion: null,
      },
    ]
    await cancelPayrollRates(actor, { version: 1, expectedVersion: 1 })
    expect(mocks.insertEvent).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        version: 2,
        cancelsVersion: 1,
        reason: 'დაგეგმილი ცვლილება გაუქმდა.',
      }),
    )

    mocks.events = [
      ...mocks.events,
      {
        version: 2,
        effectiveMonth: '2027-01-01',
        rules: null,
        cancelsVersion: 1,
      },
    ]
    expect((await readPayrollRates(actor)).scheduled).toEqual([])
    await expect(
      cancelPayrollRates(actor, {
        version: 1,
        reason: 'მეორე მცდელობა',
        expectedVersion: 2,
      }),
    ).rejects.toThrow('ცვლილება ვერ მოიძებნა ან უკვე გაუქმებულია.')
  })
})
