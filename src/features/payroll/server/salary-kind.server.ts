import '@tanstack/react-start/server-only'
import { applicable } from './salary.repository.server'
import type { PayrollTransaction } from './payroll-settings.repository.server'

/**
 * Read-only interface for attendance: the kind of salary agreement in effect on
 * a company-local date, or null when none is configured. Attendance uses it to
 * choose the automatic checkout rule at clock-in.
 */
export async function readSalaryKindOnDate(
  tx: PayrollTransaction,
  employeeId: string,
  date: string,
): Promise<'monthly' | 'hourly' | null> {
  return (await applicable(tx, employeeId, date))?.kind ?? null
}
