import '@tanstack/react-start/server-only'
import { currentEntry } from './monthly.repository.server'
import type { PayrollTransaction } from './payroll-settings.repository.server'

/**
 * Employment edits call this read to keep a recorded termination compensation
 * in the payroll month of the last working day. It lives apart from the
 * monthly payroll service because that service already depends on the
 * employment service, and importing it back would create a cycle.
 */
export async function hasTerminationCompensation(
  tx: PayrollTransaction,
  employeeId: string,
  endDate: string,
) {
  const entry = await currentEntry(tx, employeeId, endDate.slice(0, 7))
  return Boolean(
    entry &&
    entry.status !== 'voided' &&
    entry.adjustments.some((line) => line.kind === 'compensation'),
  )
}
