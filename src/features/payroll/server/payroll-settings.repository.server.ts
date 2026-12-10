import '@tanstack/react-start/server-only'
import { eq } from 'drizzle-orm'
import type { db } from '#/db'
import { employee, user } from '#/db/schema'

/** Shared payroll transaction type and actor lookup. Payout schedules were retired; their history rows remain. */
export type PayrollTransaction = Parameters<
  Parameters<typeof db.transaction>[0]
>[0]

export async function currentAccount(tx: PayrollTransaction, actorId: string) {
  // Share locks keep access revocation from committing between authorization and the policy save.
  const account = (
    await tx
      .select({
        roles: user.roles,
        permissionOverrides: user.permissionOverrides,
        state: user.accessState,
      })
      .from(user)
      .where(eq(user.id, actorId))
      .for('share')
  ).at(0)
  const person = (
    await tx
      .select({ status: employee.status })
      .from(employee)
      .where(eq(employee.userId, actorId))
      .for('share')
  ).at(0)
  return { account, person }
}
