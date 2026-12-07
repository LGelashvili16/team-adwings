// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setupCodeAlphabet, setupCodeLength } from '../access.rules'
import {
  AccountWorkflowError,
  hashSetupCode,
  issueChallenge,
} from './access.service.server'
import type { AccessTransaction } from './access.repository.server'

const mocks = vi.hoisted(() => ({
  challengeCodeExists: vi.fn(),
  storeChallenge: vi.fn(),
}))

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/lib/auth/provisioning.server', () => ({
  provisionIdentity: vi.fn(),
}))
vi.mock('#/features/leave/server/day-off-allowance.service.server', () => ({
  initializeEmployeeDayOffBalance: vi.fn(),
}))
vi.mock('#/features/employees/server/employment.service.server', () => ({
  closeEmploymentForDeparture: vi.fn(),
  createInitialEmployeeEmployment: vi.fn(),
  EmploymentError: class EmploymentError extends Error {},
}))
vi.mock(
  '#/features/attendance/server/attendance-reminders.service.server',
  () => ({
    closeAttendanceAtDeparture: vi.fn(),
  }),
)
vi.mock('#/features/payroll/server/monthly.service.server', () => ({
  MonthlyPayrollError: class MonthlyPayrollError extends Error {},
  addTerminationCompensation: vi.fn(),
  lockPayrollMonthForDeparture: vi.fn(),
}))
vi.mock('#/features/scheduling/server/scheduling.service.server', () => ({
  assignInitialEmployeeWeek: vi.fn(),
  readCompanyWeek: vi.fn(),
  readEmployeeWorkLocations: vi.fn(),
  replaceEmployeeWeek: vi.fn(),
  updateEmployeeWorkLocations: vi.fn(),
  ScheduleWorkflowError: class ScheduleWorkflowError extends Error {},
}))
vi.mock('./access.repository.server', () => ({
  challengeCodeExists: (...args: Array<unknown>) =>
    mocks.challengeCodeExists(...args),
  storeChallenge: (...args: Array<unknown>) => mocks.storeChallenge(...args),
  readAccountAccess: vi.fn(),
}))

const fakeTx = {} as AccessTransaction

beforeEach(() => {
  vi.clearAllMocks()
  mocks.challengeCodeExists.mockResolvedValue(false)
  mocks.storeChallenge.mockResolvedValue(true)
})

describe('setup code generation uniqueness', () => {
  it('generates a 6-character code from the allowed alphabet after checking uniqueness', async () => {
    const issued = await issueChallenge(fakeTx, 'user-1', 'hr-1', 'activation')

    expect(issued.code).toHaveLength(setupCodeLength)
    expect(issued.code).toMatch(
      new RegExp(`^[${setupCodeAlphabet}]{${setupCodeLength}}$`),
    )
    expect(mocks.challengeCodeExists).toHaveBeenCalledExactlyOnceWith(
      fakeTx,
      hashSetupCode(issued.code),
    )
    expect(mocks.storeChallenge).toHaveBeenCalledExactlyOnceWith(
      fakeTx,
      expect.objectContaining({
        userId: 'user-1',
        codeHash: hashSetupCode(issued.code),
        purpose: 'activation',
        issuedBy: 'hr-1',
      }),
    )
  })

  it('skips codes whose hash already exists and stores the first unique code', async () => {
    const candidates = ['ABC234', 'DEF567', 'GHJ89K']
    const existingHashes = new Set([
      hashSetupCode('ABC234'),
      hashSetupCode('DEF567'),
    ])
    mocks.challengeCodeExists.mockImplementation(
      async (_tx: unknown, codeHash: string) => existingHashes.has(codeHash),
    )
    let index = 0

    const issued = await issueChallenge(
      fakeTx,
      'user-2',
      'hr-1',
      'activation',
      () => candidates[index++],
    )

    expect(issued.code).toBe('GHJ89K')
    expect(mocks.challengeCodeExists).toHaveBeenCalledTimes(3)
    expect(mocks.storeChallenge).toHaveBeenCalledExactlyOnceWith(
      fakeTx,
      expect.objectContaining({
        userId: 'user-2',
        codeHash: hashSetupCode('GHJ89K'),
      }),
    )
  })

  it('retries when a concurrent insert collides on code_hash', async () => {
    const candidates = ['ABC234', 'GHJ89K']
    let index = 0
    mocks.storeChallenge
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)

    const issued = await issueChallenge(
      fakeTx,
      'user-3',
      'hr-1',
      'reset',
      () => candidates[index++],
    )

    expect(issued.code).toBe('GHJ89K')
    expect(mocks.challengeCodeExists).toHaveBeenCalledTimes(2)
    expect(mocks.storeChallenge).toHaveBeenCalledTimes(2)
  })

  it('fails with AccountWorkflowError when all generation attempts collide', async () => {
    mocks.challengeCodeExists.mockResolvedValue(true)

    await expect(
      issueChallenge(fakeTx, 'user-4', 'hr-1', 'activation', () => 'ABC234'),
    ).rejects.toThrow(AccountWorkflowError)
    expect(mocks.storeChallenge).not.toHaveBeenCalled()
  })
})
