import type { PermissionOverrides, Role } from '#/lib/authorization/permissions'

export type AdminAccount = {
  userId: string
  name: string
  username: string | null
  roles: string
  permissionOverrides: PermissionOverrides
  state: string
  employmentStatus: string | null
}

/** Active accounts per role, in role order. */
export type RoleAccountCounts = Array<{ role: Role; accounts: number }>
