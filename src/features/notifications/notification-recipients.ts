import {
  currentAuthorization,
  hasPermission,
  permissionSchema,
  roleSchema,
} from '#/lib/authorization/permissions'
import type { Permission, Role } from '#/lib/authorization/permissions'

/** Roles holding every permission (administrator and owner): they can do everything, not everything is their job. */
export const fullAccessRoles: ReadonlyArray<Role> = roleSchema.options.filter(
  (role) =>
    permissionSchema.options.every((permission) =>
      hasPermission([role], permission),
    ),
)

/** Roles other than the full-access ones that grant the permission, such as HR for leave review. */
export function dedicatedRoles(permission: Permission): ReadonlyArray<Role> {
  return roleSchema.options.filter(
    (role) =>
      !fullAccessRoles.includes(role) && hasPermission([role], permission),
  )
}

type Account = { roles: string; permissionOverrides?: unknown }

/**
 * Operational alerts (a new leave request, a device to approve, an attendance check) go to the
 * people whose job it is: accounts that hold the permission through a dedicated role such as HR,
 * or through an explicit individual grant. Administrators and owners hold every permission, so
 * they receive these alerts only when nobody else would. The work stays visible to them in the
 * management pages either way. Callers pass accounts that already hold the permission.
 */
export function preferDedicatedRecipients<T extends Account>(
  accounts: ReadonlyArray<T>,
  permission: Permission,
): Array<T> {
  const dedicated = dedicatedRoles(permission)
  const responsible = accounts.filter((account) => {
    const authorization = currentAuthorization(account)
    return (
      authorization.roles.some((role) => dedicated.includes(role)) ||
      authorization.permissionOverrides.allow.includes(permission)
    )
  })
  return responsible.length ? responsible : [...accounts]
}
