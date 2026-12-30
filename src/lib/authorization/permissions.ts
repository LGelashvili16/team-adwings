import { z } from 'zod'
import { createAccessControl } from 'better-auth/plugins/access'

export const permissionSchema = z.enum(
  [
    'manage.access',
    'attendance.read.team',
    'attendance.read.all',
    'attendance.review.team',
    'attendance.review.self',
    'attendance.correct.all',
    'attendance.correct.self',
    'attendance.record.manage',
    'timesheets.review.team',
    'teams.manage',
    'jobs.manage',
    'jobs.claim',
    'jobs.complete.manage',
    'jobs.edit.all',
    'jobs.assign',
    'gps.read',
    'gps.manage',
    'announcements.manage',
    'complaints.review.all',
    'complaints.review.assigned',
    'complaints.read.confidential',
    'employees.manage',
    'employees.employment.manage',
    'leave.review',
    'business_trips.manage',
    'guide.read',
    'admin.access',
    'users.manage',
    'roles.manage',
    'company.configure',
    'attendance.configure',
    'attendance.devices.manage',
    'attendance.devices.approve.self',
    'attendance.clock.assist',
    'leave.configure',
    'leave.allowance.manage.self',
    'payroll.configure',
    'payroll.read.all',
    'payroll.terms.manage',
    'payroll.terms.manage.self',
    'payroll.manage',
    'payroll.attendance.review',
    'payroll.gps.review',
    'security.configure',
    'notifications.configure',
  ],
  { error: 'წვდომის მოთხოვნა არასწორია.' },
)
export type Permission = z.infer<typeof permissionSchema>
/**
 * Platform administration. An account holding any of these, by role or individually, is protected
 * like an administrator account.
 */
export const platformPermissions = [
  'admin.access',
  'users.manage',
  'roles.manage',
  'company.configure',
  'security.configure',
  'notifications.configure',
] as const satisfies ReadonlyArray<Permission>
export const employeeRoleSchema = z.enum(
  [
    'employee',
    'production_specialist',
    'supervisor',
    'sales_manager',
    'hr_manager',
  ],
  { error: 'თანამშრომლის როლი არასწორია.' },
)
export const provisionableRoleSchema = z.enum(
  [...employeeRoleSchema.options, 'accountant', 'admin'],
  { error: 'როლი არასწორია.' },
)
export type ProvisionableRole = z.infer<typeof provisionableRoleSchema>
/**
 * Field roles HR hands out. Every other role opens management or platform pages, so assigning or
 * removing one needs platform role administration.
 */
export const fieldRoleSchema = employeeRoleSchema.extract([
  'employee',
  'production_specialist',
  'sales_manager',
])
export const roleSchema = z.enum(
  [...employeeRoleSchema.options, 'accountant', 'admin', 'owner'],
  { error: 'როლი არასწორია.' },
)
export type Role = z.infer<typeof roleSchema>

export const permissionOverridesSchema = z
  .object(
    {
      allow: z
        .array(permissionSchema, { error: 'მიუთითეთ დასაშვები უფლებების სია.' })
        .max(permissionSchema.options.length, 'უფლებების რაოდენობა არასწორია.'),
      deny: z
        .array(permissionSchema, { error: 'მიუთითეთ აკრძალული უფლებების სია.' })
        .max(permissionSchema.options.length, 'უფლებების რაოდენობა არასწორია.'),
    },
    { error: 'ინდივიდუალური უფლებები არასწორია.' },
  )
  .refine(
    (value) =>
      !value.allow.some((permission) => value.deny.includes(permission)),
    { message: 'უფლება ერთდროულად დაშვებული და აკრძალული ვერ იქნება.' },
  )
export type PermissionOverrides = z.infer<typeof permissionOverridesSchema>
export type PermissionSubject =
  | ReadonlyArray<Role>
  | { roles: ReadonlyArray<Role>; permissionOverrides?: PermissionOverrides }

/** Invalid persisted exceptions deny every privileged operation rather than silently restoring role grants. */
export function parsePermissionOverrides(value: unknown): PermissionOverrides {
  if (value === undefined || value === null) return { allow: [], deny: [] }
  const parsed = permissionOverridesSchema.safeParse(value)
  return parsed.success
    ? parsed.data
    : { allow: [], deny: [...permissionSchema.options] }
}

export function currentAuthorization(value: {
  roles: string
  permissionOverrides?: unknown
}) {
  return {
    roles: parseRoles(value.roles),
    permissionOverrides: parsePermissionOverrides(value.permissionOverrides),
  }
}

const payrollManagementPermissions = [
  'payroll.configure',
  'payroll.read.all',
  'payroll.terms.manage',
  'payroll.manage',
] as const satisfies ReadonlyArray<Permission>

const roleRestrictedManagementPermissions: ReadonlySet<Permission> = new Set([
  'manage.access',
  'attendance.read.team',
  'attendance.read.all',
  'attendance.review.team',
  'attendance.review.self',
  'attendance.correct.all',
  'attendance.correct.self',
  'attendance.record.manage',
  'timesheets.review.team',
  'teams.manage',
  // Crew assignment also checks these roles (canAssignJobs), so a lone grant would do nothing.
  'jobs.assign',
  'gps.read',
  'gps.manage',
  'announcements.manage',
  'complaints.review.all',
  'complaints.review.assigned',
  'complaints.read.confidential',
  'employees.manage',
  'employees.employment.manage',
  'leave.review',
  'leave.configure',
  'leave.allowance.manage.self',
  'business_trips.manage',
  'guide.read',
  'attendance.configure',
  'attendance.devices.manage',
  'attendance.devices.approve.self',
  'attendance.clock.assist',
  'payroll.attendance.review',
  'payroll.gps.review',
  'payroll.terms.manage.self',
  ...payrollManagementPermissions,
])

/**
 * Whether only a role can supply the permission. An individual exception cannot add it to an
 * account whose roles lack it, so interfaces mark it instead of offering a grant without effect.
 */
export function isRoleBoundPermission(permission: Permission) {
  return roleRestrictedManagementPermissions.has(permission)
}

const managementPermissions: Record<
  'supervisor' | 'hr_manager',
  ReadonlyArray<Permission>
> = {
  supervisor: [
    'teams.manage',
    'gps.read',
    'gps.manage',
    'manage.access',
    'jobs.manage',
    'jobs.complete.manage',
    'jobs.assign',
  ],
  hr_manager: [
    'gps.read',
    'gps.manage',
    'attendance.record.manage',
    'attendance.devices.manage',
    'attendance.devices.approve.self',
    'attendance.clock.assist',
    'attendance.correct.all',
    // HR corrects its own times and decides on its own records, like administrators do. Both
    // are separate grants, so either can be switched off for one account.
    'attendance.correct.self',
    'attendance.review.self',
    'complaints.review.all',
    'complaints.read.confidential',
    'announcements.manage',
    'manage.access',
    'attendance.read.all',
    'attendance.configure',
    'attendance.read.team',
    'attendance.review.team',
    'timesheets.review.team',
    'employees.manage',
    'employees.employment.manage',
    'leave.review',
    'leave.configure',
    // Business trips (docs/business-trips/business-trips-tasks.md, decision 10): HR records them.
    'business_trips.manage',
    ...payrollManagementPermissions,
    'payroll.attendance.review',
    'payroll.gps.review',
    // The operating guide explains HR and administrator workflows, so only they read it.
    'guide.read',
  ],
}
export const roleLabels: Record<Role, string> = {
  employee: 'თანამშრომელი',
  production_specialist: 'წარმოების სპეციალისტი',
  supervisor: 'წარმოების უფროსი',
  sales_manager: 'გაყიდვების მენეჯერი',
  hr_manager: 'HR',
  accountant: 'ბუღალტერი',
  admin: 'ადმინისტრატორი',
  owner: 'კომპანიის მფლობელი',
}

/** Roles are provisioned on the server; malformed stored grants never confer access. */
export function parseRoles(value: string): Array<Role> {
  const result = z
    .array(roleSchema)
    .safeParse(value.split(',').map((role) => role.trim()))
  return result.success ? [...new Set(result.data)] : []
}

// A single resource preserves the existing permission identifiers used by routes.
// Better Auth handles role authorization; resource ownership stays in feature policies.
export const accessControl = createAccessControl({
  'team-adwings': permissionSchema.options,
})
export const roles = {
  employee: accessControl.newRole({ 'team-adwings': [] }),
  production_specialist: accessControl.newRole({
    'team-adwings': ['jobs.claim'],
  }),
  supervisor: accessControl.newRole({
    'team-adwings': managementPermissions.supervisor,
  }),
  sales_manager: accessControl.newRole({
    'team-adwings': ['jobs.manage'],
  }),
  hr_manager: accessControl.newRole({
    'team-adwings': managementPermissions.hr_manager,
  }),
  accountant: accessControl.newRole({
    'team-adwings': ['manage.access', ...payrollManagementPermissions],
  }),
  // Administrators hold every declared permission; owner-account protection stays in access policies.
  admin: accessControl.newRole({ 'team-adwings': permissionSchema.options }),
  owner: accessControl.newRole({ 'team-adwings': permissionSchema.options }),
} satisfies Record<Role, unknown>

function grantsPermission(role: Role, permission: Permission) {
  return (
    roleSchema.safeParse(role).success &&
    roles[role].authorize({ 'team-adwings': [permission] }).success
  )
}

export function hasPermission(
  subject: PermissionSubject,
  permission: Permission,
) {
  // Also deny malformed runtime values from legacy/imported records.
  if (!permissionSchema.safeParse(permission).success) return false
  const actorRoles = 'roles' in subject ? subject.roles : subject
  const grantedByRole = actorRoles.some((role) =>
    grantsPermission(role, permission),
  )
  // Individual grants cannot open management workflows outside the account's roles.
  if (
    roleRestrictedManagementPermissions.has(permission) &&
    !grantedByRole &&
    !actorRoles.includes('admin')
  )
    return false
  if ('roles' in subject && subject.permissionOverrides) {
    const overrides = parsePermissionOverrides(subject.permissionOverrides)
    if (overrides.deny.includes(permission)) return false
    if (overrides.allow.includes(permission)) return true
  }
  return grantedByRole
}

export function hasEveryPermission(
  actorRoles: PermissionSubject,
  permissions: ReadonlyArray<Permission>,
) {
  return (
    permissions.length > 0 &&
    permissions.every((permission) => hasPermission(actorRoles, permission))
  )
}

export function hasAnyPermission(
  actorRoles: PermissionSubject,
  permissions: ReadonlyArray<Permission>,
) {
  return permissions.some((permission) => hasPermission(actorRoles, permission))
}
