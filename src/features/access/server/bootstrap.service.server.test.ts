// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthorizationError } from '#/lib/authorization/authorization-error'
import {
  AccountWorkflowError,
  bootstrapAdmin,
  bootstrapOwner,
  recoverAdminCode,
  recoverOwnerCode,
} from './access.service.server'

const mocks = vi.hoisted(() => ({
  existingPrivileged: [] as Array<{ id: string }>,
  userIdForCode: vi.fn<(code: string) => Promise<string | undefined>>(),
  lockedAccount: vi.fn(),
  insertEmployee: vi.fn(),
  updateIdentity: vi.fn(),
  setEmployment: vi.fn(),
  revokeAccess: vi.fn(),
  challengeCodeExists: vi.fn(),
  storeChallenge: vi.fn(),
  auditAccess: vi.fn(),
  provisionIdentity: vi.fn(),
  initializeEmployeeDayOffBalance: vi.fn(),
  assignInitialEmployeeWeek: vi.fn(),
  execute: vi.fn(),
  updateSet: vi.fn(),
}))

vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/lib/auth/provisioning.server', () => ({
  provisionIdentity: (...args: Array<unknown>) =>
    mocks.provisionIdentity(...args),
}))
vi.mock('#/features/leave/server/day-off-allowance.service.server', () => ({
  initializeEmployeeDayOffBalance: (...args: Array<unknown>) =>
    mocks.initializeEmployeeDayOffBalance(...args),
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
  assignInitialEmployeeWeek: (...args: Array<unknown>) =>
    mocks.assignInitialEmployeeWeek(...args),
  readCompanyWeek: vi.fn(),
  readEmployeeWorkLocations: vi.fn(),
  replaceEmployeeWeek: vi.fn(),
  updateEmployeeWorkLocations: vi.fn(),
  ScheduleWorkflowError: class ScheduleWorkflowError extends Error {},
}))
vi.mock('./access.repository.server', () => ({
  transactAccounts: async (callback: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      execute: (...args: Array<unknown>) => mocks.execute(...args),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => mocks.existingPrivileged,
          }),
        }),
      }),
      update: () => ({
        set: (values: unknown) => ({
          where: async () => {
            mocks.updateSet(values)
          },
        }),
      }),
    }
    return callback(tx)
  },
  userIdForCode: (code: string) => mocks.userIdForCode(code),
  lockedAccount: (...args: Array<unknown>) => mocks.lockedAccount(...args),
  insertEmployee: (...args: Array<unknown>) => mocks.insertEmployee(...args),
  updateIdentity: (...args: Array<unknown>) => mocks.updateIdentity(...args),
  setEmployment: (...args: Array<unknown>) => mocks.setEmployment(...args),
  revokeAccess: (...args: Array<unknown>) => mocks.revokeAccess(...args),
  challengeCodeExists: (...args: Array<unknown>) =>
    mocks.challengeCodeExists(...args),
  storeChallenge: (...args: Array<unknown>) => mocks.storeChallenge(...args),
  auditAccess: (...args: Array<unknown>) => mocks.auditAccess(...args),
  readAccountAccess: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.existingPrivileged = []
  mocks.provisionIdentity.mockResolvedValue('user-1')
  mocks.insertEmployee.mockResolvedValue({ id: 'emp-1' })
  mocks.initializeEmployeeDayOffBalance.mockResolvedValue(undefined)
  mocks.assignInitialEmployeeWeek.mockResolvedValue(undefined)
  mocks.updateIdentity.mockResolvedValue(undefined)
  mocks.setEmployment.mockResolvedValue(undefined)
  mocks.revokeAccess.mockResolvedValue(undefined)
  mocks.challengeCodeExists.mockResolvedValue(false)
  mocks.storeChallenge.mockResolvedValue(true)
  mocks.auditAccess.mockResolvedValue(undefined)
  mocks.execute.mockResolvedValue(undefined)
})

describe('operator bootstrap and recovery', () => {
  it('bootstraps an admin account on a clean database', async () => {
    const challenge = await bootstrapAdmin({
      code: 'Admin-One',
      name: 'პირველი ადმინისტრატორი',
      contactEmail: 'admin@example.com',
    })

    expect(challenge.purpose).toBe('activation')
    expect(challenge.code).toHaveLength(6)
    expect(mocks.execute).toHaveBeenCalledTimes(1)
    expect(mocks.provisionIdentity).toHaveBeenCalledWith(
      expect.anything(),
      'პირველი ადმინისტრატორი',
      'admin-one',
      'admin@example.com',
    )
    expect(mocks.updateSet).toHaveBeenCalledWith({ roles: 'admin' })
    expect(mocks.updateIdentity).toHaveBeenCalledWith(
      expect.anything(),
      'user-1',
      'invited',
      null,
    )
    expect(mocks.auditAccess).toHaveBeenCalledWith(expect.anything(), {
      actorId: null,
      targetId: 'user-1',
      action: 'account.provisioned.admin',
      reason: 'პირველი ადმინისტრატორის პირველადი შექმნა.',
    })
  })

  it('refuses admin and owner bootstrap when a privileged account already exists', async () => {
    mocks.existingPrivileged = [{ id: 'existing-privileged' }]

    await expect(
      bootstrapAdmin({
        code: 'admin-one',
        name: 'ადმინისტრატორი',
        contactEmail: '',
      }),
    ).rejects.toThrow(AccountWorkflowError)
    await expect(
      bootstrapOwner({
        code: 'owner-one',
        name: 'მფლობელი',
        contactEmail: '',
      }),
    ).rejects.toThrow(AccountWorkflowError)
    expect(mocks.provisionIdentity).not.toHaveBeenCalled()
  })

  it('validates bootstrapAdmin input before opening a transaction', async () => {
    await expect(
      bootstrapAdmin({
        code: 'x',
        name: 'ადმინისტრატორი',
        contactEmail: '',
      }),
    ).rejects.toThrow()
    expect(mocks.execute).not.toHaveBeenCalled()
  })

  it('recovers an active or invited admin account and revokes existing access', async () => {
    mocks.userIdForCode.mockResolvedValue('admin-1')
    mocks.lockedAccount.mockResolvedValueOnce({
      identity: {
        roles: 'admin',
        activatedAt: new Date('2026-11-01T00:00:00Z'),
      },
      person: { id: 'emp-admin', effectiveStatus: 'inactive' },
    })

    const reset = await recoverAdminCode({
      code: 'admin-one',
      reason: 'ადმინისტრატორის ვინაობა გადამოწმებულია.',
    })
    expect(reset.purpose).toBe('reset')
    expect(mocks.revokeAccess).toHaveBeenCalledWith(
      expect.anything(),
      'admin-1',
    )
    expect(mocks.updateIdentity).toHaveBeenCalledWith(
      expect.anything(),
      'admin-1',
      'active',
    )
    expect(mocks.setEmployment).toHaveBeenCalledWith(
      expect.anything(),
      'admin-1',
      'active',
    )
    expect(mocks.auditAccess).toHaveBeenCalledWith(expect.anything(), {
      actorId: null,
      targetId: 'admin-1',
      action: 'account.operator_recovery',
      reason: 'ადმინისტრატორის ვინაობა გადამოწმებულია.',
    })

    mocks.lockedAccount.mockResolvedValueOnce({
      identity: { roles: 'admin', activatedAt: null },
      person: { id: 'emp-admin', effectiveStatus: 'active' },
    })
    const activation = await recoverAdminCode({
      code: 'admin-one',
      reason: 'ახალი აქტივაციის კოდის გაცემა.',
    })
    expect(activation.purpose).toBe('activation')
    expect(mocks.updateIdentity).toHaveBeenLastCalledWith(
      expect.anything(),
      'admin-1',
      'invited',
    )
  })

  it('restricts admin recovery to existing admin accounts and owner recovery to owner accounts', async () => {
    mocks.userIdForCode.mockResolvedValueOnce(undefined)
    await expect(
      recoverAdminCode({
        code: 'missing-admin',
        reason: 'არარსებული ანგარიშის აღდგენის მცდელობა.',
      }),
    ).rejects.toThrow(AccountWorkflowError)

    mocks.userIdForCode.mockResolvedValueOnce('owner-1')
    mocks.lockedAccount.mockResolvedValueOnce({
      identity: { roles: 'owner', activatedAt: new Date() },
      person: { id: 'emp-owner', effectiveStatus: 'active' },
    })
    await expect(
      recoverAdminCode({
        code: 'owner-one',
        reason: 'მფლობელის აღდგენა ადმინის სკრიპტით.',
      }),
    ).rejects.toThrow(AuthorizationError)

    mocks.userIdForCode.mockResolvedValueOnce('admin-1')
    mocks.lockedAccount.mockResolvedValueOnce({
      identity: { roles: 'admin', activatedAt: new Date() },
      person: { id: 'emp-admin', effectiveStatus: 'active' },
    })
    await expect(
      recoverOwnerCode({
        code: 'admin-one',
        reason: 'ადმინის აღდგენა მფლობელის სკრიპტით.',
      }),
    ).rejects.toThrow(AuthorizationError)
  })
})
