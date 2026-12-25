import { describe, expect, it } from 'vitest'
import {
  chooseExceptions,
  compareAuthorization,
  describeAuthorizationChange,
  permissionOutcome,
} from './account-authorization.rules'
import type { AccountAuthorization } from './account-authorization.rules'

const none = { allow: [], deny: [] }
const employee: AccountAuthorization = {
  roles: ['employee'],
  permissionOverrides: none,
}

describe('permission outcome', () => {
  it('names the roles that grant a permission', () => {
    expect(
      permissionOutcome(
        { roles: ['supervisor', 'hr_manager'], permissionOverrides: none },
        'gps.read',
      ),
    ).toMatchObject({
      choice: 'inherit',
      granted: true,
      grantingRoles: ['supervisor', 'hr_manager'],
    })
  })
  it('reports an individual grant that has no effect because only a role supplies it', () => {
    expect(
      permissionOutcome(
        {
          roles: ['employee'],
          permissionOverrides: { allow: ['gps.read'], deny: [] },
        },
        'gps.read',
      ),
    ).toMatchObject({ choice: 'allow', granted: false, canAllow: false })
  })
  it('lets an individual denial win over the role', () => {
    expect(
      permissionOutcome(
        {
          roles: ['sales_manager'],
          permissionOverrides: { allow: [], deny: ['jobs.manage'] },
        },
        'jobs.manage',
      ),
    ).toMatchObject({ choice: 'deny', granted: false, canAllow: true })
  })
  it('moves a permission between the lists and removes it when the role decides again', () => {
    const denied = chooseExceptions(
      { allow: ['jobs.manage'], deny: [] },
      'jobs.manage',
      'deny',
    )
    expect(denied).toEqual({ allow: [], deny: ['jobs.manage'] })
    expect(chooseExceptions(denied, 'jobs.manage', 'inherit')).toEqual(none)
  })
})

describe('authorization comparison', () => {
  it('ignores order and reports gained and lost permissions', () => {
    expect(
      compareAuthorization(
        { roles: ['employee', 'sales_manager'], permissionOverrides: none },
        { roles: ['sales_manager', 'employee'], permissionOverrides: none },
      ).changed,
    ).toBe(false)
    expect(
      compareAuthorization(
        { roles: ['sales_manager'], permissionOverrides: none },
        { roles: ['production_specialist'], permissionOverrides: none },
      ),
    ).toEqual({ changed: true, gained: ['jobs.claim'], lost: ['jobs.manage'] })
  })
  it('counts a denial that removes nothing today as a change', () => {
    expect(
      compareAuthorization(employee, {
        roles: ['employee'],
        permissionOverrides: { allow: [], deny: ['jobs.manage'] },
      }),
    ).toEqual({ changed: true, gained: [], lost: [] })
  })
})

describe('audit description', () => {
  it('states the change without a reason', () => {
    expect(
      describeAuthorizationChange(
        employee,
        {
          roles: ['sales_manager'],
          permissionOverrides: { allow: ['jobs.claim'], deny: [] },
        },
        '',
      ),
    ).toBe(
      'როლები: გაყიდვების მენეჯერი (იყო: თანამშრომელი). ყოველთვის ჩართული: სამუშაოს აღება (იყო: არ არის).',
    )
  })
  it('keeps the reason after the change', () => {
    expect(
      describeAuthorizationChange(
        employee,
        {
          roles: ['employee'],
          permissionOverrides: { allow: [], deny: ['jobs.manage'] },
        },
        'დროებით.',
      ),
    ).toBe(
      'როლები უცვლელია: თანამშრომელი. ყოველთვის გამორთული: სამუშაოების მართვა (იყო: არ არის). მიზეზი: დროებით.',
    )
  })
})
