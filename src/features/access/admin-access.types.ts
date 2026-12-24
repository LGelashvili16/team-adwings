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

/** One immutable audit entry about an account. */
export type AccountHistoryEntry = {
  id: string
  /** Stable machine identifier; `describeAccountEvent` turns it into Georgian text. */
  action: string
  reason: string
  /** ISO instant of the change. */
  createdAt: string
  /** Null when no person acted: the system or a server operator did. */
  actorId: string | null
  actorName: string | null
}
export type AccountHistoryPage = {
  items: Array<AccountHistoryEntry>
  /** Pass as `before` for older entries; null on the last page. */
  nextCursor: string | null
}

/** Active accounts per role, in role order. */
export type RoleAccountCounts = Array<{ role: Role; accounts: number }>
