import { describe, expect, it } from 'vitest'
import { assertPermission } from './access'
import {
  hasAnyPermission,
  hasEveryPermission,
  hasPermission,
  parseRoles,
  permissionSchema,
  parsePermissionOverrides,
  permissionOverridesSchema,
  employeeRoleSchema,
  roleSchema,
  roleLabels,
  provisionableRoleSchema,
} from './permissions'
import type { Actor } from './actor'

describe('role and permission boundaries', () => {
  it('grants employment confirmation only to HR and platform administrators by default', () => {
    for (const role of roleSchema.options)
      expect(hasPermission([role], 'employees.employment.manage')).toBe(
        ['hr_manager', 'admin', 'owner'].includes(role),
      )
  })
  it('limits accountants to payroll configuration, salary agreements and management navigation', () => {
    expect(provisionableRoleSchema.safeParse('accountant').success).toBe(true)
    expect(employeeRoleSchema.safeParse('accountant').success).toBe(false)
    expect(parseRoles('employee,accountant')).toEqual([
      'employee',
      'accountant',
    ])
    for (const permission of permissionSchema.options)
      expect(hasPermission(['accountant'], permission)).toBe(
        [
          'manage.access',
          'payroll.configure',
          'payroll.read.all',
          'payroll.terms.manage',
          'payroll.manage',
        ].includes(permission),
      )
    for (const role of roleSchema.options)
      for (const permission of [
        'payroll.configure',
        'payroll.read.all',
        'payroll.terms.manage',
        'payroll.manage',
      ] as const)
        expect(hasPermission([role], permission)).toBe(
          ['hr_manager', 'accountant', 'admin', 'owner'].includes(role),
        )
    expect(
      hasPermission(
        {
          roles: ['accountant'],
          permissionOverrides: { allow: [], deny: ['payroll.configure'] },
        },
        'payroll.configure',
      ),
    ).toBe(false)
  })
  it('grants GPS salary approval only to HR and platform administrators by default', () => {
    for (const role of roleSchema.options)
      expect(hasPermission([role], 'payroll.gps.review')).toBe(
        ['hr_manager', 'admin', 'owner'].includes(role),
      )
  })
  it('grants announcement publishing only to HR and platform administrators by default', () => {
    for (const role of roleSchema.options)
      expect(hasPermission([role], 'announcements.manage')).toBe(
        ['hr_manager', 'admin', 'owner'].includes(role),
      )
  })
  it('keeps payroll management grants inside payroll roles even with individual overrides', () => {
    const payroll = [
      'payroll.configure',
      'payroll.read.all',
      'payroll.terms.manage',
      'payroll.manage',
    ] as const
    for (const role of roleSchema.options) {
      const subject = {
        roles: [role],
        permissionOverrides: {
          allow: [...payroll, 'manage.access' as const],
          deny: [],
        },
      }
      expect(hasEveryPermission(subject, payroll)).toBe(
        ['hr_manager', 'accountant', 'admin', 'owner'].includes(role),
      )
      expect(hasPermission(subject, 'manage.access')).toBe(
        ['supervisor', 'hr_manager', 'accountant', 'admin', 'owner'].includes(
          role,
        ),
      )
    }
    expect(hasEveryPermission(['employee', 'accountant'], payroll)).toBe(true)
  })
  it('offers exactly the five employee roles, with administration kept separate', () => {
    expect(employeeRoleSchema.options.map((role) => roleLabels[role])).toEqual([
      'თანამშრომელი',
      'წარმოების სპეციალისტი',
      'წარმოების უფროსი',
      'გაყიდვების მენეჯერი',
      'HR',
    ])
    expect(roleSchema.safeParse('admin').success).toBe(true)
    for (const role of ['admin', 'owner', 'operations_manager'])
      expect(employeeRoleSchema.safeParse(role).success).toBe(false)
    for (const role of ['operations_manager']) {
      expect(roleSchema.safeParse(role).success).toBe(false)
      expect(parseRoles(`employee,${role}`)).toEqual([])
    }
  })
  it('limits sales managers to job management', () => {
    expect(parseRoles('sales_manager')).toEqual(['sales_manager'])
    for (const permission of permissionSchema.options)
      expect(hasPermission(['sales_manager'], permission)).toBe(
        permission === 'jobs.manage',
      )
  })
  it('grants vacation review to HR, admins, and owners, with explicit denials taking precedence', () => {
    for (const role of ['hr_manager', 'admin', 'owner'] as const)
      expect(hasPermission([role], 'leave.review')).toBe(true)
    for (const role of [
      'employee',
      'production_specialist',
      'supervisor',
      'sales_manager',
    ] as const)
      expect(hasPermission([role], 'leave.review')).toBe(false)
    expect(
      hasPermission(
        {
          roles: ['admin'],
          permissionOverrides: { allow: [], deny: ['leave.review'] },
        },
        'leave.review',
      ),
    ).toBe(false)
  })
  it('recognizes the production team-management permission', () => {
    expect(permissionSchema.safeParse('teams.manage').success).toBe(true)
  })
  it('applies per-user grants and denials consistently across role and all-permission checks', () => {
    const employee = {
      roles: ['employee'] as const,
      permissionOverrides: {
        allow: ['manage.access', 'jobs.manage'] as const,
        deny: [],
      },
    }
    expect(
      hasPermission(
        {
          ...employee,
          permissionOverrides: {
            allow: [...employee.permissionOverrides.allow],
            deny: [],
          },
        },
        'jobs.manage',
      ),
    ).toBe(true)
    const admin = {
      roles: ['admin'] as const,
      permissionOverrides: {
        allow: [],
        deny: ['admin.access'] as Array<'admin.access'>,
      },
    }
    expect(hasPermission(admin, 'admin.access')).toBe(false)
    expect(hasEveryPermission(admin, ['admin.access', 'users.manage'])).toBe(
      false,
    )
    expect(
      hasPermission(
        {
          roles: ['owner'],
          permissionOverrides: parsePermissionOverrides({
            allow: ['unknown'],
            deny: [],
          }),
        },
        'users.manage',
      ),
    ).toBe(false)
    expect(
      permissionOverridesSchema.safeParse({
        allow: ['jobs.manage'],
        deny: ['jobs.manage'],
      }).success,
    ).toBe(false)
  })
  it('does not grant privileged access to employees or malformed stored roles', () => {
    for (const roles of [
      parseRoles('employee'),
      parseRoles(''),
      parseRoles('employee,superadmin'),
    ]) {
      for (const permission of permissionSchema.options)
        expect(hasPermission(roles, permission)).toBe(false)
    }
  })
  it('gives production specialists only the explicit job-claim grant', () => {
    for (const permission of permissionSchema.options)
      expect(hasPermission(['production_specialist'], permission)).toBe(
        permission === 'jobs.claim',
      )
  })
  it('grants administrators all declared permissions while honoring explicit denials', () => {
    expect(hasEveryPermission(['admin'], permissionSchema.options)).toBe(true)
    expect(
      hasPermission(
        {
          roles: ['admin'],
          permissionOverrides: { allow: [], deny: ['leave.review'] },
        },
        'leave.review',
      ),
    ).toBe(false)
    expect(hasPermission(['supervisor'], 'timesheets.review.team')).toBe(false)
    expect(hasPermission(['supervisor'], 'roles.manage')).toBe(false)
  })
  it('combines explicit grants without adding unrelated permissions', () => {
    expect(parseRoles('employee,supervisor,supervisor')).toEqual([
      'employee',
      'supervisor',
    ])
    expect(
      hasPermission(['accountant', 'hr_manager'], 'timesheets.review.team'),
    ).toBe(true)
    expect(hasPermission(['supervisor'], 'employees.manage')).toBe(false)
  })
  it('lets HR manage employees without granting platform or role administration', () => {
    expect(hasPermission(['hr_manager'], 'attendance.correct.all')).toBe(true)
    expect(hasPermission(['owner'], 'attendance.correct.all')).toBe(true)
    expect(hasPermission(['admin'], 'attendance.correct.all')).toBe(true)
    expect(hasPermission(['supervisor'], 'attendance.correct.all')).toBe(false)
    expect(
      hasEveryPermission(['hr_manager'], ['manage.access', 'employees.manage']),
    ).toBe(true)
    for (const permission of [
      'admin.access',
      'users.manage',
      'roles.manage',
    ] as const)
      expect(hasPermission(['hr_manager'], permission)).toBe(false)
    expect(
      hasEveryPermission(
        ['hr_manager'],
        ['attendance.read.all', 'attendance.configure'],
      ),
    ).toBe(true)
  })
  it('rejects an unauthorized direct access check', () => {
    const actor: Actor = {
      id: 'test-user',
      name: 'ტესტი',
      email: 'test@example.com',
      emailVerified: true,
      roles: ['employee'],
    }
    expect(() => assertPermission(actor, 'users.manage')).toThrow('წვდომა')
    expect(permissionSchema.safeParse('payroll.export').success).toBe(false)
  })
  it('requires explicit grants even for owners and denies empty permission checks', () => {
    expect(hasEveryPermission(['owner'], [])).toBe(false)
    expect(hasAnyPermission(['owner'], [])).toBe(false)
    // @ts-expect-error Exercise invalid runtime input beyond the typed interface.
    expect(hasPermission(['owner'], 'unknown')).toBe(false)
    // @ts-expect-error Exercise invalid persisted roles beyond the typed interface.
    expect(hasPermission(['unknown'], 'users.manage')).toBe(false)
    expect(hasEveryPermission(['owner'], permissionSchema.options)).toBe(true)
  })
  it('combines grants across roles for all/any checks', () => {
    const required = ['payroll.manage', 'attendance.read.all'] as const
    expect(hasEveryPermission(['accountant', 'hr_manager'], required)).toBe(
      true,
    )
    expect(hasEveryPermission(['accountant'], required)).toBe(false)
    expect(hasAnyPermission(['hr_manager'], required)).toBe(true)
    expect(hasAnyPermission(['employee'], required)).toBe(false)
  })
  it('keeps management permissions within assigned roles even with individual allows', () => {
    const allow = permissionSchema.options
    for (const [role, permission] of [
      ['employee', 'manage.access'],
      ['sales_manager', 'manage.access'],
      ['production_specialist', 'gps.read'],
      ['supervisor', 'attendance.read.team'],
      ['supervisor', 'complaints.review.assigned'],
      ['hr_manager', 'teams.manage'],
      ['accountant', 'gps.manage'],
      ['sales_manager', 'jobs.assign'],
      ['hr_manager', 'jobs.assign'],
    ] as const)
      expect(
        hasPermission(
          { roles: [role], permissionOverrides: { allow, deny: [] } },
          permission,
        ),
      ).toBe(false)

    for (const role of ['supervisor', 'hr_manager'] as const)
      expect(
        hasEveryPermission([role], ['manage.access', 'gps.read', 'gps.manage']),
      ).toBe(true)
  })
})

it.each(['attendance.correct.self', 'attendance.review.self'] as const)(
  'grants %s only to HR, administrators and owners by default',
  (permission) => {
    expect(hasPermission(['admin'], permission)).toBe(true)
    expect(hasPermission(['owner'], permission)).toBe(true)
    expect(hasPermission(['hr_manager'], permission)).toBe(true)
    expect(hasPermission(['supervisor'], permission)).toBe(false)
    expect(hasPermission(['employee'], permission)).toBe(false)
    expect(
      hasPermission(
        {
          roles: ['owner'],
          permissionOverrides: { allow: [], deny: [permission] },
        },
        permission,
      ),
    ).toBe(false)
  },
)

it('grants self-salary assignment only to administrators and owners by default', () => {
  expect(hasPermission(['admin'], 'payroll.terms.manage.self')).toBe(true)
  expect(hasPermission(['owner'], 'payroll.terms.manage.self')).toBe(true)
  expect(hasPermission(['accountant'], 'payroll.terms.manage.self')).toBe(false)
  expect(hasPermission(['hr_manager'], 'payroll.terms.manage.self')).toBe(false)
  expect(hasPermission(['employee'], 'payroll.terms.manage.self')).toBe(false)
  expect(
    hasPermission(
      {
        roles: ['accountant'],
        permissionOverrides: {
          allow: ['payroll.terms.manage.self'],
          deny: [],
        },
      },
      'payroll.terms.manage.self',
    ),
  ).toBe(false)
  expect(
    hasPermission(
      {
        roles: ['owner'],
        permissionOverrides: {
          allow: [],
          deny: ['payroll.terms.manage.self'],
        },
      },
      'payroll.terms.manage.self',
    ),
  ).toBe(false)
})

it('grants self-allowance adjustment only to administrators and owners by default', () => {
  expect(hasPermission(['admin'], 'leave.allowance.manage.self')).toBe(true)
  expect(hasPermission(['owner'], 'leave.allowance.manage.self')).toBe(true)
  expect(hasPermission(['hr_manager'], 'leave.allowance.manage.self')).toBe(
    false,
  )
  expect(hasPermission(['accountant'], 'leave.allowance.manage.self')).toBe(
    false,
  )
  expect(hasPermission(['employee'], 'leave.allowance.manage.self')).toBe(false)
  expect(
    hasPermission(
      {
        roles: ['hr_manager'],
        permissionOverrides: {
          allow: ['leave.allowance.manage.self'],
          deny: [],
        },
      },
      'leave.allowance.manage.self',
    ),
  ).toBe(false)
  expect(
    hasPermission(
      {
        roles: ['owner'],
        permissionOverrides: {
          allow: [],
          deny: ['leave.allowance.manage.self'],
        },
      },
      'leave.allowance.manage.self',
    ),
  ).toBe(false)
})
