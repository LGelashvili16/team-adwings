import { describe, expect, it } from 'vitest'
import { permissionSchema, roleSchema } from '#/lib/authorization/permissions'
import { roleCatalogSearchSchema } from './admin-access.schemas'
import { permissionGroups } from './permission-groups'
import { comparePermissions, describeRole } from './role-catalog'

const listed = (groups: ReturnType<typeof comparePermissions>) =>
  groups.flatMap((group) => group.permissions)

describe('role catalogue', () => {
  it('places every permission in exactly one area', () => {
    const grouped = permissionGroups.flatMap((group) => [...group.permissions])
    expect([...grouped].sort()).toEqual([...permissionSchema.options].sort())
  })
  it('separates the areas a role reaches from those it does not', () => {
    const accountant = describeRole('accountant')
    expect(accountant.granted).toBe(5)
    expect(accountant.reached.map((group) => group.id)).toEqual([
      'workspace',
      'payroll',
    ])
    expect(accountant.unreached).toHaveLength(permissionGroups.length - 2)
    expect(describeRole('employee').reached).toEqual([])
    expect(describeRole('owner').granted).toBe(permissionSchema.options.length)
  })
  it('keeps only permissions on which the compared roles disagree', () => {
    const roles = ['supervisor', 'hr_manager'] as const
    const all = listed(comparePermissions({ roles }))
    const different = listed(comparePermissions({ roles, different: true }))
    expect(all).toHaveLength(permissionSchema.options.length)
    expect(different).toContain('teams.manage')
    expect(different).toContain('leave.review')
    // Both hold GPS access and neither administers accounts.
    expect(different).not.toContain('gps.read')
    expect(different).not.toContain('users.manage')
    expect(
      comparePermissions({ roles: ['admin', 'owner'], different: true }),
    ).toEqual([])
  })
  it('ignores the differences filter when it could not be offered', () => {
    for (const roles of [roleSchema.options, ['hr_manager'] as const])
      expect(
        listed(comparePermissions({ roles, different: true })),
      ).toHaveLength(permissionSchema.options.length)
  })
  it('finds permissions by label, and a whole area by its name', () => {
    const roles = roleSchema.options
    expect(listed(comparePermissions({ roles, q: ' gps ' }))).toEqual([
      'jobs.assign',
      'gps.read',
      'gps.manage',
      'payroll.gps.review',
    ])
    expect(
      comparePermissions({ roles, q: 'მართვის სივრცე' }).map(
        (group) => group.id,
      ),
    ).toEqual(['workspace'])
    expect(comparePermissions({ roles, q: 'არარსებული' })).toEqual([])
  })
  it('repairs edited URL values instead of failing the page', () => {
    expect(
      roleCatalogSearchSchema.parse({
        view: 'matrix',
        role: 'superadmin',
        roles: ['superadmin'],
        different: 'yes',
        q: 5,
      }),
    ).toEqual({})
    expect(
      roleCatalogSearchSchema.parse({ roles: ['owner', 'employee', 'owner'] }),
    ).toEqual({ roles: ['employee', 'owner'] })
  })
})
