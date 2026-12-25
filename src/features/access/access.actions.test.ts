import { describe, expect, it } from 'vitest'
import { platformPermissions } from '#/lib/authorization/permissions'
import {
  assignableRoles,
  availableAccountActions,
  canManageAccount,
  mayAdministerAccount,
  mayIssueAccountCode,
} from './access.actions'
import type { Actor } from '#/lib/authorization/actor'
import type { Role } from '#/lib/authorization/permissions'

const actor = (
  roles: Array<Role>,
  permissionOverrides?: Actor['permissionOverrides'],
): Actor => ({
  id: 'actor',
  name: 'მოქმედი პირი',
  email: null,
  emailVerified: false,
  roles,
  permissionOverrides,
})
const target = (
  roles: Array<Role>,
  allow: Array<(typeof platformPermissions)[number] | 'jobs.manage'> = [],
) => ({ id: 'target', roles, permissionOverrides: { allow, deny: [] } })
const hr = actor(['hr_manager'])
const admin = actor(['admin'])
const owner = actor(['owner'])

describe('account administration rules', () => {
  it('never lets anyone administer their own account', () => {
    for (const person of [hr, admin, owner])
      expect(
        mayAdministerAccount(person, { id: person.id, roles: person.roles }),
      ).toBe(false)
  })

  it('keeps administrator, accountant and owner accounts away from HR', () => {
    for (const role of ['admin', 'accountant'] as const) {
      expect(mayAdministerAccount(hr, target([role]))).toBe(false)
      expect(mayAdministerAccount(admin, target([role]))).toBe(true)
    }
    expect(mayAdministerAccount(admin, target(['owner']))).toBe(false)
    expect(mayAdministerAccount(owner, target(['owner']))).toBe(true)
  })

  it.each(platformPermissions)(
    'protects an ordinary employee individually granted %s',
    (permission) => {
      const elevated = target(['employee'], [permission])
      expect(mayAdministerAccount(hr, elevated)).toBe(false)
      expect(mayIssueAccountCode(hr, elevated)).toBe(false)
      expect(mayAdministerAccount(admin, elevated)).toBe(true)
    },
  )

  it('does not protect an employee whose individual grants are ordinary', () => {
    expect(mayIssueAccountCode(hr, target(['employee'], ['jobs.manage']))).toBe(
      true,
    )
  })

  it('lets HR manage a colleague in HR without issuing their codes', () => {
    const colleague = target(['employee', 'hr_manager'])
    expect(mayAdministerAccount(hr, colleague)).toBe(true)
    expect(mayIssueAccountCode(hr, colleague)).toBe(false)
    expect(mayIssueAccountCode(admin, colleague)).toBe(true)
    expect(mayIssueAccountCode(hr, target(['supervisor']))).toBe(true)
  })

  it('offers HR the field roles and platform administrators every provisionable role', () => {
    const fieldRoles = ['employee', 'production_specialist', 'sales_manager']
    expect(assignableRoles(hr)).toEqual(fieldRoles)
    expect(
      assignableRoles(actor(['admin'], { allow: [], deny: ['roles.manage'] })),
    ).toEqual(fieldRoles)
    for (const person of [admin, owner])
      expect(assignableRoles(person)).toEqual([
        'employee',
        'production_specialist',
        'supervisor',
        'sales_manager',
        'hr_manager',
        'accountant',
        'admin',
      ])
  })

  it('offers only the actions the server accepts', () => {
    const record = {
      userId: 'target',
      roles: 'hr_manager',
      permissionOverrides: { allow: [], deny: [] },
      state: 'active',
      employmentStatus: 'active',
    }
    expect(availableAccountActions(record, hr)).toEqual(['suspend'])
    expect(availableAccountActions(record, admin)).toEqual([
      'issue_reset',
      'suspend',
    ])
    expect(
      availableAccountActions({ ...record, state: 'suspended' }, hr),
    ).toEqual(['restore'])
    expect(
      availableAccountActions(
        { ...record, employmentStatus: 'inactive' },
        admin,
      ),
    ).toEqual(['suspend'])
    expect(canManageAccount(record, actor(['employee']))).toBe(false)
    expect(availableAccountActions(record, actor(['employee']))).toEqual([])
  })
})
