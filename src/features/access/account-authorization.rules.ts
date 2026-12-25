import {
  hasPermission,
  permissionSchema,
  roleLabels,
} from '#/lib/authorization/permissions'
import { permissionLabels } from './admin-access.content'
import type {
  Permission,
  PermissionOverrides,
  Role,
} from '#/lib/authorization/permissions'

export type AccountAuthorization = {
  roles: ReadonlyArray<Role>
  permissionOverrides: PermissionOverrides
}
export type PermissionChoice = 'inherit' | 'allow' | 'deny'

/** What one account can do with one permission, and why. */
export function permissionOutcome(
  { roles, permissionOverrides }: AccountAuthorization,
  permission: Permission,
) {
  const choice: PermissionChoice = permissionOverrides.deny.includes(permission)
    ? 'deny'
    : permissionOverrides.allow.includes(permission)
      ? 'allow'
      : 'inherit'
  return {
    choice,
    granted: hasPermission({ roles, permissionOverrides }, permission),
    grantingRoles: roles.filter((role) => hasPermission([role], permission)),
    /** False when only a role can supply the permission and none of the chosen roles does. */
    canAllow: hasPermission(
      { roles, permissionOverrides: { allow: [permission], deny: [] } },
      permission,
    ),
  }
}

export function chooseExceptions(
  overrides: PermissionOverrides,
  permission: Permission,
  choice: PermissionChoice,
): PermissionOverrides {
  const next = {
    allow: overrides.allow.filter((item) => item !== permission),
    deny: overrides.deny.filter((item) => item !== permission),
  }
  if (choice !== 'inherit') next[choice].push(permission)
  return next
}

const sameItems = <T>(first: ReadonlyArray<T>, second: ReadonlyArray<T>) => {
  const left = new Set(first)
  const right = new Set(second)
  return left.size === right.size && [...left].every((item) => right.has(item))
}

/** Compares stored access with a draft: whether anything differs and which permissions move. */
export function compareAuthorization(
  before: AccountAuthorization,
  after: AccountAuthorization,
) {
  const held = (subject: AccountAuthorization, permission: Permission) =>
    hasPermission(subject, permission)
  return {
    changed: !(
      sameItems(before.roles, after.roles) &&
      sameItems(
        before.permissionOverrides.allow,
        after.permissionOverrides.allow,
      ) &&
      sameItems(before.permissionOverrides.deny, after.permissionOverrides.deny)
    ),
    gained: permissionSchema.options.filter(
      (permission) => held(after, permission) && !held(before, permission),
    ),
    lost: permissionSchema.options.filter(
      (permission) => held(before, permission) && !held(after, permission),
    ),
  }
}

const roleNames = (roles: ReadonlyArray<Role>) =>
  roles.map((role) => roleLabels[role]).join(', ') || 'არ არის'
const permissionNames = (permissions: ReadonlyArray<Permission>) =>
  permissions.map((permission) => permissionLabels[permission]).join(', ') ||
  'არ არის'

/**
 * Audit text for an access change. The reason is optional, so the entry always states the
 * resulting access itself and never depends on what the administrator typed.
 */
export function describeAuthorizationChange(
  before: AccountAuthorization,
  after: AccountAuthorization,
  reason: string,
) {
  const parts = [
    sameItems(before.roles, after.roles)
      ? `როლები უცვლელია: ${roleNames(after.roles)}.`
      : `როლები: ${roleNames(after.roles)} (იყო: ${roleNames(before.roles)}).`,
  ]
  for (const [key, label] of [
    ['allow', 'ყოველთვის ჩართული'],
    ['deny', 'ყოველთვის გამორთული'],
  ] as const) {
    const previous = before.permissionOverrides[key]
    const next = after.permissionOverrides[key]
    if (!sameItems(previous, next))
      parts.push(
        `${label}: ${permissionNames(next)} (იყო: ${permissionNames(previous)}).`,
      )
  }
  if (reason) parts.push(`მიზეზი: ${reason}`)
  return parts.join(' ')
}
