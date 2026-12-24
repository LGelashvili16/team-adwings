import {
  currentAuthorization,
  fieldRoleSchema,
  hasAnyPermission,
  hasEveryPermission,
  platformPermissions,
  provisionableRoleSchema,
} from '#/lib/authorization/permissions'
import type { Actor } from '#/lib/authorization/actor'
import type {
  PermissionOverrides,
  ProvisionableRole,
  Role,
} from '#/lib/authorization/permissions'
import type { AccountAction } from './components/account-action-content'
import type { EmployeeAccountRecord } from './access.types'

/** The account being administered, as stored: its roles and individual exceptions. */
export type AccountTarget = {
  id: string
  roles: ReadonlyArray<Role>
  permissionOverrides?: PermissionOverrides
}

const administersAccounts = (actor: Actor) =>
  hasEveryPermission(actor, ['admin.access', 'users.manage'])

/**
 * Whether the actor may administer another person's account; the server and the interface share
 * this rule. Nobody administers their own account. Owner accounts need an owner. Administrator and
 * accountant accounts, and any account given platform permissions individually, need platform
 * account authority: a reset code for such an account would hand over its permissions.
 */
export function mayAdministerAccount(actor: Actor, target: AccountTarget) {
  if (actor.id === target.id) return false
  if (target.roles.includes('owner') && !actor.roles.includes('owner'))
    return false
  const privileged =
    target.roles.includes('admin') ||
    target.roles.includes('accountant') ||
    hasAnyPermission(target, platformPermissions)
  return !privileged || administersAccounts(actor)
}

/**
 * Activation and reset codes let whoever holds them set the password. HR edits and suspends
 * another HR account, but only platform account administrators issue its codes.
 */
export function mayIssueAccountCode(actor: Actor, target: AccountTarget) {
  return (
    mayAdministerAccount(actor, target) &&
    (!target.roles.includes('hr_manager') || administersAccounts(actor))
  )
}

/** Roles the actor may assign or remove: HR hands out field roles, platform administration all. */
export function assignableRoles(
  actor: Actor,
): ReadonlyArray<ProvisionableRole> {
  return hasEveryPermission(actor, [
    'admin.access',
    'users.manage',
    'roles.manage',
  ])
    ? provisionableRoleSchema.options
    : fieldRoleSchema.options
}

type AccountIdentity = Pick<
  EmployeeAccountRecord,
  'userId' | 'roles' | 'permissionOverrides'
>
const targetOf = (record: AccountIdentity): AccountTarget => ({
  id: record.userId,
  ...currentAuthorization(record),
})

/** Interface guidance only: the server re-checks every rule from the stored account. */
export function canManageAccount(record: AccountIdentity, actor: Actor) {
  return (
    hasEveryPermission(actor, ['manage.access', 'employees.manage']) &&
    mayAdministerAccount(actor, targetOf(record))
  )
}

export function canEditOwnEmployeeProfile(actor: Actor) {
  return (
    hasEveryPermission(actor, ['manage.access', 'employees.manage']) &&
    actor.roles.some(
      (role) => role === 'owner' || role === 'admin' || role === 'hr_manager',
    )
  )
}

/** Inactive employment allows suspension only; codes and restoration need an active employee. */
export function availableAccountActions(
  record: AccountIdentity &
    Pick<EmployeeAccountRecord, 'state' | 'employmentStatus'>,
  actor: Actor,
): Array<AccountAction> {
  if (!canManageAccount(record, actor)) return []
  const actions: Array<AccountAction> =
    record.state === 'suspended'
      ? ['restore']
      : record.state === 'invited'
        ? ['issue_activation', 'suspend']
        : ['issue_reset', 'suspend']
  if (record.employmentStatus !== 'active')
    return actions.filter((action) => action === 'suspend')
  return mayIssueAccountCode(actor, targetOf(record))
    ? actions
    : actions.filter((action) => action === 'suspend' || action === 'restore')
}
