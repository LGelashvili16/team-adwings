import '@tanstack/react-start/server-only'
import {
  and,
  asc,
  desc,
  count,
  eq,
  getTableColumns,
  gt,
  lt,
  lte,
  ne,
  or,
  ilike,
  sql,
} from 'drizzle-orm'
import { db } from '#/db'
import type { AdminAccountList } from '../admin-access.schemas'
import type { EmployeeAccountSearch } from '../access.schemas'
import { parsePermissionOverrides } from '#/lib/authorization/permissions'
import { effectiveEmploymentStatus } from '#/features/employees/server/employment-status.server'
import {
  account,
  user,
  session,
  employee,
  employeeWorkSchedule,
  accountSetup,
  accessAudit,
} from '#/db/schema'

export type AccessTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]
export const transactAccounts = db.transaction.bind(db)

export async function userIdForCode(code: string) {
  return (
    await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.username, code))
      .limit(1)
  ).at(0)?.id
}

export async function lockedAccount(tx: AccessTransaction, userId: string) {
  const identity = await tx
    .select()
    .from(user)
    .where(eq(user.id, userId))
    .for('update')
    .then((rows) => rows.at(0))
  if (!identity) return null
  const person = await tx
    .select({
      ...getTableColumns(employee),
      effectiveStatus: effectiveEmploymentStatus,
    })
    .from(employee)
    .where(eq(employee.userId, userId))
    .for('update')
    .then((rows) => rows.at(0))
  return { identity, person }
}
const accountSummaryColumns = {
  userId: user.id,
  name: employee.fullName,
  code: employee.username,
  jobTitle: employee.jobTitle,
  roles: user.roles,
  state: user.accessState,
  employmentStatus: sql<string>`${effectiveEmploymentStatus}`,
}
/** Lean list rows: contact details and the working week are read on the single-account page only. */
export async function queryAccounts(search: EmployeeAccountSearch) {
  const pattern = search.q ? `%${search.q.replace(/[\\%_]/g, '\\$&')}%` : null
  const filter = and(
    eq(
      effectiveEmploymentStatus,
      search.employment === 'former' ? 'inactive' : 'active',
    ),
    pattern
      ? or(ilike(employee.fullName, pattern), ilike(employee.username, pattern))
      : undefined,
  )
  const order =
    search.sort === 'newest'
      ? [desc(employee.createdAt), desc(employee.id)]
      : search.sort === 'name-desc'
        ? [desc(employee.fullName), asc(employee.id)]
        : [asc(employee.fullName), asc(employee.id)]
  return db.transaction(
    async (tx) => {
      const records = await tx
        .select(accountSummaryColumns)
        .from(employee)
        .innerJoin(user, eq(employee.userId, user.id))
        .where(filter)
        .orderBy(...order)
        .limit(20)
        .offset((search.page - 1) * 20)
      const totals = await tx
        .select({ count: count() })
        .from(employee)
        .where(filter)
      return { records, total: totals.at(0)?.count ?? 0 }
    },
    { isolationLevel: 'repeatable read' },
  )
}
export async function queryAccount(userId: string) {
  return db
    .select({
      ...accountSummaryColumns,
      contactEmail: employee.contactEmail,
      phone: employee.phone,
      permissionOverrides: user.permissionOverrides,
      workingWeek: employeeWorkSchedule.days,
    })
    .from(employee)
    .innerJoin(user, eq(employee.userId, user.id))
    .leftJoin(
      employeeWorkSchedule,
      eq(employeeWorkSchedule.employeeId, employee.id),
    )
    .where(eq(user.id, userId))
    .limit(1)
    .then((rows) => rows.at(0) ?? null)
}
export async function readAccountAccess(userId: string) {
  const result = await db
    .select({
      state: user.accessState,
      permissionOverrides: user.permissionOverrides,
      employment: effectiveEmploymentStatus,
      contactEmail: employee.contactEmail,
    })
    .from(user)
    .leftJoin(employee, eq(employee.userId, user.id))
    .where(eq(user.id, userId))
    .then((rows) => rows.at(0))
  return {
    permissionOverrides: result?.permissionOverrides,
    allowed:
      result?.state === 'active' &&
      (!result.employment || result.employment === 'active'),
    contactEmail: result?.contactEmail ?? null,
  }
}
export async function insertEmployee(
  tx: AccessTransaction,
  values: typeof employee.$inferInsert,
) {
  return (
    await tx.insert(employee).values(values).returning({ id: employee.id })
  ).at(0)
}
export async function updateIdentity(
  tx: AccessTransaction,
  userId: string,
  state: 'invited' | 'active' | 'suspended',
  activatedAt?: Date | null,
) {
  await tx
    .update(user)
    .set({
      accessState: state,
      ...(activatedAt !== undefined ? { activatedAt } : {}),
    })
    .where(eq(user.id, userId))
}
export async function setEmployment(
  tx: AccessTransaction,
  userId: string,
  status: 'active' | 'inactive',
) {
  await tx
    .update(employee)
    .set({ status, departureEffectiveAt: null })
    .where(eq(employee.userId, userId))
}

export async function scheduleDeparture(
  tx: AccessTransaction,
  userId: string,
  cutoff: Date,
) {
  await tx
    .update(employee)
    .set({ departureEffectiveAt: cutoff })
    .where(eq(employee.userId, userId))
}

export async function dueDepartures(now: Date) {
  return db
    .select({ userId: employee.userId })
    .from(employee)
    .where(
      and(
        eq(employee.status, 'active'),
        lte(employee.departureEffectiveAt, now),
      ),
    )
    .orderBy(asc(employee.departureEffectiveAt), asc(employee.id))
    .limit(50)
}
export async function revokeSessions(tx: AccessTransaction, userId: string) {
  await tx.delete(session).where(eq(session.userId, userId))
}
export async function revokeAccess(tx: AccessTransaction, userId: string) {
  await tx.delete(session).where(eq(session.userId, userId))
  await tx.delete(accountSetup).where(eq(accountSetup.userId, userId))
}
export async function challengeCodeExists(
  tx: AccessTransaction,
  codeHash: string,
) {
  const rows = await tx
    .select({ userId: accountSetup.userId })
    .from(accountSetup)
    .where(eq(accountSetup.codeHash, codeHash))
    .limit(1)
  return rows.length > 0
}

function isCodeHashConflict(error: unknown) {
  if (typeof error !== 'object' || error === null) return false
  const pgError =
    'cause' in error && typeof error.cause === 'object' && error.cause !== null
      ? (error.cause as { code?: unknown; constraint?: unknown })
      : (error as { code?: unknown; constraint?: unknown })
  return (
    pgError.code === '23505' &&
    pgError.constraint === 'account_setup_code_hash_unique'
  )
}

/** Inserts or replaces a user's challenge inside a savepoint so a concurrent code_hash collision can retry safely. */
export async function storeChallenge(
  tx: AccessTransaction,
  values: typeof accountSetup.$inferInsert,
) {
  try {
    await tx.transaction(async (savepoint) => {
      await savepoint
        .insert(accountSetup)
        .values(values)
        .onConflictDoUpdate({
          target: accountSetup.userId,
          set: {
            codeHash: values.codeHash,
            purpose: values.purpose,
            expiresAt: values.expiresAt,
            issuedBy: values.issuedBy,
            createdAt: new Date(),
          },
        })
    })
    return true
  } catch (error) {
    if (isCodeHashConflict(error)) return false
    throw error
  }
}
export async function lookupChallenge(codeHash: string) {
  const challenge = await db
    .select({ userId: accountSetup.userId })
    .from(accountSetup)
    .where(
      and(
        eq(accountSetup.codeHash, codeHash),
        gt(accountSetup.expiresAt, sql`now()`),
      ),
    )
  return challenge.at(0)
}
export async function consumeChallenge(
  tx: AccessTransaction,
  userId: string,
  hash: string,
  purpose: string,
) {
  const challenge = await tx
    .delete(accountSetup)
    .where(
      and(
        eq(accountSetup.userId, userId),
        eq(accountSetup.codeHash, hash),
        eq(accountSetup.purpose, purpose),
        gt(accountSetup.expiresAt, sql`now()`),
      ),
    )
    .returning({ userId: accountSetup.userId })
  return challenge.length === 1
}
export async function replacePassword(
  tx: AccessTransaction,
  userId: string,
  hash: string,
) {
  const updated = await tx
    .update(account)
    .set({ password: hash })
    .where(
      and(eq(account.userId, userId), eq(account.providerId, 'credential')),
    )
    .returning({ id: account.id })
  if (updated.length !== 1) throw new Error('ანგარიშის პაროლი ვერ განახლდა.')
  await tx.delete(session).where(eq(session.userId, userId))
}
export async function auditAccess(
  tx: AccessTransaction,
  values: typeof accessAudit.$inferInsert,
) {
  await tx.insert(accessAudit).values(values)
}
const historyPageSize = 20
/** Newest entries first. UUIDv7 ids follow creation order, so the id alone orders and pages. */
export async function queryAccountHistory(userId: string, before?: string) {
  const rows = await db
    .select({
      id: accessAudit.id,
      action: accessAudit.action,
      reason: accessAudit.reason,
      createdAt: accessAudit.createdAt,
      actorId: accessAudit.actorId,
      actorName: user.name,
    })
    .from(accessAudit)
    .leftJoin(user, eq(user.id, accessAudit.actorId))
    .where(
      and(
        eq(accessAudit.targetId, userId),
        before ? lt(accessAudit.id, before) : undefined,
      ),
    )
    .orderBy(desc(accessAudit.id))
    // One extra row tells whether an older page exists.
    .limit(historyPageSize + 1)
  const items = rows.slice(0, historyPageSize)
  return {
    items: items.map((item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
    })),
    nextCursor:
      rows.length > historyPageSize ? items[historyPageSize - 1].id : null,
  }
}
export async function emailInUse(
  tx: AccessTransaction,
  email: string,
  exceptUserId: string,
) {
  const rows = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.email, email), ne(user.id, exceptUserId)))
    .limit(1)
  return rows.length > 0
}
export async function usernameInUse(
  tx: AccessTransaction,
  username: string,
  exceptUserId: string,
) {
  const inUser = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.username, username), ne(user.id, exceptUserId)))
    .limit(1)
  if (inUser.length > 0) return true
  const inEmployee = await tx
    .select({ id: employee.id })
    .from(employee)
    .where(
      and(eq(employee.username, username), ne(employee.userId, exceptUserId)),
    )
    .limit(1)
  return inEmployee.length > 0
}
export async function setAccountUsername(
  tx: AccessTransaction,
  userId: string,
  username: string,
) {
  await tx.update(employee).set({ username }).where(eq(employee.userId, userId))
  await tx.update(user).set({ username }).where(eq(user.id, userId))
}
export async function updateEmployeeDetails(
  tx: AccessTransaction,
  userId: string,
  values: {
    name: string
    contactEmail: string
    jobTitle: string
    phone: string
    /** Set only when the account's login email must follow the contact email. */
    loginEmail: string | null
  },
) {
  await tx
    .update(employee)
    .set({
      fullName: values.name,
      contactEmail: values.contactEmail || null,
      jobTitle: values.jobTitle || null,
      phone: values.phone || null,
    })
    .where(eq(employee.userId, userId))
  await tx
    .update(user)
    .set({
      name: values.name,
      ...(values.loginEmail ? { email: values.loginEmail } : {}),
    })
    .where(eq(user.id, userId))
}
export async function readOwnProfile(userId: string) {
  return db
    .select({
      code: employee.username,
      jobTitle: employee.jobTitle,
      phone: employee.phone,
    })
    .from(employee)
    .where(eq(employee.userId, userId))
    .then((rows) => rows.at(0) ?? null)
}
/** Conditional on active employment so a concurrent termination cannot be overwritten. */
export async function updateOwnPhone(userId: string, phone: string | null) {
  const updated = await db
    .update(employee)
    .set({ phone })
    .where(and(eq(employee.userId, userId), eq(employee.status, 'active')))
    .returning({ id: employee.id })
  return updated.length === 1
}

/** Every login identity is included, even accounts without an employee profile. Results and counts share one filtered snapshot. */
/**
 * Accounts that can sign in now, counted per stored role set. The caller parses each set with the
 * same rules as authorization, so a malformed value never counts towards a role.
 */
export async function countActiveAccountsByRoleSet() {
  return db
    .select({ roles: user.roles, accounts: count() })
    .from(user)
    .leftJoin(employee, eq(employee.userId, user.id))
    .where(
      and(
        eq(user.accessState, 'active'),
        // Platform accounts have no employee profile; only a recorded departure excludes one.
        sql`${effectiveEmploymentStatus} is distinct from 'inactive'`,
      ),
    )
    .groupBy(user.roles)
}
export async function queryAdminAccounts(search: AdminAccountList) {
  const q = search.q.replace(
    /[\\%_]/g,
    (value) => String.fromCharCode(92) + value,
  )
  const where = and(
    q
      ? or(ilike(user.name, '%' + q + '%'), ilike(user.username, '%' + q + '%'))
      : undefined,
    search.state && search.state !== 'all'
      ? eq(user.accessState, search.state)
      : undefined,
    // Roles are one comma-separated column; compare whole entries, never a substring.
    search.role
      ? sql`${search.role} = any(string_to_array(replace(${user.roles}, ' ', ''), ','))`
      : undefined,
  )
  const column = search.sort.startsWith('name') ? user.name : user.username
  return db.transaction(
    async (tx) => {
      const items = await tx
        .select({
          userId: user.id,
          name: user.name,
          username: user.username,
          roles: user.roles,
          permissionOverrides: user.permissionOverrides,
          state: user.accessState,
          employmentStatus: effectiveEmploymentStatus,
        })
        .from(user)
        .leftJoin(employee, eq(employee.userId, user.id))
        .where(where)
        .orderBy(
          search.sort.endsWith('desc') ? desc(column) : asc(column),
          asc(user.id),
        )
        .limit(20)
        .offset((search.page - 1) * 20)
      const totals = await tx.select({ total: count() }).from(user).where(where)
      return {
        items: items.map((item) => ({
          ...item,
          permissionOverrides: parsePermissionOverrides(
            item.permissionOverrides,
          ),
        })),
        total: totals[0]?.total ?? 0,
      }
    },
    { isolationLevel: 'repeatable read' },
  )
}
