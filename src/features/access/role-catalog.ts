import {
  IconCalculator,
  IconCrown,
  IconHeartHandshake,
  IconBriefcase,
  IconTools,
  IconUser,
  IconUserShield,
  IconUsersGroup,
} from '@tabler/icons-react'
import {
  fieldRoleSchema,
  hasPermission,
  roleSchema,
} from '#/lib/authorization/permissions'
import { permissionLabels } from './admin-access.content'
import { permissionGroups } from './permission-groups'
import type { Permission, Role } from '#/lib/authorization/permissions'
import type { PermissionGroup } from './permission-groups'

export const roleIcons: Record<Role, typeof IconUser> = {
  employee: IconUser,
  production_specialist: IconTools,
  supervisor: IconUsersGroup,
  sales_manager: IconBriefcase,
  hr_manager: IconHeartHandshake,
  accountant: IconCalculator,
  admin: IconUserShield,
  owner: IconCrown,
}

export const roleDescriptions: Record<Role, string> = {
  employee:
    'ხედავს მხოლოდ საკუთარ მონაცემებს და სამუშაოების საერთო რუკას. მართვის გვერდები დახურულია.',
  production_specialist: 'იღებს სამუშაოებს რუკიდან და ასრულებს მათ.',
  supervisor:
    'მართავს სამუშაოებს, წარმოების გუნდებსა და GPS მოწყობილობებს, სამუშაოებზე კი ბრიგადას ნიშნავს.',
  sales_manager:
    'ქმნის და მართავს სამუშაოებს. ბრიგადას, გუნდსა და GPS მოწყობილობას ვერ ნიშნავს.',
  hr_manager:
    'მართავს თანამშრომლებს, დასწრებას, განრიგს, შვებულებებს, მივლინებებს, ხელფასებს, განცხადებებსა და საჩივრებს.',
  accountant: 'მართვის განყოფილებაში მხოლოდ ხელფასებს ხედავს და მართავს.',
  admin: 'აქვს ყველა უფლება. მფლობელის ანგარიშს ვერ ცვლის.',
  owner:
    'აქვს ყველა უფლება. მხოლოდ მფლობელი მართავს მფლობელის როლსა და ანგარიშს.',
}

/** Who may hand the role out; mirrors `assignableRoles` and the protected owner assignment. */
export function roleAssigners(role: Role) {
  if (role === 'owner') return 'მფლობელი'
  return fieldRoleSchema.safeParse(role).success
    ? 'HR, ადმინისტრატორი ან მფლობელი'
    : 'ადმინისტრატორი ან მფლობელი'
}

/** The broadest role below administrators, so the page opens on a list worth reading. */
export const defaultCatalogRole: Role = 'hr_manager'

/** What one role holds, with the areas it does not reach at all listed separately. */
export function describeRole(role: Role) {
  const groups = permissionGroups.map((group: PermissionGroup) => ({
    ...group,
    granted: group.permissions.filter((permission) =>
      hasPermission([role], permission),
    ),
  }))
  return {
    granted: groups.reduce((sum, group) => sum + group.granted.length, 0),
    reached: groups.filter((group) => group.granted.length > 0),
    unreached: groups.filter((group) => group.granted.length === 0),
  }
}

/** With every role shown nothing is shared by all, so agreement is only worth hiding in a subset. */
export function canHideAgreement(roles: ReadonlyArray<Role>) {
  return roles.length > 1 && roles.length < roleSchema.options.length
}

/** Groups and permissions left after the text search and the differences filter. */
export function comparePermissions({
  roles,
  q = '',
  different = false,
}: {
  roles: ReadonlyArray<Role>
  q?: string
  different?: boolean
}): Array<PermissionGroup> {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (text: string) =>
    words.every((word) => text.toLowerCase().includes(word))
  const hideAgreement = different && canHideAgreement(roles)
  return permissionGroups
    .map((group: PermissionGroup) => {
      const named = group.permissions.filter((permission) =>
        matches(permissionLabels[permission]),
      )
      // An area name opens the whole area only when none of its permissions match by themselves.
      const found =
        named.length === 0 && matches(group.label) ? group.permissions : named
      return {
        ...group,
        permissions: hideAgreement
          ? found.filter((permission) => rolesDisagree(roles, permission))
          : found,
      }
    })
    .filter((group) => group.permissions.length > 0)
}

function rolesDisagree(roles: ReadonlyArray<Role>, permission: Permission) {
  const holders = roles.filter((role) => hasPermission([role], permission))
  return holders.length > 0 && holders.length < roles.length
}
